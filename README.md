# OnboardIQ

**Does getting to work faster help users create their first launch?**

## Project overview

OnboardIQ runs a live onboarding experiment in **Launchboard**, a workspace for planning product launches, assigning tasks, and tracking progress. It measures whether the steps a visitor takes before reaching the workspace affect the first meaningful action they take inside it.

## Live demo

[Open Launchboard on Vercel](https://onboard-iq-ruddy.vercel.app/)

Select **Start onboarding** to enter the assigned experience. Returning visitors can select **Open dashboard** to resume their workspace in the same browser.

## Problem statement

Every step before a user reaches the workspace is another point where they can leave. Guided setup can make the workspace feel more relevant, while immediate access lets visitors act sooner. OnboardIQ tests which experience leads to more first launches.

## Experiment hypothesis

> Users who enter the Launchboard workspace immediately will create their first product launch at a higher rate than users who complete guided onboarding.

- **Guided** asks for the visitor’s role, team size, and primary goal, then opens an empty workspace with a personalized welcome.
- **Instant** gives visitors a short welcome and opens a workspace populated with sample launches, tasks, and activity.

Both experiences lead to the same Launchboard dashboard and offer the same launch creation workflow.

## Experiment design

| Item | Configuration |
| --- | --- |
| Experiment | Onboarding Experience Optimization (#599) |
| Feature flag | `onboarding_experience` |
| Variant A | Guided (`guided`) |
| Variant B | Instant (`instant`) |
| Allocation | 50% Guided, 50% Instant, 0% default `control` |
| Rollout | 100% in the configured experiment environment |
| Primary metric | `first_launch_created` |
| Aggregation | Occurrence per identity |
| Expected direction | Increase |

## User journey

```mermaid
flowchart LR
    Landing["Landing page"] --> Assignment["Flagsmith assignment"]
    Assignment -->|Guided| Guided["Role, team size, and goal"]
    Assignment -->|Instant| Instant["Short welcome and sample workspace"]
    Guided --> Dashboard["Launchboard dashboard"]
    Instant --> Dashboard
    Dashboard --> Save["First product launch saved"]
    Save --> Conversion["first_launch_created"]
    Landing -->|Returning visitor| Dashboard
```

The conversion path applies to visitors enrolled in the experiment. When no valid assignment is available, the app offers a guided fallback outside the experiment.

## How Flagsmith is used

1. The app initializes the Flagsmith React SDK with an anonymous UUID kept in browser storage and reused across visits.
2. The onboarding route reads `onboarding_experience` with `useFlags` and checks that the server response identifies the visitor as enrolled with a supported variant.
3. After the assigned experience renders, `getExperimentFlag` records exposure. Returning visitors with saved onboarding can go straight to the dashboard.
4. The first eligible launch produces a conversion under the same UUID, so Flagsmith can associate it with the exposure.

## Metric and event tracking

`first_launch_created` represents the first product launch a visitor creates and successfully saves. Launch creation is the primary metric because it measures use of Launchboard’s core workflow.

The app saves the launch, a first-launch marker, and any eligible pending event in a single browser storage write. Sample launches, failed saves, and later launches produce no conversion. Development previews use separate storage and produce no experiment telemetry. A first launch made through the guided fallback still sets the marker for that browser identity.

Pending events survive reloads and retry with backoff when the SDK is ready and the browser is online. An HTTP success response clears the pending event while keeping the first-launch marker. Warehouse processing is asynchronous. A lost acknowledgment can cause a repeat submission, and the occurrence metric counts each identity once. [Flagsmith metric documentation](https://docs.flagsmith.com/experimentation/create-metrics)

## Technology stack

| Layer | Technology |
| --- | --- |
| Application | Next.js 16 App Router, React 19, TypeScript 5 |
| Styling | Tailwind CSS 4 and custom CSS |
| Experimentation | Flagsmith React SDK 12.6.0 and Flagsmith Experimentation |
| Persistence | Browser `localStorage` for identity, onboarding completion, workspace data, and pending conversions. `sessionStorage` for development preview sessions. |
| Deployment | Vercel |

## Application features

- Guided and Instant onboarding selected by a feature flag.
- Launch dashboard with a launch list, task progress, recent activity, and workspace analytics.
- Launch creation with target dates, plus launch status updates, team assignments, and task completion.
- Browser-persisted workspaces and direct dashboard access for returning visitors.
- Exposure and conversion tracking for the live experiment.

## Architecture

| Area | Responsibility |
| --- | --- |
| [Application routes](app) | `/` is the entry point, `/onboarding` renders the assigned flow, and `/dashboard` loads the saved workspace. |
| [Flagsmith provider](components/app-flagsmith-provider.tsx) | Initializes the SDK with the browser’s [anonymous identity](lib/anonymous-identity.ts) and starts pending delivery after initialization. |
| [Workspace persistence](lib/launchboard.ts) | Stores workspace and onboarding state and records the first-launch marker. |
| [Conversion delivery](lib/activation-delivery.ts) | Submits pending conversions to Flagsmith using the original experiment identity, with bounded retries. |

## Running locally

Clone this repository or download it from GitHub, then open a terminal in its root. Use **Node.js 22 or later** and npm.

```bash
npm ci
cp .env.example .env.local
```

On PowerShell, replace the copy command with `Copy-Item .env.example .env.local`. Configure a key from your own Flagsmith development environment to exercise assignment locally. Then start the app and open [localhost:3000](http://localhost:3000).

```bash
npm run dev
```

To inspect the experiences independently of assignment in development, use `/onboarding?preview=guided` or `/onboarding?preview=instant`.

```bash
npm run lint
npx tsc --noEmit
npm run build
```

Use `npm run start` to serve the production build locally.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_FLAGSMITH_ENVIRONMENT_KEY` | Required for live assignment and experiment tracking. Optional for local fallback and previews. | Client-side Flagsmith environment key. Set it in `.env.local` using the placeholder in [`.env.example`](.env.example). |

## Experiment results

Experiment #599 is **running**. Flagsmith is collecting exposure and conversion data. Results are preliminary, and no winner has been declared. View the current results under **Onboarding Experience Optimization** in the Flagsmith experiment dashboard.

## AI Experiment Analyst

Open **Experiment analyst** from Launchboard or visit `/analyst`. Enter the separate Analyst access token to load experiment #599, then ask questions or use a suggested prompt. The page automatically requests an initial summary. You can still view Flagsmith data when Gemini is unavailable.

The server reads experiment details and the latest computed results through the [Flagsmith Management API](https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent). It uses GET requests only. The page shows raw exposure and occurrence counts, derived conversion rates, any available 95% credible intervals and win probabilities, and recent history buckets. The snapshot timestamp shows how current the results are. Empty or unavailable fields are labeled, and the Analyst does not trigger a results refresh.

The server calls the Gemini Developer API through the official `@google/genai` SDK. The default model is `gemini-3.1-flash-lite`, which Google lists with free-tier text access. The model can use two read-only tools, `get_experiment_snapshot` and `get_experiment_history`. A separate structured-output request produces the interpretation and recommendation from the retrieved evidence. Numerical values come from the snapshot and the displayed rate calculation. [Gemini model](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) · [Pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-lite)

### Analyst configuration

Add the following settings from [`.env.example`](.env.example) to `.env.local` for local use or to the deployment’s environment. Restart the server after changing them.

| Setting | Purpose |
| --- | --- |
| `FLAGSMITH_ANALYST_ENVIRONMENT_KEY` | Environment containing experiment #599. |
| `FLAGSMITH_MANAGEMENT_API_KEY` | Flagsmith management token with the narrowest available read permissions for the experiment and its results. |
| `GEMINI_API_KEY` | Server credential from Google AI Studio. |
| `GEMINI_ANALYST_MODEL` | Optional Gemini Developer API model ID with function calling and structured output. Defaults to `gemini-3.1-flash-lite`. |
| `ANALYST_ACCESS_TOKEN` | Separate random access secret of at least 32 characters. Enter this value in the Analyst UI. |

None of these settings use a `NEXT_PUBLIC_` prefix. The Analyst access token is held in page memory and sent over HTTPS on deployed requests. Flagsmith management and Gemini credentials stay on the server. Free-tier availability and quota depend on the Google AI Studio project and region. Check Google's data-use terms before analyzing confidential experiments on the free tier. [Gemini API terms](https://ai.google.dev/gemini-api/terms)

For a live local check, create a key in [Google AI Studio](https://aistudio.google.com/api-keys), set the Analyst environment variables in `.env.local`, and run `npm run dev`. Open [localhost:3000/analyst](http://localhost:3000/analyst), unlock it with your Analyst token, and try an initial summary, a question about history, and a sandbox rollout rehearsal. `npm test` intercepts SDK requests and needs no real key.

### Track 2 implementation

Ask **Propose a sandbox rollout rehearsal** to request a human review. When the source rollout is 100%, the agent can propose changing an isolated simulated copy to 50%. The review displays the current and proposed values, benefit, and risks. **Reject** closes the proposal. **Approve rehearsal** applies the simulated change on the server and verifies the resulting value. The model has no access to the decision handler, and this project has no Flagsmith mutation endpoint.

Rehearsals expire after 15 minutes and live in the current server instance. A cold start or a request routed to another instance can require a new proposal. This workflow rehearses an approved change locally. Actual execution against a separate Flagsmith sandbox would require an isolated target and durable approval state.

For a short demo, open the Analyst, show the snapshot and its timestamp, ask about uncertainty, then review and approve a rehearsal. End by showing the isolated verification result alongside the live experiment’s rollout. Run `npm test` for the local Analyst tests.

## Screenshots

*Optional TODO — add screenshots of the guided setup, instant welcome, and Launchboard dashboard.*

## Future improvements

- Add an export for browser-local workspace data.
- Add a secondary measurement for time to first launch to help interpret the conversion rate.

## Hackathon context

Built for **Toggle Wars**, the Flagsmith and WeMakeDevs hackathon, under **Track 01 — Test Something Real**. OnboardIQ ties a real feature-flag decision to a measurable product action. [Toggle Wars event page](https://www.wemakedevs.org/hackathons/flagsmith)

## License

This repository has no license file. A license can be added separately if needed.
