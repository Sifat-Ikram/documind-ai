import type { ConfigService } from '@nestjs/config';
// The AI service pulls in the Prisma client; agents only need the class for DI.
jest.mock('../ai/ai.service', () => ({ AiService: class AiService {} }));
import type { AiService } from '../ai/ai.service';
import type { Env } from '../config/env';
import type { AgentDocument } from './agents.types';
import { DataExtractionAgent } from './data-extraction.agent';
import { DocumentAnalysisAgent } from './document-analysis.agent';
import { DocumentComparisonAgent } from './document-comparison.agent';
import { AgentOrchestrator } from './orchestrator.service';
import { ReportGenerationAgent } from './report-generation.agent';
import { ResearchAgent } from './research.agent';

const fakeConfig = {
  get: () => 40_000,
} as unknown as ConfigService<Env, true>;

const doc = (name: string): AgentDocument => ({
  id: name,
  name,
  text: `${name} content about the project budget.`,
});

const build = (ai: Partial<AiService>) => {
  const service = ai as AiService;
  return new AgentOrchestrator(
    service,
    new DocumentAnalysisAgent(service, fakeConfig),
    new ResearchAgent(service, fakeConfig),
    new DataExtractionAgent(service, fakeConfig),
    new DocumentComparisonAgent(service, fakeConfig),
    new ReportGenerationAgent(service, fakeConfig),
  );
};

describe('AgentOrchestrator', () => {
  it('lists every specialized agent', () => {
    const orchestrator = build({});
    expect(orchestrator.list().map((agent) => agent.kind)).toEqual([
      'DOCUMENT_ANALYSIS',
      'RESEARCH',
      'DATA_EXTRACTION',
      'DOCUMENT_COMPARISON',
      'REPORT_GENERATION',
    ]);
  });

  it('routes by keywords when the classifier is unavailable', async () => {
    const orchestrator = build({
      completeJson: jest.fn().mockRejectedValue(new Error('provider down')),
    });
    const plan = await orchestrator.plan('Compare the two contracts', [
      doc('a'),
      doc('b'),
    ]);
    expect(plan.usedFallback).toBe(true);
    expect(plan.agents).toContain('DOCUMENT_COMPARISON');
  });

  it('ignores agent kinds the classifier invented', async () => {
    const orchestrator = build({
      completeJson: jest.fn().mockResolvedValue({
        agents: ['RESEARCH', 'MADE_UP'],
        reason: 'needs research',
        problem: null,
      }),
    });
    const plan = await orchestrator.plan('research the budget', [doc('a')]);
    expect(plan.agents).toEqual(['RESEARCH']);
  });

  it('flags a comparison that has too few documents to run', async () => {
    const orchestrator = build({
      completeJson: jest.fn().mockResolvedValue({
        agents: ['DOCUMENT_COMPARISON'],
        reason: 'compare',
        problem: null,
      }),
    });
    const result = await orchestrator.run({
      userId: 'user-1',
      instruction: 'compare these',
      documents: [doc('only-one')],
    });
    expect(result.results).toEqual([]);
    expect(result.plan.problem).toMatch(/needs more documents/);
  });

  it('returns the successful agents even when another one fails', async () => {
    const completeJson = jest
      .fn()
      // research agent call
      .mockResolvedValueOnce({
        topic: 'budget',
        findings: [
          {
            claim: 'The budget is 10k',
            evidence: 'budget 10k',
            sourceDocument: 'a',
            confidence: 0.9,
          },
        ],
        conclusions: [],
        gaps: [],
        sources: [{ document: 'a', note: null }],
      })
      // report agent call
      .mockRejectedValueOnce(new Error('model timeout'));

    const orchestrator = build({ completeJson });
    const result = await orchestrator.run({
      userId: 'user-1',
      instruction: 'research and report',
      documents: [doc('a')],
      agents: ['RESEARCH', 'REPORT_GENERATION'],
    });

    expect(result.results).toHaveLength(1);
    expect(result.results[0].agent).toBe('RESEARCH');
    expect(result.failures).toEqual([
      { agent: 'REPORT_GENERATION', error: 'model timeout' },
    ]);
  });

  it('propagates the error when every agent fails', async () => {
    const orchestrator = build({
      completeJson: jest.fn().mockRejectedValue(new Error('all broken')),
    });
    await expect(
      orchestrator.run({
        userId: 'user-1',
        instruction: 'summarize',
        documents: [doc('a')],
        agents: ['DOCUMENT_ANALYSIS'],
      }),
    ).rejects.toThrow('all broken');
  });
});
