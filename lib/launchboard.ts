import { activationEvent, activationTimestampForDelivery, experimentKey, recordLaunchActivation, type LaunchActivation, type OnboardingAssignment, type OnboardingVariant } from "@/lib/analytics";
import { getAnonymousIdentity, readAnonymousIdentity } from "@/lib/anonymous-identity";

export const roles = ["Founder", "Product Manager", "Developer", "Designer", "Other"] as const;
export const teamSizes = ["Just me", "2–5", "6–20", "20+"] as const;
export const goals = ["Launch a new product", "Manage product releases", "Coordinate a team"] as const;
export const statuses = ["Planned", "In progress", "Completed"] as const;

export type Profile = { role: typeof roles[number]; teamSize: typeof teamSizes[number]; goal: typeof goals[number] };
type WorkspaceProfile = { variant: "guided"; profile: Profile } | { variant: "instant" };
export type Session = WorkspaceProfile & { assignment: OnboardingAssignment };
export type Status = typeof statuses[number];
export type LaunchInput = { name: string; description: string; date: string; status: Status };
export type Launch = LaunchInput & { id: string; members: string[]; sample?: boolean };
export type Task = { id: string; launchId: string; name: string; done: boolean; assignee?: string };
export type Activity = { id: string; message: string; at: string };
export type WorkspaceData = { name: string; launches: Launch[]; tasks: Task[]; activity: Activity[] };

type BrowserData = {
  workspaces: Partial<Record<OnboardingVariant, WorkspaceData>>;
  completedOnboarding?: Session;
  firstLaunchId?: string;
  pendingActivation?: LaunchActivation & { environmentKey?: string; attempts: number; retryAt: number; deliveryTimestamp?: number };
};

const sessionKey = "onboardiq:launchboard:session";
const lockKey = "onboardiq:launchboard:write";
const baseActivationRetryDelay = 60_000;
const maxActivationRetryDelay = 16 * baseActivationRetryDelay;

export const members = [
  { id: "maya", name: "Maya Patel", role: "Product Lead", initials: "MP", color: "mint" },
  { id: "jordan", name: "Jordan Lee", role: "Design Lead", initials: "JL", color: "lilac" },
  { id: "alex", name: "Alex Rivera", role: "Engineering Lead", initials: "AR", color: "sand" },
  { id: "sam", name: "Sam Okafor", role: "Go-to-Market", initials: "SO", color: "blue" },
] as const;

export async function openWorkspace(session: Session) {
  if (session.assignment.source === "preview") {
    sessionStorage.setItem(sessionKey, JSON.stringify(session));
    return;
  }
  await loadWorkspace(session);
}

function readTabSession() {
  const saved = sessionStorage.getItem(sessionKey);
  return saved ? JSON.parse(saved) as WorkspaceProfile & { assignment?: OnboardingAssignment } : null;
}

export function readCompletedOnboarding(): Session | null {
  const identity = readAnonymousIdentity();
  const completed = identity && readData(storageKey(identity, false)).completedOnboarding;
  if (completed) return completed;

  // Recover real onboarding sessions saved before completion moved to workspace storage.
  const session = readTabSession();
  if (session?.assignment && session.assignment.source !== "preview" &&
    (session.assignment.source !== "experiment" || session.assignment.identity === identity)) {
    return { ...session, assignment: session.assignment };
  }
  return null;
}

export function readSession(preview = false): Session | null {
  if (process.env.NODE_ENV === "development" && preview) {
    const session = readTabSession();
    return session && (!session.assignment || session.assignment.source === "preview")
      ? { ...session, assignment: { source: "preview" } }
      : null;
  }
  return readCompletedOnboarding();
}

function readData(key: string): BrowserData {
  const saved = localStorage.getItem(key);
  return saved ? JSON.parse(saved) as BrowserData : { workspaces: {} };
}

function storageKey(identity: string, preview: boolean) {
  // Preserve existing preview data and keep it out of the real onboarding workspace.
  return `onboardiq:launchboard:data:${identity}${preview ? "" : ":onboarding"}`;
}

function withWorkspaceWrite<T>(write: () => T): Promise<T> | T {
  return navigator.locks ? navigator.locks.request(lockKey, write) : write();
}

