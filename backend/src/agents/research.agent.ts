import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { AiService } from '../ai/ai.service';
import { AGENT_RULES, userPrompt } from './agent-prompts';
import type {
  AgentInput,
  AgentKind,
  AgentRunResult,
  SpecializedAgent,
} from './agents.types';
import type { Env } from '../config/env';

const RESULT_SCHEMA = z.object({
  topic: z.string(),
  findings: z
    .array(
      z.object({
        claim: z.string(),
        evidence: z.string().default(''),
        sourceDocument: z.string().default(''),
        confidence: z.number().min(0).max(1).default(0.5),
      }),
    )
    .default([]),
  conclusions: z
    .array(
      z.object({
        conclusion: z.string(),
        reasoning: z.string().default(''),
      }),
    )
    .default([]),
  gaps: z.array(z.string()).default([]),
  sources: z
    .array(
      z.object({
        document: z.string(),
        note: z.string().nullable().default(null),
      }),
    )
    .default([]),
});

const FORMAT = `{
  "topic": "the research question",
  "findings": [{"claim": "...", "evidence": "short quote or paraphrase from the document", "sourceDocument": "exact document name", "confidence": 0.0}],
  "conclusions": [{"conclusion": "an inference you draw", "reasoning": "how the findings support it"}],
  "gaps": ["what the provided documents do not cover"],
  "sources": [{"document": "exact document name", "note": "what it contributed"}]
}`;

/**
 * Structured research over the documents a user owns or can access. Sourced
 * facts (findings) are kept separate from the model's own conclusions, so the
 * UI can label them differently.
 */
@Injectable()
export class ResearchAgent implements SpecializedAgent {
  readonly kind: AgentKind = 'RESEARCH';
  readonly title = 'Research';
  readonly description =
    'Research a question across documents, keep sourced findings apart from conclusions and list what is missing.';
  readonly minDocuments = 1;

  private readonly maxChars: number;

  constructor(
    private readonly ai: AiService,
    config: ConfigService<Env, true>,
  ) {
    this.maxChars = config.get('AI_MAX_DOCUMENT_CHARS', { infer: true });
  }

  async run(input: AgentInput): Promise<AgentRunResult> {
    const data = await this.ai.completeJson(
      [
        {
          role: 'system',
          content: `${AGENT_RULES}\n\nYou are the Research Agent. Build a structured research answer from the documents only. Every finding must name the document it came from and include the evidence text. Put anything you infer yourself under "conclusions", never under "findings". List uncovered aspects under "gaps".\n\nJSON shape:\n${FORMAT}`,
        },
        {
          role: 'user',
          content: userPrompt({
            instruction: input.instruction,
            documents: input.documents,
            format: FORMAT,
            maxChars: this.maxChars,
            preferences: input.preferences,
          }),
        },
      ],
      RESULT_SCHEMA,
      {
        temperature: 0.2,
        maxTokens: 3000,
        usage: { userId: input.userId, feature: 'AGENT' },
      },
    );

    const markdown = [
      `## Research: ${data.topic}`,
      data.findings.length
        ? `### Sourced findings\n${data.findings
            .map(
              (f) =>
                `- **${f.claim}** — from *${f.sourceDocument || 'unknown document'}*${
                  f.evidence ? `\n  > ${f.evidence}` : ''
                }`,
            )
            .join('\n')}`
        : '',
      data.conclusions.length
        ? `### Generated conclusions (not directly stated in the documents)\n${data.conclusions
            .map((c) => `- ${c.conclusion}${c.reasoning ? ` (${c.reasoning})` : ''}`)
            .join('\n')}`
        : '',
      data.gaps.length
        ? `### Gaps\n${data.gaps.map((g) => `- ${g}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return { agent: this.kind, title: this.title, data, markdown };
  }
}
