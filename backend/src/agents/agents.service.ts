import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { DocumentsService } from '../documents/documents.service';
import { Prisma } from '../generated/prisma/client';
import { aiPreferenceRules } from '../preferences/ai-prompt';
import { PreferencesService } from '../preferences/preferences.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AgentDocument, AgentPlan } from './agents.types';
import type { ListAgentRunsQuery, RunAgentDto } from './agents.schemas';
import { AgentOrchestrator } from './orchestrator.service';

const runSelect = {
  id: true,
  instruction: true,
  agentKinds: true,
  documentIds: true,
  plan: true,
  result: true,
  createdAt: true,
} as const;

@Injectable()
export class AgentsService {
  private readonly maxChars: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly orchestrator: AgentOrchestrator,
    private readonly preferences: PreferencesService,
    config: ConfigService<Env, true>,
  ) {
    this.maxChars = config.get('AI_MAX_DOCUMENT_CHARS', { infer: true });
  }

  /** Agents available for this deployment. */
  available() {
    return { agents: this.orchestrator.list() };
  }

  async run(userId: string, dto: RunAgentDto) {
    const ids = [...new Set(dto.documentIds)];
    // getForAnalysis enforces the caller's VIEWER permission on every document,
    // so a user can never feed someone else's document to an agent.
    const loaded = await Promise.all(
      ids.map((id) => this.documents.getForAnalysis(userId, id)),
    );

    const documents: AgentDocument[] = loaded.map((doc) => ({
      id: doc.id,
      name: doc.originalName,
      text: doc.extractedText.slice(0, this.maxChars),
    }));

    const aiPrefs = (await this.preferences.get(userId)).ai;
    const preferences = aiPreferenceRules(aiPrefs, { translation: false });

    const outcome = await this.orchestrator.run({
      userId,
      instruction: dto.instruction,
      documents,
      preferences,
      format: dto.format,
      agents: dto.agents,
    });

    const saved = await this.prisma.agentRun.create({
      data: {
        userId,
        instruction: dto.instruction,
        agentKinds: outcome.plan.agents,
        documentIds: ids,
        plan: outcome.plan as unknown as Prisma.InputJsonValue,
        result: {
          results: outcome.results,
          failures: outcome.failures,
        } as unknown as Prisma.InputJsonValue,
      },
      select: runSelect,
    });

    return {
      run: { ...saved, plan: outcome.plan as AgentPlan },
    };
  }

  async list(userId: string, query: ListAgentRunsQuery) {
    const where = {
      userId,
      ...(query.documentId ? { documentIds: { has: query.documentId } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.agentRun.findMany({
        where,
        select: runSelect,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.agentRun.count({ where }),
    ]);
    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  async getOne(userId: string, id: string) {
    const run = await this.prisma.agentRun.findFirst({
      where: { id, userId },
      select: runSelect,
    });
    if (!run) throw new NotFoundException('Agent run not found');
    return { run };
  }

  async remove(userId: string, id: string) {
    const { count } = await this.prisma.agentRun.deleteMany({
      where: { id, userId },
    });
    if (count === 0) throw new NotFoundException('Agent run not found');
    return { message: 'Agent run deleted' };
  }
}
