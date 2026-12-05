/**
 * Client-side error reporting.
 *
 * Browser errors are captured by `ErrorReporter` and sent to
 * NEXT_PUBLIC_ERROR_REPORT_URL when it is set — a Sentry tunnel, an OTLP/HTTP
 * collector or any endpoint that accepts a JSON POST. Without it the error is
 * only logged to the console, so local development needs no account.
 */
const ENDPOINT = process.env.NEXT_PUBLIC_ERROR_REPORT_URL;

export interface ClientErrorPayload {
  message: string;
  stack?: string;
  source: "error" | "unhandledrejection" | "manual";
  url: string;
  userAgent: string;
  at: string;
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export function reportClientError(
  payload: Omit<ClientErrorPayload, "url" | "userAgent" | "at">,
): void {
  if (typeof window === "undefined") return;

  const body: ClientErrorPayload = {
    ...payload,
    message: truncate(payload.message, 1000),
    stack: payload.stack ? truncate(payload.stack, 8000) : undefined,
    url: window.location.href,
    userAgent: navigator.userAgent,
    at: new Date().toISOString(),
  };

  if (!ENDPOINT) {
    console.error(`[client-error] ${body.message}`, body.stack ?? "");
    return;
  }

  const json = JSON.stringify(body);
  try {
    if (typeof navigator.sendBeacon === "function") {
      const blob = new Blob([json], { type: "application/json" });
      if (navigator.sendBeacon(ENDPOINT, blob)) return;
    }
    void fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: json,
      keepalive: true,
    }).catch(() => {
      /* Reporting must never break the page. */
    });
  } catch {
    /* A blocked beacon or fetch is not worth another error. */
  }
}

/** Installs the global handlers; returns a cleanup function. */
export function installClientErrorReporting(): () => void {
  if (typeof window === "undefined") return () => {};

  const onError = (event: ErrorEvent) => {
    reportClientError({
      message: event.message || "Unknown error",
      stack: event.error instanceof Error ? event.error.stack : undefined,
      source: "error",
    });
  };

  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    reportClientError({
      message:
        reason instanceof Error
          ? reason.message
          : typeof reason === "string"
            ? reason
            : "Unhandled promise rejection",
      stack: reason instanceof Error ? reason.stack : undefined,
      source: "unhandledrejection",
    });
  };

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);

  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
