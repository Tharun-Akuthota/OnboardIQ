"use client";

import { useState, type FormEvent } from "react";
import { categories, evidenceLabels, initialSummaryQuestion, type Decision, type History, type Insight, type Proposal, type Snapshot, type Turn } from "@/lib/analyst/contract";

const prompts = [
  initialSummaryQuestion,
  "What do the conversion rates tell us?",
  "Is there enough evidence to declare a winner?",
  "Are there any tracking or configuration risks?",
  "Review the exposure and conversion history.",
  "Propose a sandbox rollout rehearsal.",
];

const pct = (value: number | null, fractional = false) =>
  value === null ? "Unavailable" : new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 }).format(fractional ? value : value / 100);
const count = (value: number | null) => value === null ? "Unavailable" : value.toLocaleString("en");
const stamp = (value: string) => new Date(value).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });

type ResponseData = {
  error?: string;
  snapshot?: Snapshot;
  history?: History;
  insight?: Insight;
  proposal?: Proposal | null;
  decision?: Decision;
};

export function ExperimentAnalyst() {
  const [token, setToken] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [result, setResult] = useState<Pick<ResponseData, "snapshot" | "history">>({});
  const [conversation, setConversation] = useState<Turn[]>([]);
  const [insight, setInsight] = useState<Insight>();
  const [proposal, setProposal] = useState<Proposal>();
  const [decision, setDecision] = useState<Decision>();
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function request(payload?: object): Promise<ResponseData> {
    const response = await fetch("/api/analyst", {
      method: payload ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token.trim()}`, ...(payload ? { "Content-Type": "application/json" } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
      cache: "no-store",
    });
    const body = await response.text();
    if (response.status === 504 && (
      response.headers.get("x-vercel-error") === "FUNCTION_INVOCATION_TIMEOUT" || body.includes("FUNCTION_INVOCATION_TIMEOUT")
    )) {
      throw new Error("Vercel reached its function time limit. Try again. The Flagsmith snapshot is still available.");
    }
    let data: ResponseData;
    try { data = JSON.parse(body) as ResponseData; }
    catch { throw new Error("The analyst could not read the server response. Try again."); }
    if (!response.ok) throw new Error(data.error || "The analyst request failed.");
    return data;
  }

  async function ask(text: string, initial = false) {
    if (!text.trim() || busy && !initial) return;
    setBusy("Analyzing the latest Flagsmith snapshot…");
    setError("");
    try {
      const data = await request({ kind: "ask", question: text.trim(), history: initial ? [] : conversation.slice(-8) });
      const answer = data.insight;
      if (!answer) throw new Error("No insight was returned.");
      setResult({ snapshot: data.snapshot, history: data.history });
      setInsight(answer);
      setConversation((previous) => [...previous, { role: "user", content: text }, { role: "assistant", content: answer.interpretation }]);
      setProposal(data.proposal ?? undefined);
      setDecision(undefined);
      setQuestion("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Analysis failed.");
    } finally {
      setBusy("");
    }
  }

  async function unlock(event: FormEvent) {
    event.preventDefault();
    setBusy("Reading Flagsmith…");
    setError("");
    try {
      const data = await request();
      setResult({ snapshot: data.snapshot, history: data.history });
      setUnlocked(true);
      await ask(prompts[0], true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the experiment.");
    } finally {
      setBusy("");
    }
  }

  async function review(choice: "approve" | "reject") {
    if (!proposal || decision || busy) return;
    setBusy(choice === "approve" ? "Verifying the isolated rehearsal…" : "Recording rejection…");
    setError("");
    try {
      const data = await request({ kind: "decision", id: proposal.id, decision: choice });
      setDecision(data.decision);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not record the decision.");
    } finally {
      setBusy("");
    }
  }

  const snapshot = result.snapshot;
  return (
    <div className="space-y-6">
      <header>
        <p className="eyebrow text-teal-800">Launchboard · Experimentation</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">Experiment Analyst</h1>
        <p className="mt-3 max-w-2xl text-slate-600">Read the latest computed Flagsmith results, understand uncertainty, and review a recommended next step.</p>
      </header>
      {!unlocked && (
        <form onSubmit={unlock} className="panel max-w-lg space-y-4 p-5">
          <label className="form-field">Analyst access token
            <input type="password" autoComplete="off" className="field" required disabled={!!busy} maxLength={300} value={token} onChange={(event) => setToken(event.target.value)} />
          </label>
          <button type="submit" className="button button-primary" disabled={!!busy}>Open analyst</button>
        </form>
      )}
      {snapshot && (
        <>
          <section className="panel space-y-4 p-5 sm:p-6" aria-label="Flagsmith experiment data">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-teal-800">Flagsmith data · Experiment #{snapshot.id}</p>
                <h2 className="mt-1 text-2xl font-semibold">{snapshot.name}</h2>
              </div>
              <span className="rounded-full bg-teal-50 px-3 py-1 text-sm capitalize text-teal-900">{snapshot.status}</span>
            </div>
            <p className="max-w-3xl text-sm text-slate-600">{snapshot.hypothesis}</p>
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="font-semibold">Feature flag</dt><dd className="break-all">{snapshot.flag}</dd></div>
              <div><dt className="font-semibold">Primary metric</dt><dd className="break-all">{snapshot.metric.name} · {snapshot.metric.aggregation} · {snapshot.metric.direction}</dd></div>
              <div><dt className="font-semibold">Rollout</dt><dd>{pct(snapshot.rollout)} · {pct(snapshot.controlAllocation)} control{snapshot.rolloutEnabled === false ? " · Disabled" : ""}</dd></div>
            </dl>
            <p className="text-xs text-slate-600">{snapshot.asOf ? `Results as of ${stamp(snapshot.asOf)}` : "No results timestamp supplied"}{snapshot.lastResultError ? " · Flagsmith reports a results refresh error." : ""}</p>
            {snapshot.resultsState !== "available" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{snapshot.resultsState === "missing" ? "Flagsmith has no computed metric results yet." : "Flagsmith results could not be read. Experiment configuration is available."}</p>}
            <div className="overflow-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-600">
                  <tr>{["Variant", "Allocation", "Exposed", "Converted", "Rate · derived", "95% credible interval", "Win probability"].map((label) => <th key={label} scope="col" className="px-2 py-3">{label}</th>)}</tr>
                </thead>
                <tbody>
                  {snapshot.variants.map((variant) => (
                    <tr key={variant.key} className="border-b border-slate-100">
                      <th scope="row" className="px-2 py-3 capitalize">{variant.key}</th>
                      <td className="px-2">{pct(variant.allocation)}</td>
                      <td className="px-2">{count(variant.exposures)}</td>
                      <td className="px-2">{count(variant.conversions)}</td>
                      <td className="px-2">{pct(snapshot.derived.rates[variant.key], true)}</td>
                      <td className="px-2">{variant.interval ? variant.interval.map((bound) => pct(bound, true)).join(" to ") : "Unavailable"}</td>
                      <td className="px-2">{pct(variant.winProbability, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-600">Rates use converted identities divided by exposures. Flagsmith intervals and win probabilities use its reference comparison.</p>
            {snapshot.derived.observedLeader && <p className="text-sm font-semibold text-teal-900">Higher observed conversion rate · {snapshot.derived.observedLeader === "guided" ? "Guided" : "Instant"}</p>}
            <p className="text-xs text-slate-600">Sample ratio mismatch p-value · {snapshot.sampleRatioPValue === null ? "Unavailable" : snapshot.sampleRatioPValue.toPrecision(4)}</p>
            {snapshot.derived.limitedSample && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Still collecting data. Observed rates alone do not establish a winner.</p>}
            {result.history && <HistoryPanel history={result.history} />}
          </section>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="panel space-y-4 p-5 sm:p-6" aria-labelledby="analysis-title">
              <h2 id="analysis-title" className="text-xl font-semibold">AI analysis</h2>
              {conversation.length > 0 ? (
                <div className="max-h-96 space-y-3 overflow-y-auto" aria-live="polite">
                  {conversation.map((turn, i) => (
                    <div key={i} className={turn.role === "user" ? "ml-8 rounded-xl bg-teal-50 p-3 text-sm" : "rounded-xl bg-slate-50 p-3 text-sm"}>
                      <p className="mb-1 font-semibold">{turn.role === "user" ? "You" : "Analyst interpretation"}</p>
                      <p className="whitespace-pre-wrap">{turn.content}</p>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-slate-600">Analyst interpretations appear here.</p>}
              <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void ask(question); }}>
                <label className="form-field">Ask about this experiment
                  <textarea className="field" rows={2} maxLength={400} value={question} onChange={(event) => setQuestion(event.target.value)} />
                </label>
                <button className="button button-primary" disabled={!!busy || !question.trim()}>Ask analyst</button>
              </form>
              <div className="flex flex-wrap gap-2" aria-label="Example questions">
                {prompts.slice(1).map((prompt) => <button key={prompt} className="rounded-lg border border-teal-100 px-2.5 py-1.5 text-left text-xs text-teal-900 disabled:opacity-50" disabled={!!busy} onClick={() => void ask(prompt)}>{prompt}</button>)}
              </div>
            </section>
            <section className="panel space-y-4 p-5 sm:p-6" aria-labelledby="recommendation-title">
              <h2 id="recommendation-title" className="text-xl font-semibold">Recommendation</h2>
              {insight ? (
                <>
                  <div className="rounded-xl bg-teal-50 p-4">
                    <p className="text-xs font-semibold text-teal-800">{categories[insight.category]}</p>
                    <p className="mt-1 font-semibold">{insight.recommendation}</p>
                    <p className="mt-2 text-sm">{insight.reason}</p>
                  </div>
                  <dl className="space-y-3 text-sm">
                    <div><dt className="font-semibold">Evidence</dt><dd>{insight.evidence.map((key) => evidenceLabels[key]).join(" · ")}</dd></div>
                    {([["Uncertainty", insight.uncertainty], ["Expected impact", insight.impact], ["Risks", insight.risks], ["Next action", insight.nextAction]]).map(([label, value]) =>
                      <div key={label}><dt className="font-semibold">{label}</dt><dd className="text-slate-700">{value}</dd></div>)}
                  </dl>
                  {proposal && (
                    <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/40 p-4">
                      <h3 className="font-semibold">Review sandbox rollout rehearsal</h3>
                      <p className="text-sm">This review changes an isolated simulation. Live experiment #{snapshot.id} is read-only.</p>
                      <dl className="grid grid-cols-2 gap-3 text-sm">
                        <div><dt>Current rehearsal rollout</dt><dd className="font-semibold">{pct(proposal.current)}</dd></div>
                        <div><dt>Proposed rehearsal rollout</dt><dd className="font-semibold">{pct(proposal.proposed)}</dd></div>
                      </dl>
                      {decision ? <p role="status" className="text-sm font-semibold">{decision.status === "verified" ? `Rehearsal applied and verified at ${pct(decision.rollout)}.` : "Rejected. The rehearsal stays at its original rollout."}</p> : (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className="button button-primary" disabled={!!busy} onClick={() => void review("approve")}>Approve rehearsal</button>
                          <button type="button" className="button button-secondary" disabled={!!busy} onClick={() => void review("reject")}>Reject</button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : <p className="text-sm text-slate-600">Ask the analyst for a data-backed next step.</p>}
            </section>
          </div>
        </>
      )}
      {busy && <p role="status" className="rounded-lg bg-teal-50 p-3 text-sm text-teal-900">{busy}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
    </div>
  );
}

function HistoryPanel({ history }: { history: History }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold text-teal-900">Available Flagsmith history</summary>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {(["exposures", "conversions"] as const).map((kind) => (
          <div key={kind}>
            <h3 className="font-semibold capitalize">{kind} · {history[kind].granularity}</h3>
            {history[kind].points.length === 0 ? <p className="mt-1 text-slate-600">No buckets returned.</p> : (
              <ul className="mt-1 max-h-40 space-y-2 overflow-auto text-xs">
                {history[kind].points.map((row) => <li key={row.bucket}><time dateTime={row.bucket}>{stamp(row.bucket)}</time> · Guided {count(row.guided)} · Instant {count(row.instant)}</li>)}
              </ul>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}
