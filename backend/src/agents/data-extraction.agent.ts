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

const valueSchema = z.string().nullable();

const RESULT_SCHEMA = z.object({
  fields: z.array(z.string()).default([]),
  records: z
    .array(
      z.object({
        label: z.string().default(''),
        fields: z.record(z.string(), valueSchema).default({}),
        confidence: z.number().min(0).max(1).default(0.5),
        source: z.string().nullable().default(null),
      }),
    )
    .default([]),
  table: z
    .object({
      columns: z.array(z.string()).default([]),
      rows: z.array(z.array(z.string())).default([]),
    })
    .nullable()
    .default(null),
  missing: z.array(z.string()).default([]),
  notes: z.string().nullable().default(null),
});

const FORMAT = `{
  "fields": ["the field names you extracted"],
  "records": [{"label": "row name", "fields": {"field": "value or null"}, "confidence": 0.0, "source": "document name or null"}],
  "table": {"columns": ["..."], "rows": [["..."]]},
  "missing": ["requested fields that were not found"],
  "notes": "caveats, ambiguous values, or null"
}`;

/**
 * Turns unstructured documents into structured JSON/table data. Values the
 * document does not state are returned as null and listed under "missing"
 * instead of being invented.
 */
@Injectable()
export class DataExtractionAgent implements SpecializedAgent {
  readonly kind: AgentKind = 'DATA_EXTRACTION';
  readonly title = 'Data extraction';
  readonly description =
    'Extract structured data (JSON rows and tables) from documents, with missing values marked instead of guessed.';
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
          content: `${AGENT_RULES}\n\nYou are the Data Extraction Agent. Extract exactly the data the instruction asks for. Use null for a field the document does not state — do not guess or leave it out. Keep every value as a string. Also return the same records as a table when they fit a grid.\n\nJSON shape:\n${FORMAT}`,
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

    return { agent: this.kind, title: this.title, data };
  }
}
