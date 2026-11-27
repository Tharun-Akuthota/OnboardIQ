export const experimentKey = "onboarding_experience";
export const activationEvent = "first_launch_created";

const day = 24 * 60 * 60 * 1000;

export function activationTimestampForDelivery(timestamp: number, now: number) {
  if (!Number.isFinite(timestamp) || now - timestamp >= 10 * day) return;
  return timestamp - now > day ? now : timestamp;
}

export type OnboardingVariant = "guided" | "instant";

export type OnboardingAssignment =
  | { source: "experiment"; identity: string; experimentId: number; environmentKey?: string }
  | { source: "fallback" }
  | { source: "preview" };

export type LaunchActivation = {
  name: typeof activationEvent;
  experiment: typeof experimentKey;
  experimentId: number;
  identity: string;
  variant: OnboardingVariant;
  launchId: string;
  occurredAt: string;
};

export function recordLaunchActivation(activation: LaunchActivation) {
  window.dispatchEvent(new CustomEvent(activationEvent, { detail: activation }));
}
