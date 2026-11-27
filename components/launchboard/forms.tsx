"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { members, statuses, type Launch, type LaunchInput, type Status, type Task } from "@/lib/launchboard";

export function Dialog({ title, description, close, children }: {
  title: string;
  description: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog ref={ref} aria-labelledby="dialog-title" aria-describedby="dialog-description"
      className="workspace-dialog" onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section className="p-6 sm:p-8">
        <header className="mb-6 flex items-start justify-between gap-3">
          <div>
            <h2 id="dialog-title" className="text-2xl font-semibold tracking-tight">{title}</h2>
            <p id="dialog-description" className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
          </div>
          <button onClick={close} type="button" className="close-dialog" aria-label="Close dialog">×</button>
        </header>
        {children}
      </section>
    </dialog>
  );
}

function SubmitForm({ children, submitLabel, submit, cancel }: {
  children: ReactNode;
  submitLabel: string;
  submit: (data: FormData) => Promise<void>;
  cancel: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await submit(data);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Launchboard could not save your changes.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <fieldset disabled={pending} className="grid min-w-0 gap-4">{children}</fieldset>
      {error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-5">
        <button type="button" className="button button-secondary" onClick={cancel} disabled={pending}>Cancel</button>
        <button type="submit" className="button button-primary" disabled={pending}>{pending ? "Saving…" : submitLabel}</button>
      </div>
    </form>
  );
}

function StatusField({ initial = "Planned" }: { initial?: Status }) {
  return (
    <div>
      <label className="form-field" htmlFor="launch-status">Status</label>
      <select id="launch-status" name="status" defaultValue={initial} className="field">
        {statuses.map((status) => <option key={status}>{status}</option>)}
      </select>
    </div>
  );
}

export function CreateLaunchForm({ cancel, submit }: { cancel: () => void; submit: (input: LaunchInput) => Promise<void> }) {
  return (
    <SubmitForm cancel={cancel} submitLabel="Create launch" submit={(data) => submit({
      name: String(data.get("name")), description: String(data.get("description")), date: String(data.get("date")), status: data.get("status") as Status,
    })}>
      <label className="form-field">Launch name<input autoFocus required maxLength={100} name="name" className="field" placeholder="e.g. Summer release" /></label>
      <label className="form-field">Description <span className="font-normal text-slate-500">(optional)</span>
        <textarea name="description" maxLength={500} rows={3} className="field" placeholder="What are you shipping?" />
      </label>
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="form-field">Target launch date<input required type="date" name="date" className="field" /></label>
        <StatusField />
      </div>
    </SubmitForm>
  );
}

export function CreateTaskForm({ launches, cancel, submit }: {
  launches: Launch[];
  cancel: () => void;
  submit: (input: Pick<Task, "name" | "launchId" | "assignee">) => Promise<void>;
}) {
  return (
    <SubmitForm cancel={cancel} submitLabel="Add task" submit={(data) => submit({
      name: String(data.get("name")), launchId: String(data.get("launch")), assignee: String(data.get("assignee")) || undefined,
    })}>
      <label className="form-field">Task name<input autoFocus required maxLength={120} name="name" className="field" placeholder="e.g. Review launch messaging" /></label>
      <div>
        <label className="form-field" htmlFor="task-launch">Launch</label>
        <select id="task-launch" className="field" name="launch" required>
          {launches.map((launch) => <option key={launch.id} value={launch.id}>{launch.name}</option>)}
        </select>
      </div>
      <div>
        <label className="form-field" htmlFor="task-assignee">Assignee</label>
        <select id="task-assignee" className="field" name="assignee">
          <option value="">Unassigned</option>
          {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </div>
    </SubmitForm>
  );
}

export function EditLaunchForm({ launch, cancel, submit }: { launch: Launch; cancel: () => void; submit: (status: Status, team: string[]) => Promise<void> }) {
  return (
    <SubmitForm cancel={cancel} submitLabel="Save launch" submit={(data) => submit(data.get("status") as Status, data.getAll("member").map(String))}>
      <StatusField initial={launch.status} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Team members</legend>
        {members.map((member) => (
          <label className="choice py-2" key={member.id}>
            <input type="checkbox" name="member" value={member.id} defaultChecked={launch.members.includes(member.id)} />
            <span>{member.name} <small className="ml-1 text-slate-600">{member.role}</small></span>
          </label>
        ))}
      </fieldset>
    </SubmitForm>
  );
}
