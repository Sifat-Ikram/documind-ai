import { z } from 'zod';

/**
 * The specialized agents the orchestrator can dispatch to. The values are
 * stored in the database (`AgentRun.agentKinds`), so they are stable ids.
 */
export const AGENT_KINDS = [
  'DOCUMENT_ANALYSIS',
  'RESEARCH',
  'DATA_EXTRACTION',
  'DOCUMENT_COMPARISON',
  'REPORT_GENERATION',
] as const;

export type AgentKind = (typeof AGENT_KINDS)[number];

export const agentKindSchema = z.enum(AGENT_KINDS);

export interface AgentDocument {
  id: string;
  name: string;
  text: string;
}

export interface AgentInput {
  userId: string;
  instruction: string;
  documents: AgentDocument[];
  /** User AI preferences rendered as prompt rules, when available. */
  preferences?: string;
  /** Report-only: how the caller wants the report rendered. */
  format?: 'MARKDOWN' | 'STRUCTURED';
}

export interface AgentRunResult {
  agent: AgentKind;
  title: string;
  data: unknown;
  /** Present when the agent can also serialize its result as Markdown. */
  markdown?: string;
}

export interface SpecializedAgent {
  readonly kind: AgentKind;
  readonly title: string;
  readonly description: string;
  /** How many documents the agent needs before it can run. */
  readonly minDocuments: number;
  run(input: AgentInput): Promise<AgentRunResult>;
}

export interface AgentFailure {
  agent: AgentKind;
  error: string;
}

export interface AgentPlan {
  agents: AgentKind[];
  reason: string;
  /** Set when the request cannot run as asked (missing documents, etc.). */
  problem: string | null;
  usedFallback: boolean;
}
