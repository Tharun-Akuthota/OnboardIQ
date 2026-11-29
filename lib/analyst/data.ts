import { variantKeys, type Snapshot } from "./contract";

export const experimentId = 599;
const metricId = 590;
const featureName = "onboarding_experience";
const managementOrigin = "https://api.flagsmith.com";

export class AnalystError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const rows = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
const label = (value: unknown, fallback = "Unavailable", max = 600) => typeof value === "string" && value.trim() ? value.slice(0, max) : fallback;
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const count = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : null;
const percent = (value: unknown) => typeof value === "number" && value >= 0 && value <= 100 ? value : null;
const probability = (value: unknown) => typeof value === "number" && value >= 0 && value <= 1 ? value : null;
const date = (value: unknown) => typeof value === "string" && value.length <= 45 && Number.isFinite(Date.parse(value)) ? value : null;

function sanitizedFlagsmithError(body: unknown, status: number) {
  const detail = record(body).detail;
  if (typeof detail === "string") {
    // Use fixed messages so an upstream body cannot echo credentials into logs.
    if (/api key (?:was |is )?not found/i.test(detail)) return "API key not found";
    if (/invalid api key|api key (?:is )?invalid/i.test(detail)) return "Invalid API key";
    if (/credential.*not provided/i.test(detail)) return "Authentication credentials were not provided";
    if (/permission|forbidden|access denied/i.test(detail)) return "Permission denied";
    if (/^not found\.?$/i.test(detail.trim())) return "Not found";
    if (/expired/i.test(detail)) return "Credential expired";
  }
  return status === 429 ? "Rate limited" : "Upstream response body omitted";
}