export function reservePendingActivation(identity: string, environmentKey: string) {
  return withWorkspaceWrite(() => {
    const key = storageKey(identity, false);
    const data = readData(key);
    const activation = data.pendingActivation;
    const now = Date.now();
    if (!activation || activation.identity !== identity ||
      (activation.environmentKey && activation.environmentKey !== environmentKey) ||
      activation.name !== activationEvent || activation.launchId !== data.firstLaunchId) return;

    const timestamp = activation.deliveryTimestamp ?? Date.parse(activation.occurredAt);
    const deliveryTimestamp = activationTimestampForDelivery(timestamp, now);
    if (deliveryTimestamp === undefined) return;
    // A backward clock correction can also leave the saved retry time too far ahead.
    const wait = activation.retryAt - now;
    if (wait > 0 && wait <= maxActivationRetryDelay) return { retryAt: activation.retryAt };

    // Reserve the attempt before sending, including across tabs and reloads.
    const retryAt = now + Math.min(maxActivationRetryDelay, baseActivationRetryDelay * 2 ** activation.attempts);
    data.pendingActivation = { ...activation, environmentKey, attempts: activation.attempts + 1, retryAt, deliveryTimestamp };
    localStorage.setItem(key, JSON.stringify(data));
    return { retryAt, activation: data.pendingActivation, deliveryTimestamp };
  });
}

export function confirmPendingActivation(activation: LaunchActivation) {
  return withWorkspaceWrite(() => {
    const key = storageKey(activation.identity, false);
    const data = readData(key);
    if (data.pendingActivation?.launchId !== activation.launchId) return;
    delete data.pendingActivation;
    localStorage.setItem(key, JSON.stringify(data));
  });
}

