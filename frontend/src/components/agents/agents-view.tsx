"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FiCpu, FiTrash2 } from "react-icons/fi";
import { AGENT_LABELS, AgentKindBadge, AgentResults } from "./agent-result";
import { AgentsPanel } from "./agents-panel";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/hooks/use-api";
import { api, errorMessage } from "@/lib/api";
import { formatRelative, plural } from "@/lib/utils";
import { toast } from "sonner";
import type { AgentRun, AgentRunsResponse } from "@/types/api";

export function AgentsView() {
  const searchParams = useSearchParams();
  const initialDocumentIds = useMemo(() => {
    const raw = searchParams.getAll("documentId").flatMap((value) => value.split(","));
    return raw.map((value) => value.trim()).filter(Boolean);
  }, [searchParams]);

  const history = useApi<AgentRunsResponse>("/agents/runs?limit=20");
  const [open, setOpen] = useState<AgentRun | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  async function remove(id: string) {
    if (deleting) return;
    setDeleting(id);
    try {
      await api(`/agents/runs/${id}`, { method: "DELETE" });
      if (open?.id === id) setOpen(null);
      history.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">
          AI Agents
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-text-muted">
          Specialist agents read your documents together: analysis, research,
          data extraction, comparison and report writing. Describe the job and
          the AI decides which agents to use.
        </p>
      </header>

      <AgentsPanel
        initialDocumentIds={initialDocumentIds}
        onRan={() => history.reload()}
      />

      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-text">Recent runs</h2>
            <p className="mt-0.5 text-sm text-text-muted">
              {history.data
                ? plural(history.data.total, "saved run")
                : "Your last agent runs are kept here."}
            </p>
          </div>
        </div>

        <div className="mt-4">
          {history.error && !history.data ? (
            <ErrorState error={history.error} onRetry={history.reload} />
          ) : history.loading ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : (history.data?.items.length ?? 0) === 0 ? (
            <div className="rounded-xl border border-dashed border-border-strong">
              <EmptyState
                icon={FiCpu}
                title="No agent runs yet"
                description="Pick your documents and an instruction above. Every run is saved here."
              />
            </div>
          ) : (
            <ul className="space-y-2">
              {(history.data?.items ?? []).map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-start gap-3 rounded-xl border border-border px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setOpen((current) => (current?.id === item.id ? null : item))
                    }
                    aria-expanded={open?.id === item.id}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="line-clamp-2 text-sm font-medium text-text">
                      {item.instruction}
                    </p>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1">
                      {item.agentKinds.map((kind) => (
                        <AgentKindBadge key={kind} kind={kind} />
                      ))}
                      <span className="text-xs text-text-muted">
                        {formatRelative(item.createdAt)}
                      </span>
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete run: ${item.instruction.slice(0, 40)}`}
                    disabled={deleting === item.id}
                    onClick={() => void remove(item.id)}
                  >
                    <FiTrash2 className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {open && (
          <div className="mt-4 space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-text">
                {AGENT_LABELS[open.agentKinds[0] ?? "DOCUMENT_ANALYSIS"]} run
              </h3>
              <Button variant="ghost" size="sm" onClick={() => setOpen(null)}>
                Close
              </Button>
            </div>
            <AgentResults run={open} />
          </div>
        )}
      </section>
    </div>
  );
}
