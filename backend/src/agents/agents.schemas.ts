import { z } from 'zod';
import { agentKindSchema } from './agents.types';

export const runAgentSchema = z.object({
  instruction: z
    .string()
    .trim()
    .min(3, 'Describe what you want the agents to do')
    .max(4000),
  documentIds: z
    .array(z.string().min(1))
    .min(1, 'Pick at least one document')
    .max(5, 'At most five documents can be used in one run'),
  /** Optional explicit routing; otherwise the orchestrator decides. */
  agents: z.array(agentKindSchema).max(3).optional(),
  format: z.enum(['MARKDOWN', 'STRUCTURED']).optional(),
});

export type RunAgentDto = z.infer<typeof runAgentSchema>;

export const listAgentRunsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  documentId: z.string().min(1).optional(),
});

export type ListAgentRunsQuery = z.infer<typeof listAgentRunsQuerySchema>;
