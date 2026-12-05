import { BadRequestException, Injectable } from '@nestjs/common';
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
  documents: z.array(z.string()).default([]),
  similarities: z
    .array(
      z.object({
        topic: z.string(),
        detail: z.string().default(''),
        documents: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  differences: z
    .array(
      z.object({
        topic: z.string(),
        perDocument: z
          .array(z.object({ document: z.string(), detail: z.string() }))
          .default([]),
        significance: z.string().default(''),
      }),
    )
    .default([]),
  changes: z
    .array(
      z.object({
        area: z.string(),
        from: z.string().default(''),
        to: z.string().default(''),
        documents: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  conclusion: z.string().default(''),
});

const FORMAT = `{
  "documents": ["exact document names compared"],
  "similarities": [{"topic": "...", "detail": "...", "documents": ["..."]}],
  "differences": [{"topic": "...", "perDocument": [{"document": "...", "detail": "..."}], "significance": "why it matters"}],
  "changes": [{"area": "...", "from": "older value", "to": "newer value", "documents": ["..."]}],
  "conclusion": "short overall comparison"
}`;

/** Compares two or more documents: overlaps, differences and changes. */
@Injectable()
export class DocumentComparisonAgent implements SpecializedAgent {
  readonly kind: AgentKind = 'DOCUMENT_COMPARISON';
  readonly title = 'Document comparison';
  readonly description =
    'Compare two or more documents and report similarities, differences and important changes.';
  readonly minDocuments = 2;

  private readonly maxChars: number;

  constructor(
    private readonly ai: AiService,
    config: ConfigService<Env, true>,
  ) {
    this.maxChars = config.get('AI_MAX_DOCUMENT_CHARS', { infer: true });
  }

  async run(input: AgentInput): Promise<AgentRunResult> {
    if (input.documents.length < this.minDocuments) {
      throw new BadRequestException(
        'Document comparison needs at least two documents.',
      );
    }

    const data = await this.ai.completeJson(
      [
        {
          role: 'system',
          content: `${AGENT_RULES}\n\nYou are the Document Comparison Agent. Compare the documents topic by topic. Use the exact document names you were given. Describe a real difference only when the documents actually say different things; note when a topic is simply missing from one of them.\n\nJSON shape:\n${FORMAT}`,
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
        temperature: 0.1,
        maxTokens: 3500,
        usage: { userId: input.userId, feature: 'AGENT' },
      },
    );

    const markdown = [
      `## Comparison: ${data.documents.join(' vs ') || 'documents'}`,
      data.similarities.length
        ? `### Similarities\n${data.similarities
            .map((s) => `- **${s.topic}** — ${s.detail}`)
            .join('\n')}`
        : '',
      data.differences.length
        ? `### Differences\n${data.differences
            .map(
              (d) =>
                `- **${d.topic}**\n${d.perDocument
                  .map((p) => `  - *${p.document}*: ${p.detail}`)
                  .join('\n')}${d.significance ? `\n  _Why it matters:_ ${d.significance}` : ''}`,
            )
            .join('\n')}`
        : '',
      data.changes.length
        ? `### Changes\n${data.changes
            .map((c) => `- **${c.area}**: ${c.from} → ${c.to}`)
            .join('\n')}`
        : '',
      data.conclusion ? `### Conclusion\n${data.conclusion}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return { agent: this.kind, title: this.title, data, markdown };
  }
}