function relativeDay(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function sampleWorkspace(): WorkspaceData {
  return {
    name: "Studio workspace",
    launches: [
      { id: "studio", name: "Studio 2.0", description: "A faster design workspace with shared libraries and a redesigned editor.", date: relativeDay(12), status: "In progress", members: ["maya", "jordan", "alex"], sample: true },
      { id: "mobile", name: "Mobile Beta", description: "Invite our first customers to test the native mobile workspace.", date: relativeDay(25), status: "Planned", members: ["alex", "jordan"], sample: true },
      { id: "portal", name: "Partner Portal", description: "A self-serve home for partner resources, enablement, and reporting.", date: relativeDay(-5), status: "Completed", members: ["sam", "maya"], sample: true },
    ],
    tasks: [
      { id: "t1", launchId: "studio", name: "Approve release messaging", assignee: "maya", done: true },
      { id: "t2", launchId: "studio", name: "Finalize launch assets", assignee: "jordan", done: true },
      { id: "t3", launchId: "studio", name: "Publish the changelog", assignee: "alex", done: false },
      { id: "t4", launchId: "mobile", name: "Draft beta invitation", assignee: "jordan", done: false },
      { id: "t5", launchId: "mobile", name: "Prepare TestFlight build", assignee: "alex", done: false },
      { id: "t6", launchId: "portal", name: "Send partner announcement", assignee: "sam", done: true },
    ],
    activity: [
      { id: "a1", message: "Jordan Lee finalized launch assets for Studio 2.0.", at: new Date(Date.now() - 3 * 3600_000).toISOString() },
      { id: "a2", message: "Maya Patel approved the Studio 2.0 release messaging.", at: new Date(Date.now() - 28 * 3600_000).toISOString() },
      { id: "a3", message: "Sam Okafor sent the Partner Portal announcement.", at: new Date(Date.now() - 5 * 86400_000).toISOString() },
    ],
  };
}

async function updateWorkspace(
  session: Session,
  change?: (workspace: WorkspaceData, at: string) => { workspace: WorkspaceData; launchId?: string },
) {
  const identity = await getAnonymousIdentity();
  const { assignment } = session;
  const preview = assignment.source === "preview";

  function commit() {
    const key = storageKey(identity, preview);
    const data = readData(key);
    const existing = data.workspaces[session.variant];
    const rememberCompletion = !preview && !data.completedOnboarding && !change;
    if (existing && !change && !rememberCompletion) return existing;

    const current = existing ?? (session.variant === "instant"
      ? sampleWorkspace()
      : { name: "My workspace", launches: [], tasks: [], activity: [] });
    const at = new Date().toISOString();
    const { workspace, launchId } = change?.(current, at) ?? { workspace: current };
    const firstLaunchId = !preview && !data.firstLaunchId ? launchId : undefined;

    data.workspaces[session.variant] = workspace;
    if (rememberCompletion) data.completedOnboarding = session;
    if (firstLaunchId) data.firstLaunchId = firstLaunchId;
    const activation = firstLaunchId && assignment.source === "experiment" && assignment.identity === identity
      ? {
        name: activationEvent,
        experiment: experimentKey,
        experimentId: assignment.experimentId,
        identity,
        variant: session.variant,
        launchId: firstLaunchId,
        occurredAt: at,
      } satisfies LaunchActivation
      : undefined;
    if (activation) {
      data.pendingActivation = {
        ...activation,
        environmentKey: assignment.source === "experiment" ? assignment.environmentKey : undefined,
        attempts: 0,
        retryAt: 0,
      };
    }
    localStorage.setItem(key, JSON.stringify(data));
    if (activation) recordLaunchActivation(activation);
    return workspace;
  }

  return withWorkspaceWrite(commit);
}

export function loadWorkspace(session: Session) {
  return updateWorkspace(session);
}

function withActivity(workspace: WorkspaceData, message: string, at: string) {
  return [{ id: crypto.randomUUID(), message, at }, ...workspace.activity].slice(0, 50);
}

export function createLaunch(session: Session, input: LaunchInput) {
  const name = input.name.trim();
  if (!name || !input.date || !statuses.includes(input.status)) throw new Error("Enter a launch name, target date, and status.");
  return updateWorkspace(session, (workspace, at) => {
    const launch: Launch = { ...input, name, description: input.description.trim(), id: crypto.randomUUID(), members: [] };
    return {
      workspace: {
        ...workspace,
        launches: [launch, ...workspace.launches],
        activity: withActivity(workspace, `You created ${launch.name}.`, at),
      },
      launchId: launch.id,
    };
  });
}

export function createTask(session: Session, input: Pick<Task, "name" | "launchId" | "assignee">) {
  const name = input.name.trim();
  if (!name) throw new Error("Enter a task name.");
  return updateWorkspace(session, (workspace, at) => {
    const launch = workspace.launches.find((item) => item.id === input.launchId);
    if (!launch) throw new Error("Choose a launch for this task.");
    const task: Task = { ...input, name, id: crypto.randomUUID(), done: false };
    const assignee = task.assignee;
    const launches = assignee && !launch.members.includes(assignee)
      ? workspace.launches.map((item) => item.id === launch.id ? { ...launch, members: [...launch.members, assignee] } : item)
      : workspace.launches;
    return {
      workspace: {
        ...workspace,
        launches,
        tasks: [task, ...workspace.tasks],
        activity: withActivity(workspace, `You added “${name}” to ${launch.name}.`, at),
      },
    };
  });
}

export function setTaskDone(session: Session, id: string, done: boolean) {
  return updateWorkspace(session, (workspace, at) => {
    const task = workspace.tasks.find((item) => item.id === id);
    if (!task || task.done === done) return { workspace };
    return {
      workspace: {
        ...workspace,
        tasks: workspace.tasks.map((item) => item.id === id ? { ...item, done } : item),
        activity: withActivity(workspace, `You ${done ? "completed" : "reopened"} “${task.name}”.`, at),
      },
    };
  });
}

export function updateLaunch(session: Session, id: string, status: Status, team: string[]) {
  return updateWorkspace(session, (workspace, at) => {
    const launch = workspace.launches.find((item) => item.id === id);
    if (!launch) throw new Error("That launch could not be found.");
    return {
      workspace: {
        ...workspace,
        launches: workspace.launches.map((item) => item.id === id ? { ...item, status, members: team } : item),
        activity: withActivity(workspace, `You updated ${launch.name}.`, at),
      },
    };
  });
}

export function renameWorkspace(session: Session, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Enter a workspace name.");
  return updateWorkspace(session, (workspace) => ({ workspace: { ...workspace, name: trimmed } }));
}

export function launchProgress(launch: Launch, tasks: Task[]) {
  const launchTasks = tasks.filter((task) => task.launchId === launch.id);
  if (!launchTasks.length) return launch.status === "Completed" ? 100 : 0;
  return Math.round(100 * launchTasks.filter((task) => task.done).length / launchTasks.length);
}

export function formatDate(date: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(date.length === 10 ? `${date}T12:00:00` : date));
}
