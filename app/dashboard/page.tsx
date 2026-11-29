"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Workspace } from "@/components/workspace";
import { CreateLaunchForm, CreateTaskForm, Dialog, EditLaunchForm } from "@/components/launchboard/forms";
import { Icon, LaunchCards, LaunchProgress, Metrics, RecentActivity, Tasks, Team } from "@/components/launchboard/views";
import { createLaunch, createTask, loadWorkspace, readSession, renameWorkspace, setTaskDone, updateLaunch, type Launch, type Profile, type Session, type WorkspaceData } from "@/lib/launchboard";

const navigation = [
  { id: "overview", label: "Overview", description: "See what’s shipping and what needs attention." },
  { id: "launches", label: "My Launches", description: "Plan releases, set deadlines, and coordinate launch owners." },
  { id: "tasks", label: "Tasks", description: "Track the work that moves each launch forward." },
  { id: "team", label: "Team", description: "Assign people from this sample roster to launches and tasks." },
  { id: "analytics", label: "Analytics", description: "See task completion and activity in this workspace." },
  { id: "settings", label: "Settings", description: "Manage this workspace." },
] as const;

const goalCopy: Record<Profile["goal"], string> = {
  "Launch a new product": "Give your product launch a name and a date to start planning.",
  "Manage product releases": "Set a target date for your next release and track the work that needs to ship.",
  "Coordinate a team": "Create a shared launch, then assign owners and tasks from your team.",
};

const roleGreeting: Record<Profile["role"], string> = {
  Founder: "Welcome, Founder.",
  "Product Manager": "Welcome, Product Manager.",
  Developer: "Welcome, Developer.",
  Designer: "Welcome, Designer.",
  Other: "Welcome to Launchboard.",
};

type View = typeof navigation[number]["id"];
type Modal = { kind: "launch" | "task" } | { kind: "edit"; launch: Launch };
type Initial = { session: Session; workspace: WorkspaceData } | { error: string };

async function initialize(preview: boolean): Promise<Initial> {
  const session = readSession(preview);
  if (!session) return { error: "Complete onboarding to open Launchboard." };
  return { session, workspace: await loadWorkspace(session) };
}

export default function DashboardPage() {
  return process.env.NODE_ENV === "development" ? (
    <Suspense fallback={<Workspace><p role="status">Opening Launchboard…</p></Workspace>}>
      <DevelopmentDashboard />
    </Suspense>
  ) : <Dashboard />;
}

function DevelopmentDashboard() {
  const preview = useSearchParams().get("preview") === "1";
  return <Dashboard key={String(preview)} preview={preview} />;
}

function Dashboard({ preview = false }: { preview?: boolean }) {
  const [initial, setInitial] = useState<Initial>();
  useEffect(() => {
    let mounted = true;
    void initialize(preview)
      .then((loaded) => { if (mounted) setInitial(loaded); })
      .catch(() => {
        if (mounted) setInitial({ error: "Launchboard could not load your workspace. Check your browser storage and try again." });
      });
    return () => { mounted = false; };
  }, [preview]);

  if (!initial || "error" in initial) {
    return <Workspace>{initial ? (
      <div className="panel space-y-4 p-6">
        <p>{initial.error}</p>
        <Link href="/onboarding" className="button button-primary">Start onboarding</Link>
      </div>
    ) : <p role="status">Opening Launchboard…</p>}</Workspace>;
  }
  return <Launchboard session={initial.session} initial={initial.workspace} />;
}

