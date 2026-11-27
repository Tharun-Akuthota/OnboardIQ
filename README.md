# OnboardIQ

OnboardIQ demonstrates two onboarding experiences for Launchboard, a workspace for planning product launches, assigning owners, and tracking progress.

## Run locally

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and select **Start onboarding**. OnboardIQ waits for Flagsmith to initialize with the browser’s persistent anonymous UUID. With experiment `599` in its pre-start state, visitors see a guided fallback. Once the experiment runs, Flagsmith returns the visitor’s assigned variation. Guided collects role, team size, and goal. Instant opens the same Launchboard dashboard with sample launches, tasks, and activity.

In development, open [Preview guided](http://localhost:3000/onboarding?preview=guided) or [Preview instant](http://localhost:3000/onboarding?preview=instant) directly. These previews use separate browser-local workspace data, including any existing Stage A/B1 preview data. Preview activity stays in the browser.

## Flagsmith development diagnostic

Set `NEXT_PUBLIC_FLAGSMITH_ENVIRONMENT_KEY` in `.env.local` using the **client-side environment key** from the Flagsmith Development environment, then restart `npm run dev`. The key is optional for local onboarding and launch creation.

In the **Flagsmith warehouse diagnostic** panel below the page, wait for **Flagsmith is ready** and click **Send warehouse test event**. The SDK sends `onboardiq_warehouse_test` with the same anonymous identity used by Launchboard. After Flagsmith accepts the request, check **Environment Settings → Warehouse** for confirmation that the event was processed.

## Activation

The hypothesis is that visitors who enter the workspace immediately will create their first launch more often than visitors who complete guided onboarding.

- The experiment flag is `onboarding_experience`.
- Variants are `guided` and `instant`.
- The primary activation event is `first_launch_created`.

The onboarding route reads the flag with `useFlags`. After an enrolled visitor’s valid flow renders, `getExperimentFlag` records the exposure through the SDK. Launchboard saves the first real, user-created launch and its deduplication marker in one browser storage write. An enrolled first launch also saves a pending `first_launch_created` conversion under the original UUID. A first launch made through the guided fallback still sets the marker. Preview launches stay in separate storage.

OnboardIQ retries SDK initialization after reconnecting. It reuses the same browser UUID, allows one initialization at a time, and makes up to four attempts per online period, with 1-, 2-, and 4-second retry delays. Pending delivery resumes after initialization succeeds.

Each page starts at most three SDK flush attempts, with a persisted delay that starts at one minute and increases to sixteen minutes. The SDK can retry transient HTTP failures within each flush. Retries use the same launch ID and UUID. Valid timestamps stay unchanged. A timestamp more than 24 hours in the future uses the current delivery time, which is saved alongside the original launch time for retries. Events at or beyond ten days old stay unsent.

OnboardIQ clears a pending conversion only after an HTTP 2xx response to its SDK ingestion batch. That confirms ingestion acceptance. Warehouse processing is asynchronous. The SDK has no documented idempotency key, so an interrupted acknowledgment can lead to delivery of the same event again. The occurrence metric counts that identity once.

## Verify

```sh
npm run lint
npm run build
npx tsc --noEmit
```
