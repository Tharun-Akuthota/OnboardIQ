import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { analyze, type AnalystTiming } from "@/lib/analyst/agent";
import { createProposal, decideProposal } from "@/lib/analyst/approval";
import type { Turn } from "@/lib/analyst/contract";
import { AnalystError, getExperiment } from "@/lib/analyst/data";

export const runtime = "nodejs";
export const maxDuration = 60;

const digest = (value: string) => createHash("sha256").update(value).digest();
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

function requestTiming(method: "GET" | "POST"): AnalystTiming {
  const requestId = randomUUID();
  const started = performance.now();
  const timing: AnalystTiming = (event, details) => {
    console.info("[analyst:timing]", { requestId, method, event, elapsedMs: Math.round(performance.now() - started), ...details });
  };
  timing("api-request-started");
  return timing;
}

async function timedSnapshot(timing: AnalystTiming) {
  const started = performance.now();
  const experiment = await getExperiment();
  timing("snapshot-fetched", { durationMs: Math.round(performance.now() - started) });
  return experiment;
}

function authenticate(request: Request) {
  const secret = process.env.ANALYST_ACCESS_TOKEN?.trim();
  if (!secret || secret.length < 32) throw new AnalystError("Analyst access needs a server token of at least 32 characters.", 503);
  const header = request.headers.get("Authorization") ?? "";
  if (!header.startsWith("Bearer ") || !timingSafeEqual(digest(header.slice(7)), digest(secret))) {
    throw new AnalystError("Enter a valid Analyst access token.", 401);
  }
}

function failure(error: unknown) {
  return error instanceof AnalystError ? json({ error: error.message }, error.status)
    : json({ error: "The analyst could not complete the request. Try again." }, 502);
}

export async function GET(request: Request) {
  const timing = requestTiming("GET");
  try {
    authenticate(request);
    return json(await timedSnapshot(timing));
  } catch (error) {
    return failure(error);
  } finally {
    timing("api-request-completed");
  }
}

export async function POST(request: Request) {
  const timing = requestTiming("POST");
  try {
    authenticate(request);
    const body = await request.text();
    if (body.length > 14_000) throw new AnalystError("The request is too large.", 413);
    let value;
    try { value = JSON.parse(body); }
    catch { throw new AnalystError("Send a valid analyst request.", 400); }
    if (value?.kind === "decision") {
      if (typeof value.id !== "string" || !/^[a-f0-9-]{36}$/.test(value.id) ||
        !["approve", "reject"].includes(value.decision) || Object.keys(value).length !== 3) {
        throw new AnalystError("Submit an explicit approval or rejection for a valid proposal.", 400);
      }
      return json({ decision: decideProposal(value.id, value.decision) });
    }
    if (value?.kind !== "ask" || typeof value.question !== "string" || !value.question.trim() ||
      value.question.length > 400 || !Array.isArray(value.history) || value.history.length > 8 ||
      value.history.some((turn: Turn) => !turn || !["user", "assistant"].includes(turn.role) ||
        typeof turn.content !== "string" || turn.content.length > 1200)) {
      throw new AnalystError("Ask an experiment question of up to 400 characters.", 400);
    }
    const experiment = await timedSnapshot(timing);
    const insight = await analyze(value.question.trim(), (value.history as Turn[]).map(({ role, content }) => ({ role, content })), experiment, timing);
    const proposal = insight.action === "rehearse_rollout" && experiment.snapshot.rollout !== null
      ? createProposal(experiment.snapshot.rollout) : null;
    return json({ ...experiment, insight, proposal });
  } catch (error) {
    return failure(error);
  } finally {
    timing("api-request-completed");
  }
}
