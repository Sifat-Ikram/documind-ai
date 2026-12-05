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
  title: z.string(),
  executiveSummary: z.string(),
  sections: z
    .array(
      z.object({
        heading: z.string(),
        body: z.string().default(''),
        bullets: z.array(z.string()).default([]),
        sources: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  conclusions: z.array(z.string()).default([]),
  recommendations: z.array(z.string()).default([]),
});

const FORMAT = `{
  "title": "report title",
  "executiveSummary": "one short paragraph",
  "sections": [{"heading": "...", "body": "...", "bullets": ["..."], "sources": ["document name"]}],
  "conclusions": ["..."],
  "recommendations": ["..."]
}`;

/**
 * Builds a structured report from documents and/or earlier agent results.
 * `format: 'MARKDOWN'` also returns the rendered report, ready to export.
 */
@Injectable()
export class ReportGenerationAgent implements SpecializedAgent {
  readonly kind: AgentKind = 'REPORT_GENERATION';
  readonly title = 'Report generation';
  readonly description =
    'Generate a structured report (summary, sections, conclusions, recommendations) from documents.';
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
          content: `${AGENT_RULES}\n\nYou are the Report Generation Agent. Write a clear, well organized report from the documents. Use short sections with concrete content. Every claim in a section must be supported by the documents; list the document names under "sources". Mark anything you infer yourself as a recommendation or conclusion rather than as fact.\n\nJSON shape:\n${FORMAT}`,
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
        temperature: 0.3,
        maxTokens: 4000,
        usage: { userId: input.userId, feature: 'AGENT' },
      },
    );

    const markdown = [
      `# ${data.title}`,
      `## Executive summary\n${data.executiveSummary}`,
      ...data.sections.map(
        (s) =>
          `## ${s.heading}\n${[s.body, s.bullets.map((b) => `- ${b}`).join('\n')]
            .filter(Boolean)
            .join('\n\n')}${s.sources.length ? `\n\n_Sources: ${s.sources.join(', ')}_` : ''}`,
      ),
      data.conclusions.length
        ? `## Conclusions\n${data.conclusions.map((c) => `- ${c}`).join('\n')}`
        : '',
      data.recommendations.length
        ? `## Recommendations\n${data.recommendations.map((r) => `- ${r}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      agent: this.kind,
      title: this.title,
      data,
      markdown: input.format === 'MARKDOWN' ? markdown : undefined,
    };
  }
}
