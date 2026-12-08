"use client";

import { FiAlertTriangle, FiXCircle } from "react-icons/fi";
import { Markdown } from "@/components/ui/markdown";
import { cn } from "@/lib/cn";
import type { AgentKind, AgentRun } from "@/types/api";

export const AGENT_LABELS: Record<AgentKind, string> = {
  DOCUMENT_ANALYSIS: "Document analysis",
  RESEARCH: "Research",
  DATA_EXTRACTION: "Data extraction",
  DOCUMENT_COMPARISON: "Document comparison",
  REPORT_GENERATION: "Report generation",
};

export function AgentKindBadge({ kind }: { kind: AgentKind }) {
  return (
    <span className="rounded-full bg-ai-soft px-2 py-0.5 text-xs font-medium text-ai">
      {AGENT_LABELS[kind] ?? kind}
    </span>
  );
}

const humanize = (key: string) =>
  key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function Primitive({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === "")
    return <span className="text-text-muted">—</span>;
  if (typeof value === "boolean") return <>{value ? "Yes" : "No"}</>;
  return <>{String(value)}</>;
}

function DataValue({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-text-muted">—</span>;
    const flat = value.every(
      (entry) => entry === null || typeof entry !== "object",
    );
    if (flat)
      return (
        <ul className="list-disc space-y-1 pl-5">
          {value.map((entry, index) => (
            <li key={index}>
              <Primitive value={entry} />
            </li>
          ))}
        </ul>
      );
    return (
      <div className="space-y-2">
        {value.map((entry, index) => (
          <div
            key={index}
            className="rounded-lg border border-border bg-surface-muted px-3 py-2"
          >
            <DataValue value={entry} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }

  if (isRecord(value) && depth < 4) {
    const entries = Object.entries(value);
    if (!entries.length) return <span className="text-text-muted">—</span>;
    return (
      <dl className="space-y-2.5">
        {entries.map(([key, entry]) => (
          <div key={key} className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:gap-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-text-muted">
              {humanize(key)}
            </dt>
            <dd className="min-w-0 text-sm text-text">
              <DataValue value={entry} depth={depth + 1} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }

  if (value !== null && typeof value === "object")
    return (
      <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-surface-muted p-2 text-xs text-text">
        {JSON.stringify(value, null, 2)}
      </pre>
    );

  return (
    <span className="text-sm text-text">
      <Primitive value={value} />
    </span>
  );
}

export function AgentResults({
  run,
  className,
}: {
  run: AgentRun;
  className?: string;
}) {
  const plan = run.plan;
  const results = run.result?.results ?? [];
  const failures = run.result?.failures ?? [];

  return (
    <div className={cn("space-y-4", className)}>
      {plan?.problem && (
        <div className="flex gap-2.5 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">
          <FiAlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{plan.problem}</p>
        </div>
      )}

      {plan && (
        <div className="rounded-xl border border-border bg-surface px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {plan.agents.length > 0 ? (
              plan.agents.map((kind) => <AgentKindBadge key={kind} kind={kind} />)
            ) : (
              <span className="text-sm text-text-muted">
                No agent was selected for this request.
              </span>
            )}
            {plan.usedFallback && (
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs text-text-muted">
                automatic routing
              </span>
            )}
          </div>
          {plan.reason && (
            <p className="mt-2 text-sm text-text-muted">{plan.reason}</p>
          )}
        </div>
      )}

      {results.map((result) => (
        <article
          key={result.agent}
          className="rounded-xl border border-border bg-surface"
        >
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h3 className="text-sm font-semibold text-text">{result.title}</h3>
            <AgentKindBadge kind={result.agent} />
          </header>
          <div className="px-4 py-4">
            {result.markdown ? (
              <Markdown className="text-sm leading-relaxed">
                {result.markdown}
              </Markdown>
            ) : (
              <DataValue value={result.data} />
            )}
          </div>
        </article>
      ))}

      {failures.length > 0 && (
        <ul className="space-y-2">
          {failures.map((failure) => (
            <li
              key={failure.agent}
              className="flex gap-2.5 rounded-xl bg-error-soft px-4 py-3 text-sm text-error-text"
            >
              <FiXCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>
                <span className="font-medium">
                  {AGENT_LABELS[failure.agent] ?? failure.agent}
                </span>{" "}
                could not finish: {failure.error}
              </p>
            </li>
          ))}
        </ul>
      )}

      {results.length === 0 && failures.length === 0 && !plan?.problem && (
        <p className="text-sm text-text-muted">
          The agents returned nothing for this request. Try a more specific
          instruction.
        </p>
      )}
    </div>
  );
}
