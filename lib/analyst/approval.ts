import { randomUUID } from "node:crypto";
import { type Decision, type Proposal } from "./contract";
import { AnalystError } from "./data";

const expiry = 15 * 60 * 1000;
const proposals = new Map<string, { proposal: Proposal; decision?: Decision }>();

export function createProposal(current: number): Proposal | null {
  // Rehearse a single allowlisted action only when the source rollout is as expected.
  if (current !== 100) return null;
  for (const [id, stored] of proposals) {
    if (Date.parse(stored.proposal.expiresAt) <= Date.now()) proposals.delete(id);
  }
  if (proposals.size >= 100) throw new AnalystError("Too many recent rehearsals. Try again after they expire.", 429);
  const proposal: Proposal = {
    id: randomUUID(),
    scope: "Isolated rehearsal",
    current: 100,
    proposed: 50,
    expiresAt: new Date(Date.now() + expiry).toISOString(),
  };
  proposals.set(proposal.id, { proposal });
  return proposal;
}

export function decideProposal(id: string, decision: "approve" | "reject"): Decision {
  const entry = proposals.get(id);
  if (!entry || Date.parse(entry.proposal.expiresAt) <= Date.now()) {
    throw new AnalystError("This rehearsal expired or is no longer on this server instance. Generate a new proposal.", 409);
  }
  if (entry.decision) throw new AnalystError("This rehearsal already has a decision.", 409);
  if (decision !== "approve" && decision !== "reject") throw new AnalystError("Invalid approval decision.", 400);
  const { proposal } = entry;
  if (proposal.scope !== "Isolated rehearsal" || proposal.current !== 100 || proposal.proposed !== 50) {
    throw new AnalystError("This change is outside the permitted rehearsal scope.", 400);
  }
  if (decision === "reject") return entry.decision = { status: "rejected", rollout: proposal.current };

  // This state is created per rehearsal and has no connection to a Flagsmith environment.
  const sandbox = new Map([["rehearsal-rollout", proposal.current]]);
  sandbox.set("rehearsal-rollout", proposal.proposed);
  const rollout = sandbox.get("rehearsal-rollout");
  if (rollout !== proposal.proposed) throw new AnalystError("Rehearsal verification failed.");
  return entry.decision = { status: "verified", rollout };
}
