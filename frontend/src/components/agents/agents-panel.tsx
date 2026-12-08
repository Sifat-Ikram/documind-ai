"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  FiCheck,
  FiCpu,
  FiFileText,
  FiSearch,
  FiUploadCloud,
  FiZap,
} from "react-icons/fi";
import { AgentResults } from "@/components/agents/agent-result";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/hooks/use-api";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatBytes, plural } from "@/lib/utils";
import type {
  AgentInfo,
  AgentRun,
  DocumentsListResponse,
} from "@/types/api";

const MAX_DOCUMENTS = 5;
const MAX_INSTRUCTION = 4000;

export function AgentsPanel({
  initialDocumentIds = [],
  onRan,
}: {
  initialDocumentIds?: string[];
  onRan?: (run: AgentRun) => void;
}) {
  const agents = useApi<{ agents: AgentInfo[] }>("/agents");
  const documents = useApi<DocumentsListResponse>("/documents?limit=50");

  const [selected, setSelected] = useState<string[]>(
    initialDocumentIds.slice(0, MAX_DOCUMENTS),
  );
  const [filter, setFilter] = useState("");
  const [instruction, setInstruction] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [run, setRun] = useState<AgentRun | null>(null);

  const items = useMemo(() => {
    const list = documents.data?.items ?? [];
    const query = filter.trim().toLowerCase();
    if (!query) return list;
    return list.filter((doc) =>
      doc.originalName.toLowerCase().includes(query),
    );
  }, [documents.data, filter]);

  function toggle(id: string) {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((value) => value !== id);
      if (prev.length >= MAX_DOCUMENTS) return prev;
      return [...prev, id];
    });
  }

  async function submit() {
    const text = instruction.trim();
    if (running || text.length < 3 || selected.length === 0) return;

    setRunning(true);
    setError("");
    try {
      const res = await api<{ run: AgentRun }>("/agents/run", {
        method: "POST",
        body: { instruction: text, documentIds: selected },
      });
      setRun(res.run);
      onRan?.(res.run);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  }

  const canRun =
    instruction.trim().length >= 3 && selected.length > 0 && !running;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-text">
              Choose documents
            </h2>
            <p className="mt-0.5 text-sm text-text-muted">
              The agents only read the files you pick here, up to{" "}
              {MAX_DOCUMENTS}.
            </p>
          </div>
          <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-text-muted">
            {selected.length} of {MAX_DOCUMENTS} selected
          </span>
        </div>

        {documents.error && !documents.data ? (
          <ErrorState error={documents.error} onRetry={documents.reload} />
        ) : documents.loading ? (
          <div className="mt-4 space-y-2">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-14 rounded-xl" />
            ))}
          </div>
        ) : (documents.data?.items.length ?? 0) === 0 ? (
          <div className="mt-2 rounded-xl border border-dashed border-border-strong">
            <EmptyState
              icon={FiFileText}
              title="No documents yet"
              description="Upload a PDF, DOCX or TXT file, then come back and let the agents work on it."
              action={
                <Link
                  href="/documents"
                  className={buttonVariants({ size: "sm" })}
                >
                  <FiUploadCloud className="size-4" aria-hidden="true" />
                  Go to documents
                </Link>
              }
            />
          </div>
        ) : (
          <>
            <div className="relative mt-4">
              <FiSearch
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="Filter documents by name"
                aria-label="Filter documents by name"
                className="h-10 w-full rounded-md border border-border-strong bg-surface pl-9 pr-3 text-sm text-text placeholder:text-text-muted"
              />
            </div>

            <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
              {items.length === 0 ? (
                <li className="rounded-lg border border-border px-3 py-6 text-center text-sm text-text-muted">
                  No document matches “{filter.trim()}”.
                </li>
              ) : (
                items.map((doc) => {
                  const active = selected.includes(doc.id);
                  const full = !active && selected.length >= MAX_DOCUMENTS;
                  return (
                    <li key={doc.id}>
                      <button
                        type="button"
                        onClick={() => toggle(doc.id)}
                        aria-pressed={active}
                        disabled={full}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                          active
                            ? "border-primary bg-primary-soft"
                            : "border-border hover:bg-surface-muted",
                          full && "cursor-not-allowed opacity-50",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded border",
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border-strong bg-surface",
                          )}
                        >
                          {active && <FiCheck className="size-3.5" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-text">
                            {doc.originalName}
                          </span>
                          <span className="block text-xs text-text-muted">
                            {doc.fileType} · {formatBytes(doc.fileSize)} ·{" "}
                            {plural(doc.wordCount, "word")}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5">
        <h2 className="text-[15px] font-semibold text-text">
          What should the agents do?
        </h2>
        <p className="mt-0.5 text-sm text-text-muted">
          Describe the result you need. The AI picks the right specialists on
          its own, and can combine more than one when the request needs it.
        </p>

        <label htmlFor="agent-instruction" className="sr-only">
          Instruction for the agents
        </label>
        <textarea
          id="agent-instruction"
          rows={3}
          maxLength={MAX_INSTRUCTION}
          value={instruction}
          disabled={running}
          onChange={(event) => setInstruction(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder="For example: Compare the two contracts and list every clause that differs, with the risk of each one."
          className="mt-3 w-full resize-y rounded-md border border-border-strong bg-surface px-3.5 py-3 text-sm text-text placeholder:text-text-muted disabled:opacity-60"
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-text-muted">
            {instruction.length}/{MAX_INSTRUCTION} · Ctrl or ⌘ + Enter to run
          </p>
          <Button size="lg" loading={running} disabled={!canRun} onClick={() => void submit()}>
            {!running && <FiZap className="size-4" aria-hidden="true" />}
            Run agents
          </Button>
        </div>

        {!selected.length && instruction.trim().length >= 3 && (
          <p className="mt-2 text-xs text-text-muted">
            Pick at least one document above.
          </p>
        )}

        {error && (
          <p className="mt-3 rounded-md bg-error-soft px-3.5 py-2.5 text-sm text-error-text">
            {error}
          </p>
        )}

        <div className="mt-4 border-t border-border pt-4">
          <p className="text-xs font-medium uppercase tracking-wider text-text-muted">
            Agents available
          </p>
          {agents.loading ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-7 w-32 rounded-full" />
              ))}
            </div>
          ) : agents.error && !agents.data ? (
            <p className="mt-2 text-sm text-text-muted">
              Could not load the agent list.
            </p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {(agents.data?.agents ?? []).map((agent) => (
                <li
                  key={agent.kind}
                  title={agent.description}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-text-muted"
                >
                  <FiCpu className="size-3.5 text-ai" aria-hidden="true" />
                  {agent.title}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {running && (
        <section aria-busy="true" className="space-y-3">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
        </section>
      )}

      {run && !running && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-text">Result</h2>
            <p className="text-xs text-text-muted">
              Saved to your agent history.
            </p>
          </div>
          <AgentResults run={run} />
        </section>
      )}
    </div>
  );
}
