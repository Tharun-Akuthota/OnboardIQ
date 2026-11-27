"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { readCompletedOnboarding } from "@/lib/launchboard";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function getCompletion() {
  try {
    return Boolean(readCompletedOnboarding());
  } catch {
    return false;
  }
}

export function useOnboardingCompletion() {
  return useSyncExternalStore(subscribe, getCompletion, () => null);
}

export function OnboardingLink({ primary = false }: { primary?: boolean }) {
  const completed = useOnboardingCompletion();
  return (
    <Link
      className={primary ? "button button-primary mt-8" : "text-sm font-semibold text-teal-100 hover:text-white"}
      href={completed ? "/dashboard" : "/onboarding"}
    >
      {completed ? "Open dashboard" : primary ? "Start onboarding" : "Onboarding"}{" "}
      <span aria-hidden="true">{primary ? "→" : "↗"}</span>
    </Link>
  );
}