export async function readFlagsmith(suffix: "" | "results/", request = fetch) {
  if (suffix !== "" && suffix !== "results/") throw new AnalystError("This Flagsmith route is outside the analyst scope.", 400);
  const key = process.env.FLAGSMITH_ANALYST_ENVIRONMENT_KEY?.trim();
  const token = process.env.FLAGSMITH_MANAGEMENT_API_KEY?.trim();
  const development = process.env.NODE_ENV === "development";
  function log(status: number | null, error?: string) {
    if (!development) return;
    console.info("[analyst:flagsmith]", {
      operation: suffix === "" ? "experiment-details" : "experiment-results-history",
      path: `/api/v1/environments/[redacted]/experiments/${experimentId}/${suffix}`,
      upstreamStatus: status,
      error,
      present: {
        FLAGSMITH_ANALYST_ENVIRONMENT_KEY: Boolean(key),
        FLAGSMITH_MANAGEMENT_API_KEY: Boolean(token),
        ANALYST_ACCESS_TOKEN: Boolean(process.env.ANALYST_ACCESS_TOKEN?.trim()),
        GEMINI_API_KEY: Boolean(process.env.GEMINI_API_KEY?.trim()),
      },
    });
  }
  if (!key || !/^[a-zA-Z0-9_-]+$/.test(key) || !token) {
    log(null, "Missing or invalid server configuration");
    throw new AnalystError("The Flagsmith analyst environment and management credential need server setup.", 503);
  }
  const signal = AbortSignal.timeout(10_000);
  let response: Response;
  try {
    response = await request(`${managementOrigin}/api/v1/environments/${encodeURIComponent(key)}/experiments/${experimentId}/${suffix}`, {
      method: "GET",
      headers: { Authorization: `Api-Key ${token}`, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal,
    });
  } catch (error) {
    log(null, signal.aborted ? "Request timed out" : "Request failed before receiving an HTTP response");
    throw error;
  }
  if (development) {
    const body = response.ok ? null : await response.json().catch(() => null) as unknown;
    log(response.status, response.ok ? undefined : sanitizedFlagsmithError(body, response.status));
  }
  if (suffix === "results/" && response.status === 404) return null;
  if (!response.ok) throw new AnalystError("Flagsmith could not return this experiment data. Check server access and try again.");
  return response.json() as Promise<unknown>;
}

export function normalizeExperiment(details: unknown, rawResults: unknown, unavailable = false): Snapshot {
  const config = record(details);
  const feature = record(config.feature);
  const metric = rows(config.metrics).find((row) => row.metric === metricId);
  if (config.id !== experimentId || feature.name !== featureName || metric?.metric_name !== "first_launch_created" || metric.aggregation !== "occurrence") {
    throw new AnalystError("Flagsmith returned an unexpected experiment, flag, or metric.");
  }
  const rollout = record(config.experiment_rollout);
  const allocations = rows(rollout.multivariate_feature_state_values);
  const options = rows(feature.multivariate_options);
  const results = record(record(rawResults).results);
  const payload = record(results.payload);
  const metricResult = rows(payload.metrics).find((row) => row.metric_id === metricId);
  const counts = record(metricResult?.variants);
  const inference = record(metricResult?.inference);
  const variants = variantKeys.map((key) => {
    const option = options.find((row) => row.key === key);
    if (!option) throw new AnalystError("Flagsmith returned an unexpected set of experiment variants.");
    const allocation = allocations.find((row) => row.multivariate_feature_option === option.id);
    const row = record(counts[key]);
    const statistics = record(inference[key]);
    const exposures = count(row.n);
    const conversions = count(row.sum);
    const low = number(statistics.ci_low);
    const high = number(statistics.ci_high);
    return {
      key,
      allocation: percent(allocation?.percentage_allocation),
      exposures,
      conversions,
      interval: low !== null && high !== null && low <= high ? [low, high] as [number, number] : null,
      winProbability: probability(statistics.chance_to_win),
    };
  });
  const rate = ({ exposures, conversions }: typeof variants[number]) =>
    exposures && conversions !== null && conversions <= exposures ? conversions / exposures : null;
  const rates = { guided: rate(variants[0]), instant: rate(variants[1]) };
  const weights = allocations.map((allocation) => percent(allocation.percentage_allocation));
  const totalWeight = weights.length && weights.every((weight) => weight !== null)
    ? weights.reduce((sum, weight) => sum + (weight ?? 0), 0) : null;
  return {
    id: experimentId,
    name: label(config.name),
    status: label(config.status, "unknown", 30),
    hypothesis: label(config.hypothesis),
    flag: featureName,
    rollout: percent(rollout.rollout_percentage),
    rolloutEnabled: typeof rollout.enabled === "boolean" ? rollout.enabled : null,
    controlAllocation: totalWeight !== null && totalWeight <= 100 ? 100 - totalWeight : null,
    metric: { id: metricId, name: "first_launch_created", aggregation: "occurrence", direction: label(metric.expected_direction, "unknown", 24) },
    variants,
    asOf: date(results.as_of),
    resultsState: unavailable ? "unavailable" : metricResult ? "available" : "missing",
    sampleRatioPValue: probability(payload.srm_p_value),
    lastResultError: date(results.last_error_at),
    derived: {
      rates,
      observedLeader: rates.guided === null || rates.instant === null || rates.guided === rates.instant
        ? null : rates.guided > rates.instant ? "guided" : "instant",
      limitedSample: variants.some((variant) => (variant.exposures ?? 0) < 50 || (variant.conversions ?? 0) < 5),
    },
  };
}

export function normalizeHistory(raw: unknown) {
  const payload = record(record(record(raw).results).payload);
  const metric = rows(payload.metrics).find((row) => row.metric_id === metricId);
  function series(value: unknown, field: string) {
    const data = record(value);
    return {
      granularity: label(data.granularity, "Unavailable", 16),
      source: "Flagsmith",
      points: rows(data.points).flatMap((row) => {
        const bucket = date(row.bucket);
        const values = record(row[field]);
        return bucket ? [{ bucket, guided: count(values.guided), instant: count(values.instant) }] : [];
      }).slice(-14),
    };
  }
  return {
    exposures: series(payload.exposures_timeseries, "new_identities"),
    conversions: series(metric?.conversions_timeseries, "converted_identities"),
  };
}

export async function getExperiment(reader = readFlagsmith) {
  const [config, results] = await Promise.all([reader(""), reader("results/").then(
    (value) => ({ value, unavailable: false }),
    () => ({ value: null, unavailable: true }),
  )]);
  return { snapshot: normalizeExperiment(config, results.value, results.unavailable), history: normalizeHistory(results.value) };
}
