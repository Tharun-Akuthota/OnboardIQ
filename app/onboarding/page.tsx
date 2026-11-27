"use client";

import { FlagSource } from "@flagsmith/flagsmith";
import { useFlags, useFlagsmith, useFlagsmithLoading } from "@flagsmith/flagsmith/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useFlagsmithConnection } from "@/components/app-flagsmith-provider";
import { useOnboardingCompletion } from "@/components/onboarding-link";
import { Workspace } from "@/components/workspace";
import { goals, openWorkspace, roles, teamSizes, type Profile, type Session } from "@/lib/launchboard";
import { experimentKey, type OnboardingAssignment, type OnboardingVariant } from "@/lib/analytics";

const steps = ["Welcome", "Your role", "Team size", "Primary goal", "Review"] as const;
const questions = [
  { field: "role", title: "What’s your role?", options: roles },
  { field: "teamSize", title: "How big is your team?", options: teamSizes },
  { field: "goal", title: "What do you want to accomplish?", options: goals },
] as const;

export default function OnboardingPage() {
  return (
    <Workspace>
      <div className="mx-auto max-w-3xl space-y-5">
        {process.env.NODE_ENV === "development" ? (
          <Suspense fallback={<LoadingOnboarding />}>
            <DevelopmentOnboarding />
          </Suspense>
        ) : <ExperimentOnboarding />}
      </div>
    </Workspace>
  );
}

function LoadingOnboarding() {
  return <p className="panel p-6" role="status">Loading onboarding…</p>;
}

function isOnboardingVariant(value: unknown): value is OnboardingVariant {
  return value === "guided" || value === "instant";
}

function DevelopmentOnboarding() {
  const preview = useSearchParams().get("preview");
  if (!isOnboardingVariant(preview)) return <ExperimentOnboarding />;

  return (
    <>
      <PreviewLinks current={preview} />
      <OnboardingFlow key={preview} variant={preview} assignment={{ source: "preview" }} />
    </>
  );
}

function PreviewLinks({ current }: { current?: OnboardingVariant }) {
  return (
    <nav aria-label="Developer onboarding previews" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <p className="font-semibold">Development preview</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Link className="button button-secondary" href="/onboarding?preview=guided" aria-current={current === "guided" ? "page" : undefined}>Preview guided</Link>
        <Link className="button button-secondary" href="/onboarding?preview=instant" aria-current={current === "instant" ? "page" : undefined}>Preview instant</Link>
      </div>
    </nav>
  );
}

function ExperimentOnboarding() {
  const completed = useOnboardingCompletion();
  const router = useRouter();
  const connection = useFlagsmithConnection();
  useEffect(() => {
    if (completed) router.replace("/dashboard");
  }, [completed, router]);

  if (completed !== false || connection === "loading") return <LoadingOnboarding />;
  if (connection === "ready") return <EvaluatedOnboarding />;
  return <FallbackOnboarding>We couldn’t connect to onboarding assignment. You can continue with guided setup.</FallbackOnboarding>;
}

function EvaluatedOnboarding() {
  const client = useFlagsmith();
  const loading = useFlagsmithLoading();
  const flag = useFlags([experimentKey])[experimentKey];
  const context = client.getContext();
  const identity = context.identity?.identifier;

  if (loading?.isLoading || loading?.isFetching) return <LoadingOnboarding />;
  if (loading?.source === FlagSource.SERVER && client.eventsEnabled && identity && flag?.enabled && flag.experiment?.inExperiment) {
    if (isOnboardingVariant(flag.value) && flag.variant === flag.value) {
      return (
        <AssignedOnboarding
          key={`${identity}:${flag.experiment.id}:${flag.variant}`}
          variant={flag.value}
          identity={identity}
          experimentId={flag.experiment.id}
          environmentKey={context.environment?.apiKey}
        />
      );
    }
    return <FallbackOnboarding>We couldn’t use the onboarding assignment. You can continue with guided setup.</FallbackOnboarding>;
  }
  return <FallbackOnboarding>No experiment assignment is available. You can continue with guided setup.</FallbackOnboarding>;
}

function AssignedOnboarding({ variant, identity, experimentId, environmentKey }: {
  variant: OnboardingVariant;
  identity: string;
  experimentId: number;
  environmentKey?: string;
}) {
  const client = useFlagsmith();
  const exposed = useRef(false);

  useEffect(() => {
    if (exposed.current) return;
    exposed.current = true;
    // Record the exposure only after the validated variant has rendered.
    client.getExperimentFlag(experimentKey);
    void client.flushEvents();
  }, [client]);

  return <OnboardingFlow variant={variant} assignment={{ source: "experiment", identity, experimentId, environmentKey }} />;
}

