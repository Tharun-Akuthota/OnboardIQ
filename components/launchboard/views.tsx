import type { ReactNode } from "react";
import { formatDate, launchProgress, members, type Activity, type Launch, type Task, type WorkspaceData } from "@/lib/launchboard";

const paths = {
  overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  launches: "M3 7h18v13H3z M8 7V4h8v3 M3 12h18 M10 12v2h4v-2",
  tasks: "M9 4h11v16H4V4h5 M9 2h6v4H9z M8 13l3 3 5-6",
  team: "M15 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M17 14a4 4 0 0 1 5 4v2 M8.5 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M17 4a3 3 0 0 1 0 6",
  analytics: "M3 3v18h18 M8 16v-4 M13 16V7 M18 16V4",
  settings: "M3 6h18 M3 12h18 M3 18h18 M8 4v4 M16 10v4 M11 16v4",
  check: "M4 12l5 5L20 6",
  plus: "M12 5v14 M5 12h14",
  arrow: "M5 12h14 M13 6l6 6-6 6",
  calendar: "M3 5h18v16H3z M3 10h18 M7 3v4 M17 3v4",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className}><path d={paths[name]} /></svg>;
}

export function Empty({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-5 py-8 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-slate-600">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function Avatar({ member, label = false }: { member: typeof members[number]; label?: boolean }) {
  return <span className={`avatar avatar-${member.color} rounded-full`} title={label ? undefined : member.name} aria-hidden={label || undefined}>{member.initials}</span>;
}

function StatusBadge({ status }: { status: Launch["status"] }) {
  return <span className={`status-badge status-${status.toLowerCase().replace(" ", "-")}`}>{status}</span>;
}

export function LaunchCards({ data, edit, create }: { data: WorkspaceData; edit: (launch: Launch) => void; create: () => void }) {
  if (!data.launches.length) return <div className="panel p-5">
    <Empty title="No launches yet" description="Create a launch to set a target date, add tasks, and assign your team."
      action={<button className="button button-primary" onClick={create}>Create your first launch</button>} />
  </div>;

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {data.launches.map((launch) => {
        const progress = launchProgress(launch, data.tasks);
        const assigned = members.filter((member) => launch.members.includes(member.id));
        return (
          <article className="panel flex min-w-0 flex-col p-5" key={launch.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="launch-mark" aria-hidden="true">↗</span>
              <StatusBadge status={launch.status} />
            </div>
            <h2 className="mt-4 text-lg font-semibold [overflow-wrap:anywhere]">{launch.name}</h2>
            <p className="mt-1 min-h-12 flex-1 text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">{launch.description || "No description added."}</p>
            <div className="mt-5">
              <div className="mb-2 flex justify-between text-xs font-semibold text-slate-600"><span>Task progress</span><span>{progress}%</span></div>
              <progress className="meter" max={100} value={progress} aria-label={`${launch.name} progress`} />
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
              <span className="flex items-center gap-1.5 text-xs text-slate-600"><Icon name="calendar" className="size-4" />{formatDate(launch.date)}</span>
              {assigned.length ? <div className="flex -space-x-1.5">{assigned.map((member) => <Avatar key={member.id} member={member} />)}</div>
                : <span className="text-xs text-slate-600">No assignees</span>}
            </div>
            <button className="button button-secondary mt-4 w-full" onClick={() => edit(launch)} aria-label={`Manage ${launch.name}`}>Manage launch</button>
          </article>
        );
      })}
    </div>
  );
}

export function LaunchProgress({ data }: { data: WorkspaceData }) {
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="text-lg font-semibold tracking-tight">Launch progress</h2>
      <p className="mt-1 text-sm text-slate-600">Task completion across launches</p>
      <div className="mt-5">
        {data.launches.length === 0 ? <Empty title="No progress to show" description="Progress will appear here as you add and complete launch tasks." /> : (
          <ul className="space-y-4">
            {data.launches.map((launch) => {
              const progress = launchProgress(launch, data.tasks);
              return <li key={launch.id}>
                <div className="mb-2 flex justify-between gap-3 text-sm"><span className="font-medium [overflow-wrap:anywhere]">{launch.name}</span><span className="text-slate-600">{progress}%</span></div>
                <progress className="meter" max={100} value={progress} aria-label={`${launch.name} progress`} />
              </li>;
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

export function RecentActivity({ entries, full = false }: { entries: Activity[]; full?: boolean }) {
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="text-lg font-semibold tracking-tight">Recent activity</h2>
      <div className="mt-4">
        {entries.length ? <ul className="divide-y divide-slate-200">
          {entries.slice(0, full ? 15 : 4).map((entry) => (
            <li key={entry.id} className="flex items-start gap-3 py-3">
              <span aria-hidden="true" className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-teal-50 text-teal-800"><Icon name="check" className="size-4" /></span>
              <div className="min-w-0"><p className="text-sm font-medium [overflow-wrap:anywhere]">{entry.message}</p><time dateTime={entry.at} className="mt-1 block text-xs text-slate-600">{formatDate(entry.at)}</time></div>
            </li>
          ))}
        </ul> : <Empty title="No activity yet" description="New launches, assignments, and task updates will appear here." />}
      </div>
    </section>
  );
}

export function Tasks({ data, toggle, pending }: { data: WorkspaceData; toggle: (task: Task, done: boolean) => void; pending: boolean }) {
  if (!data.tasks.length) return <div className="panel p-5"><Empty title="No tasks yet" description={data.launches.length ? "Add a task and link it to a launch to track progress." : "Create a launch first, then add the work your team needs to do."} /></div>;
  return (
    <ul className="panel divide-y divide-slate-200 px-5">
      {data.tasks.map((task) => {
        const launch = data.launches.find((item) => item.id === task.launchId);
        const assignee = members.find((member) => member.id === task.assignee);
        return (
          <li key={task.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 py-4">
            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-1 size-4 shrink-0 accent-teal-700" checked={task.done} disabled={pending} onChange={(event) => toggle(task, event.target.checked)} />
              <span className="min-w-0"><span className={`block font-medium [overflow-wrap:anywhere] ${task.done ? "text-slate-600 line-through" : ""}`}>{task.name}</span><span className="mt-1 block text-xs text-slate-600">{launch?.name}</span></span>
            </label>
            <span className="text-xs text-slate-600">{assignee?.name ?? "Unassigned"}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function Team({ data }: { data: WorkspaceData }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {members.map((member) => {
        const assigned = data.launches.filter((launch) => launch.members.includes(member.id)).length;
        return (
          <li key={member.id} className="panel p-5">
            <div className="flex items-center gap-3"><Avatar member={member} label /><div><p className="font-semibold">{member.name}</p><p className="text-sm text-slate-600">{member.role}</p></div></div>
            <p className="mt-4 border-t border-slate-200 pt-3 text-sm text-slate-600">{assigned} {assigned === 1 ? "launch" : "launches"} assigned</p>
          </li>
        );
      })}
    </ul>
  );
}

export function Metrics({ data }: { data: WorkspaceData }) {
  const metrics = [
    { label: "Active launches", value: data.launches.filter((launch) => launch.status !== "Completed").length, icon: "launches", color: "mint" },
    { label: "Completed launches", value: data.launches.filter((launch) => launch.status === "Completed").length, icon: "check", color: "lilac" },
    { label: "Pending tasks", value: data.tasks.filter((task) => !task.done).length, icon: "tasks", color: "sand" },
    { label: "Team members", value: members.length, icon: "team", color: "blue" },
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metrics.map((metric) => (
        <div key={metric.label} className="panel p-4 sm:p-5">
          <div className={`avatar avatar-${metric.color} mb-3 rounded-lg`}><Icon name={metric.icon} /></div>
          <dt className="text-xs font-medium text-slate-600 sm:text-sm">{metric.label}</dt>
          <dd className="mt-1 text-3xl font-semibold tracking-tight">{metric.value}</dd>
        </div>
      ))}
    </dl>
  );
}
