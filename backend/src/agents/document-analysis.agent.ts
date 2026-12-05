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
  overview: z.string(),
  summary: z.string(),
  keyPoints: z.array(z.string()).default([]),
  entities: z
    .array(z.object({ type: z.string(), value: z.string() }))
    .default([]),
  questions: z
    .array(
      z.object({
        question: z.string(),
        answer: z.string(),
        found: z.boolean().default(false),
      }),
    )
    .default([]),
  openQuestions: z.array(z.string()).default([]),
});

const FORMAT = `{
  "overview": "2-4 sentence overview",
  "summary": "detailed summary",
  "keyPoints": ["..."],
  "entities": [{"type": "person|organization|date|amount|...", "value": "..."}],
  "questions": [{"question": "only questions the instruction actually asks", "answer": "...", "found": true}],
  "openQuestions": ["what the document does not answer"]
}`;

/**
 * Summarizes a document, extracts its important information and answers
 * questions that are based on its content.
 */
@Injectable()
export class DocumentAnalysisAgent implements SpecializedAgent {
  readonly kind: AgentKind = 'DOCUMENT_ANALYSIS';
  readonly title = 'Document analysis';
  readonly description =
    'Summarize a document, pull out its important information and answer questions about it.';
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
          content: `${AGENT_RULES}\n\nYou are the Document Analysis Agent. Analyze the documents, summarize them, extract the facts that matter and answer the questions in the instruction. If the instruction asks no question, return an empty "questions" list.\n\nJSON shape:\n${FORMAT}`,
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
      `## ${data.overview}`,
      data.summary,
      data.keyPoints.length ? `### Key points\n${data.keyPoints.map((p) => `- ${p}`).join('\n')}` : '',
      data.questions.length
        ? `### Questions\n${data.questions
            .map((q) => `**${q.question}**\n${q.answer}`)
            .join('\n\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      agent: this.kind,
      title: this.title,
      data,
      markdown,
    };
  }
}