function FallbackOnboarding({ children }: { children: ReactNode }) {
  return (
    <>
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="status">{children}</p>
      {process.env.NODE_ENV === "development" && <PreviewLinks />}
      <OnboardingFlow variant="guided" assignment={{ source: "fallback" }} />
    </>
  );
}

function OnboardingFlow({ variant, assignment }: { variant: OnboardingVariant; assignment: OnboardingAssignment }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<Partial<Profile>>({});
  const [error, setError] = useState("");
  const [opening, setOpening] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const question = questions[step - 1];
  const instant = variant === "instant";

  useEffect(() => {
    if (moveFocus.current) {
      heading.current?.focus();
      moveFocus.current = false;
    }
  }, [step]);

  async function enter(session: Session) {
    if (opening) return;
    setOpening(true);
    setError("");
    try {
      await openWorkspace(session);
      router.replace(session.assignment.source === "preview" ? "/dashboard?preview=1" : "/dashboard");
    } catch {
      setOpening(false);
      setError("Launchboard could not open this workspace. Check your browser storage and try again.");
    }
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (instant) return enter({ variant: "instant", assignment });
    if (question && !profile[question.field]) return;
    if (step < steps.length - 1) {
      moveFocus.current = true;
      setStep(step + 1);
    } else if (profile.role && profile.teamSize && profile.goal) {
      enter({ variant: "guided", assignment, profile: { role: profile.role, teamSize: profile.teamSize, goal: profile.goal } });
    }
  }

  return (
    <section className="panel overflow-hidden">
      <div className="h-1 bg-teal-600" />
      <div className="p-6 sm:p-10">
        {instant ? <span className="launch-mark mb-5" aria-hidden="true">↗</span> : (
          <>
            <p className="eyebrow text-teal-800">Step {step + 1} of {steps.length} · {steps[step]}</p>
            <progress className="meter mt-3 mb-7" aria-label="Onboarding progress" max={steps.length} value={step + 1} />
          </>
        )}
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {instant || step === 0 ? "Welcome to Launchboard" : question?.title ?? "Your workspace is ready"}
        </h1>
        <form onSubmit={next} className="mt-4">
          {instant && <p className="max-w-prose leading-7 text-slate-600">Jump into a workspace with sample launches, assigned tasks, and recent activity. You can start your own launch as soon as you arrive.</p>}
          {!instant && step === 0 && <p className="max-w-prose leading-7 text-slate-600">Plan product launches, coordinate your team, and see what’s ready to ship. Answer three questions to make the workspace yours.</p>}
          {!instant && question && (
            <fieldset key={question.field} className="grid gap-2 sm:grid-cols-2">
              <legend className="sr-only">{question.title}</legend>
              {question.options.map((option) => (
                <label key={option} className="choice">
                  <input type="radio" required name={question.field} value={option} checked={profile[question.field] === option}
                    onChange={() => setProfile({ ...profile, [question.field]: option })} />
                  {option}
                </label>
              ))}
            </fieldset>
          )}
          {!instant && step === 4 && (
            <dl className="grid gap-3 rounded-xl bg-teal-50 p-4 text-sm sm:grid-cols-3">
              <div><dt className="text-slate-600">Role</dt><dd className="mt-1 font-semibold">{profile.role}</dd></div>
              <div><dt className="text-slate-600">Team size</dt><dd className="mt-1 font-semibold">{profile.teamSize}</dd></div>
              <div><dt className="text-slate-600">Primary goal</dt><dd className="mt-1 font-semibold">{profile.goal}</dd></div>
            </dl>
          )}
          <div className="mt-7 flex flex-wrap gap-3">
          {!instant && step > 0 && <button type="button" className="button button-secondary" disabled={opening} onClick={() => { moveFocus.current = true; setStep(step - 1); }}>Back</button>}
          <button type="submit" className="button button-primary" disabled={opening || (!instant && Boolean(question && !profile[question.field]))}>
            {opening ? "Opening workspace…" : instant || step === 4 ? "Enter workspace" : step === 0 ? "Get started" : "Continue"} <span aria-hidden="true">→</span>
            </button>
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}
        </form>
      </div>
    </section>
  );
}