function Launchboard({ session, initial }: { session: Session; initial: WorkspaceData }) {
  const [data, setData] = useState(initial);
  const [view, setView] = useState<View>("overview");
  const [modal, setModal] = useState<Modal>();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const profile = session.variant === "guided" ? session.profile : undefined;
  const page = navigation.find((item) => item.id === view)!;
  const isFirstLaunch = !data.launches.some((launch) => !launch.sample);

  function navigate(next: View) {
    setView(next);
    setStatus("");
    setError("");
  }

  function startLaunch() {
    setModal({ kind: "launch" });
  }

  function closeModal() {
    setModal(undefined);
  }

  function finish(next: WorkspaceData, message: string) {
    setData(next);
    setStatus(message);
    setError("");
    closeModal();
  }

  async function toggleTask(id: string, done: boolean) {
    setPending(true);
    setStatus("");
    setError("");
    setData({ ...data, tasks: data.tasks.map((task) => task.id === id ? { ...task, done } : task) });
    try {
      setData(await setTaskDone(session, id, done));
      setStatus(done ? "Task completed." : "Task reopened.");
    } catch {
      setData(data);
      setError("Launchboard could not update the task. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name"));
    setPending(true);
    try {
      finish(await renameWorkspace(session, name), "Workspace name saved.");
    } catch {
      setStatus("");
      setError("Launchboard could not save the workspace name.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="dashboard-shell">
      <a href="#workspace-main" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3">Skip to workspace</a>
      <aside className="dashboard-sidebar">
        <Link href="/" className="flex w-fit items-center gap-3 sm:mb-7">
          <span className="launch-mark" aria-hidden="true">↗</span>
          <span><strong className="block text-base tracking-tight text-white">Launchboard</strong><span className="block text-xs text-slate-300">by OnboardIQ</span></span>
        </Link>
        <div className="workspace-name hidden md:block">
          <p className="text-xs text-slate-300">Workspace</p>
          <p className="mt-1 text-sm font-semibold text-white [overflow-wrap:anywhere]">{data.name}</p>
        </div>
        <nav aria-label="Workspace navigation" className="dashboard-nav">
          {navigation.map((item) => (
            <button key={item.id} className="sidebar-link" aria-current={view === item.id ? "page" : undefined} onClick={() => navigate(item.id)}>
              <Icon name={item.id} className="size-[18px] shrink-0" />{item.label}
            </button>
          ))}
        </nav>
        {process.env.NODE_ENV === "development" && session.assignment.source === "preview" && (
          <div className="sidebar-bottom">
            <Link href={`/onboarding?preview=${session.variant}`} className="text-xs text-slate-300 underline decoration-slate-500 underline-offset-4 hover:text-white">Open developer onboarding previews</Link>
          </div>
        )}
      </aside>

      <main id="workspace-main" className="dashboard-main" tabIndex={-1}>
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
          {process.env.NODE_ENV === "development" && session.assignment.source === "preview" && <span className="preview-pill">Development preview</span>}
          <span>{session.variant === "guided" ? "Guided onboarding" : "Instant onboarding"}</span>
          <Link href="/analyst" className="ml-auto font-semibold text-teal-800 underline underline-offset-4">Experiment analyst</Link>
        </div>
        <header className="mt-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">{page.label}</h1>
            <p className="mt-1.5 text-sm text-slate-600">{page.description}</p>
          </div>
          {view === "launches" && <button className="button button-primary" onClick={startLaunch}><Icon name="plus" className="size-4" />Create launch</button>}
          {view === "tasks" && data.launches.length > 0 && <button className="button button-primary" onClick={() => setModal({ kind: "task" })}><Icon name="plus" className="size-4" />Add task</button>}
        </header>
        <div className="mt-4">
          {status && <p role="status" className="feedback success"><Icon name="check" className="size-4" />{status}</p>}
          {error && <p role="alert" className="feedback failure">{error}</p>}
        </div>

        <div className="mt-5 space-y-5">
          {view === "overview" && <>
            <section className="welcome-panel">
              <div className="max-w-lg">
                <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{profile ? roleGreeting[profile.role] : "Welcome to Launchboard."}</h2>
                <p className="mt-2 max-w-lg text-sm leading-6 text-slate-200">{profile ? goalCopy[profile.goal] : "Explore sample launches and recent activity, then create a launch of your own."}</p>
                {profile && <p className="mt-3 text-xs text-teal-100">{profile.teamSize === "Just me" ? "Solo workspace" : `Team size: ${profile.teamSize}`} · {profile.goal}</p>}
              </div>
              <button className="button button-primary shrink-0" onClick={startLaunch}><Icon name="plus" className="size-4" />{isFirstLaunch ? "Create your first launch" : "Create launch"}</button>
            </section>
            <Metrics data={data} />
            <div className="grid items-start gap-4 xl:grid-cols-[1.15fr_1fr]"><LaunchProgress data={data} /><RecentActivity entries={data.activity} /></div>
          </>}
          {view === "launches" && <LaunchCards data={data} edit={(launch) => setModal({ kind: "edit", launch })} create={startLaunch} />}
          {view === "tasks" && <>
            <Tasks data={data} pending={pending} toggle={(task, done) => void toggleTask(task.id, done)} />
            {!data.launches.length && <button className="button button-primary" onClick={startLaunch}>Create your first launch</button>}
          </>}
          {view === "team" && <Team data={data} />}
          {view === "analytics" && <>
            <Metrics data={data} />
            <div className="grid items-start gap-4 xl:grid-cols-[1fr_1fr]"><LaunchProgress data={data} /><RecentActivity entries={data.activity} full /></div>
          </>}
          {view === "settings" && <section className="panel max-w-xl p-6">
            <h2 className="text-lg font-semibold">Workspace details</h2>
            <form className="mt-4 space-y-4" onSubmit={saveSettings}>
              <label className="form-field">Workspace name<input className="field" name="name" defaultValue={data.name} required maxLength={60} /></label>
              <button className="button button-primary" disabled={pending} type="submit">Save settings</button>
            </form>
            <p className="mt-5 border-t border-slate-200 pt-4 text-sm text-slate-600">Workspace data is saved in this browser.</p>
          </section>}
        </div>
      </main>

      {modal?.kind === "launch" && <Dialog title="Create a launch" description="Set a target and give your team a starting point." close={closeModal}>
        <CreateLaunchForm cancel={closeModal} submit={async (input) => {
          const next = await createLaunch(session, input);
          setView("launches");
          finish(next, `${input.name.trim()} was created.`);
        }} />
      </Dialog>}
      {modal?.kind === "task" && <Dialog title="Add a task" description="Choose the launch this work belongs to." close={closeModal}>
        <CreateTaskForm launches={data.launches} cancel={closeModal} submit={async (input) => {
          finish(await createTask(session, input), "Task added.");
        }} />
      </Dialog>}
      {modal?.kind === "edit" && <Dialog title={`Manage ${modal.launch.name}`} description="Update the launch status and assign team members." close={closeModal}>
        <EditLaunchForm launch={modal.launch} cancel={closeModal} submit={async (launchStatus, team) => {
          finish(await updateLaunch(session, modal.launch.id, launchStatus, team), "Launch updated.");
        }} />
      </Dialog>}
    </div>
  );
}
