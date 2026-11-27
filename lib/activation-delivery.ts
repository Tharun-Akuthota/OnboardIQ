import { createFlagsmithInstance } from "@flagsmith/flagsmith";
import { activationEvent, activationTimestampForDelivery, type LaunchActivation } from "@/lib/analytics";
import { confirmPendingActivation, reservePendingActivation } from "@/lib/launchboard";

const attemptsPerPage = 3;

type EventBatch = {
  events?: { event: string; identifier: string; timestamp: number; metadata?: { launch_id?: string } }[];
};

export function createActivationDelivery(environmentKey: string, request: typeof fetch) {
  let transmission: { activation: LaunchActivation; accepted: boolean; timestamp: number } | undefined;

  async function fetchWithReceipt(input: RequestInfo | URL, options?: RequestInit) {
    const current = transmission;
    if (!current || options?.method !== "POST" || typeof options.body !== "string" ||
      typeof input !== "string" || !input.endsWith("/v1/events")) {
      return request(input, options);
    }

    // Match the SDK's event envelope so unrelated batches cannot acknowledge a conversion.
    const batch = JSON.parse(options.body) as EventBatch;
    const event = Array.isArray(batch.events) && batch.events.find((item) => item.event === current.activation.name &&
      item.identifier === current.activation.identity && item.metadata?.launch_id === current.activation.launchId);
    if (!event) return request(input, options);

    // The SDK timestamps enqueuing. Recheck the saved timestamp before every HTTP attempt.
    const timestamp = activationTimestampForDelivery(current.timestamp, Date.now());
    if (timestamp === undefined) return new Response(null, { status: 400 });
    current.timestamp = timestamp;
    event.timestamp = timestamp;
    const response = await request(input, { ...options, body: JSON.stringify(batch), keepalive: true });
    if (response.ok) current.accepted = true;
    return response;
  }

  async function deliver(activation: LaunchActivation, timestamp: number) {
    const current = { activation, accepted: false, timestamp };
    transmission = current;
    try {
      // Own the conversion retry schedule without changing the main SDK's exposure buffer.
      const client = createFlagsmithInstance();
      await client.init({
        environmentID: environmentKey,
        identity: activation.identity,
        preventFetch: true,
        defaultFlags: {},
        enableEvents: true,
        eventProcessorConfig: { flushInterval: 0 },
        fetch: fetchWithReceipt,
      });
      client.trackEvent(activation.name, {
        identifier: activation.identity,
        metadata: { launch_id: activation.launchId, experiment_id: activation.experimentId },
      });
      await client.flushEvents();
      return current.accepted;
    } finally {
      transmission = undefined;
    }
  }

  function start(identity: string) {
    let active = true;
    let running = false;
    let attempts = 0;
    let timer: number | undefined;
    let accepted: LaunchActivation | undefined;

    function schedule(retryAt: number) {
      window.clearTimeout(timer);
      if (active && attempts < attemptsPerPage) {
        timer = window.setTimeout(run, Math.max(0, retryAt - Date.now()));
      }
    }

    async function run() {
      if (!active || running || navigator.onLine === false) return;
      running = true;
      try {
        if (accepted) {
          await confirmPendingActivation(accepted);
          accepted = undefined;
          return;
        }
        if (attempts >= attemptsPerPage) return;

        const pending = await reservePendingActivation(identity, environmentKey);
        if (!pending || !active) return;
        if (!pending.activation) {
          schedule(pending.retryAt);
          return;
        }

        attempts += 1;
        if (await deliver(pending.activation, pending.deliveryTimestamp)) {
          accepted = pending.activation;
          await confirmPendingActivation(accepted);
          accepted = undefined;
        } else {
          schedule(pending.retryAt);
        }
      } catch {
        // The durable record remains available when storage or the SDK recovers.
      } finally {
        running = false;
      }
    }

    window.addEventListener(activationEvent, run);
    window.addEventListener("online", run);
    void run();
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener(activationEvent, run);
      window.removeEventListener("online", run);
    };
  }

  return { fetch: fetchWithReceipt, start };
}
