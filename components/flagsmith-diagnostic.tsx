"use client";

import { useFlagsmith } from "@flagsmith/flagsmith/react";
import { useEffect, useState } from "react";

const diagnosticEvent = "onboardiq_warehouse_test";
const acceptedEvent = "onboardiq:warehouse-test-accepted";
const retryableStatuses = [408, 429, 502, 503, 504];
let lastResponse: number | undefined;
let queued = false;
let sending = false;
let accepted = false;

export async function observeDiagnosticDelivery(input: RequestInfo | URL, options?: RequestInit) {
  const isDiagnostic = options?.method === "POST" &&
    typeof options.body === "string" && options.body.includes(`"event":"${diagnosticEvent}"`);

  // flushEvents resolves even if delivery fails. Observe the SDK's actual response.
  if (isDiagnostic) lastResponse = undefined;
  const response = await fetch(input, options);
  if (isDiagnostic) {
    lastResponse = response.status;
    if (response.ok) {
      accepted = true;
      window.dispatchEvent(new Event(acceptedEvent));
    }
  }
  return response;
}

const connectionMessages = {
  unconfigured: "Set NEXT_PUBLIC_FLAGSMITH_ENVIRONMENT_KEY in .env.local and restart the dev server.",
  loading: "Initializing Flagsmith…",
  error: "Flagsmith could not initialize. Reconnect to retry. If the problem persists, check the environment key and browser storage, then reload.",
  ready: "Flagsmith is ready.",
};

export function FlagsmithDiagnostic({ connection }: { connection: keyof typeof connectionMessages }) {
  const client = useFlagsmith();
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    const markSent = () => setStatus("sent");
    window.addEventListener(acceptedEvent, markSent);
    if (accepted) markSent();
    return () => window.removeEventListener(acceptedEvent, markSent);
  }, []);

  async function sendDiagnostic() {
    if (connection !== "ready" || sending || accepted) return;
    sending = true;
    setStatus("sending");

    try {
      if (!queued) {
        client.trackEvent(diagnosticEvent);
        queued = true;
      }
      await client.flushEvents();
      if (accepted) {
        setStatus("sent");
        return;
      }

      // SDK 12.6 keeps transient failures in its buffer for the next flush.
      queued = lastResponse === undefined || retryableStatuses.includes(lastResponse);
      const denied = lastResponse === 401 || lastResponse === 403;
      setError(lastResponse === undefined
        ? "No response from Flagsmith. Check your connection and try again."
        : `Flagsmith returned HTTP ${lastResponse}. ${denied ? "Check the environment key and reload the page." : "Try again."}`);
      setStatus("error");
    } catch {
      setError("The diagnostic could not be sent. Try again.");
      setStatus("error");
    } finally {
      sending = false;
    }
  }

  return (
    <section aria-labelledby="flagsmith-diagnostic" className="mx-auto my-6 max-w-xl rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
      <h2 id="flagsmith-diagnostic" className="font-semibold text-slate-900">Flagsmith warehouse diagnostic</h2>
      <p className="mt-1">Sends a warehouse test event for development. It is separate from experiment conversions.</p>
      <p className="mt-2" role="status">
        {status === "sending" ? "Sending diagnostic event…" :
          status === "sent" ? "Flagsmith accepted the event. Check the Warehouse tab for processing status." :
          connectionMessages[connection]}
      </p>
      {status === "error" && <p className="mt-2 text-red-800" role="alert">{error}</p>}
      <button
        type="button"
        className="button button-secondary mt-3"
        disabled={connection !== "ready" || status === "sending" || status === "sent" ||
          (status === "error" && (lastResponse === 401 || lastResponse === 403))}
        onClick={sendDiagnostic}
      >
        Send warehouse test event
      </button>
    </section>
  );
}
