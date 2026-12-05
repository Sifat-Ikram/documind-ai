import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { AiService } from '../ai/ai.service';
import type {
  AgentDocument,
  AgentFailure,
  AgentInput,
  AgentKind,
  AgentPlan,
  AgentRunResult,
  SpecializedAgent,
} from './agents.types';
import { DataExtractionAgent } from './data-extraction.agent';
import { DocumentAnalysisAgent } from './document-analysis.agent';
import { DocumentComparisonAgent } from './document-comparison.agent';
import { ReportGenerationAgent } from './report-generation.agent';
import { ResearchAgent } from './research.agent';

const PLAN_SCHEMA = z.object({
  agents: z.array(z.string()).default([]),
  reason: z.string().default(''),
  problem: z.string().nullable().default(null),
});

export interface OrchestratorInput {
  userId: string;
  instruction: string;
  documents: AgentDocument[];
  preferences?: string;
  format?: 'MARKDOWN' | 'STRUCTURED';
  /** Skip planning and run exactly these agents. */
  agents?: AgentKind[];
}

export interface OrchestratorOutcome {
  plan: AgentPlan;
  results: AgentRunResult[];
  failures: AgentFailure[];
}

/** Keyword hints used when the classifier is unavailable or unsure. */
const KEYWORD_ROUTES: { pattern: RegExp; agent: AgentKind }[] = [
  { pattern: /\b(compare|comparison|versus|vs\.?|difference between)\b/i, agent: 'DOCUMENT_COMPARISON' },
  { pattern: /\b(extract|structured data|json|table of|pull out the (fields|numbers))\b/i, agent: 'DATA_EXTRACTION' },
  { pattern: /\b(research|investigate|find out|gather|sources?)\b/i, agent: 'RESEARCH' },
  { pattern: /\b(report|write[- ]up|briefing|memo)\b/i, agent: 'REPORT_GENERATION' },
];

const MAX_AGENTS_PER_RUN = 3;

@Injectable()
export class AgentOrchestrator {
  private readonly logger = new Logger(AgentOrchestrator.name);
  private readonly agents: Map<AgentKind, SpecializedAgent>;

  constructor(
    private readonly ai: AiService,
    analysis: DocumentAnalysisAgent,
    research: ResearchAgent,
    extraction: DataExtractionAgent,
    comparison: DocumentComparisonAgent,
    report: ReportGenerationAgent,
  ) {
    this.agents = new Map(
      [analysis, research, extraction, comparison, report].map((agent) => [
        agent.kind,
        agent,
      ]),
    );
  }

  list() {
    return [...this.agents.values()].map((agent) => ({
      kind: agent.kind,
      title: agent.title,
      description: agent.description,
      minDocuments: agent.minDocuments,
    }));
  }

  /** Understands the request and decides which agents it needs. */
  async plan(
    instruction: string,
    documents: AgentDocument[],
  ): Promise<AgentPlan> {
    const available = this.list();
    let requested: AgentKind[] = [];
    let reason = '';
    let problem: string | null = null;
    let usedFallback = false;

    try {
      const plan = await this.ai.completeJson(
        [
          {
            role: 'system',
            content: `You are the orchestrator of a document assistant. Choose the specialized agents that answer the user's request. Available agents:\n${available
              .map((a) => `- ${a.kind}: ${a.description} (needs >= ${a.minDocuments} documents)`)
              .join('\n')}\n\nReply with ONLY JSON: {"agents": ["KIND"], "reason": "short", "problem": "null or a short explanation when the request cannot be done with the given documents"}. Pick at most ${MAX_AGENTS_PER_RUN} agents, and combine them when the request needs several.`,
          },
          {
            role: 'user',
            content: `Documents provided: ${documents.length}${
              documents.length ? ` (${documents.map((d) => d.name).join(', ')})` : ''
            }\nRequest:\n"""\n${instruction}\n"""`,
          },
        ],
        PLAN_SCHEMA,
        { temperature: 0, maxTokens: 400, usage: { userId: null, feature: 'AGENT' } },
      );
      requested = plan.agents
        .filter((kind): kind is AgentKind => this.agents.has(kind as AgentKind))
        .slice(0, MAX_AGENTS_PER_RUN);
      reason = plan.reason;
      problem = plan.problem;
    } catch (err) {
      usedFallback = true;
      this.logger.warn(`Agent planning failed, using keyword routing: ${String(err)}`);
    }

    if (requested.length === 0) {
      requested = this.keywordRoute(instruction);
      if (!reason) reason = 'Matched the instruction with keyword routing.';
    }

    requested = [...new Set(requested)];
    if (requested.length === 0) requested = ['DOCUMENT_ANALYSIS'];

    const failures = requested.filter(
      (kind) => documents.length < (this.agents.get(kind)?.minDocuments ?? 1),
    );
    if (failures.length > 0 && !problem) {
      problem = `The ${failures
        .map((kind) => this.agents.get(kind)?.title ?? kind)
        .join(', ')} agent needs more documents than were provided.`;
    }

    return { agents: requested, reason, problem, usedFallback };
  }

  /** Runs the planned agents; a single failure never hides the other results. */
  async run(input: OrchestratorInput): Promise<OrchestratorOutcome> {
    const plan = input.agents?.length
      ? {
          agents: [...new Set(input.agents)].slice(0, MAX_AGENTS_PER_RUN),
          reason: 'Agents were chosen explicitly.',
          problem: null,
          usedFallback: false,
        }
      : await this.plan(input.instruction, input.documents);

    const runnable = plan.agents.filter((kind) => {
      const agent = this.agents.get(kind);
      return !!agent && input.documents.length >= agent.minDocuments;
    });

    if (runnable.length === 0) {
      return { plan, results: [], failures: [] };
    }

    const agentInput: AgentInput = {
      userId: input.userId,
      instruction: input.instruction,
      documents: input.documents,
      preferences: input.preferences,
      format: input.format,
    };

    const settled = await Promise.allSettled(
      runnable.map((kind) => this.agents.get(kind)!.run(agentInput)),
    );

    const results: AgentRunResult[] = [];
    const failures: AgentFailure[] = [];
    settled.forEach((outcome, index) => {
      if (outcome.status === 'fulfilled') {
        results.push(outcome.value);
        return;
      }
      const reason =
        outcome.reason instanceof Error ? outcome.reason.message : 'Agent failed';
      this.logger.warn(`Agent ${runnable[index]} failed: ${reason}`);
      failures.push({ agent: runnable[index], error: reason });
    });

    if (results.length === 0 && failures.length > 0) {
      const error = (settled[0] as PromiseRejectedResult).reason;
      throw error instanceof Error ? error : new Error('All agents failed');
    }

    return { plan, results, failures };
  }

  private keywordRoute(instruction: string): AgentKind[] {
    const found = KEYWORD_ROUTES.filter((route) => route.pattern.test(instruction)).map(
      (route) => route.agent,
    );
    if (found.length > 0) return found;
    if (/\b(summar(y|ize)|analy[sz]e|explain|what does)\b/i.test(instruction)) {
      return ['DOCUMENT_ANALYSIS'];
    }
    return ['DOCUMENT_ANALYSIS'];
  }
}
