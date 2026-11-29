import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

// Load the server modules directly while preserving their TypeScript and app aliases.
const root = fileURLToPath(new URL("..", import.meta.url));
const requireModule = createRequire(import.meta.url);
const modules = new Map();
function load(file) {
  const absolute = path.resolve(root, file) + ".ts";
  if (modules.has(absolute)) return modules.get(absolute).exports;
  const loaded = { exports: {} };
  modules.set(absolute, loaded);
  const { outputText } = ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
    fileName: absolute,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const resolve = (name) => name.startsWith("@/") ? load(name.slice(2))
    : name.startsWith(".") ? load(path.resolve(path.dirname(absolute), name)) : requireModule(name);
  vm.runInThisContext(`(function(require, module, exports) { ${outputText}\n })`, { filename: absolute })(resolve, loaded, loaded.exports);
  return loaded.exports;
}

const { getExperiment, normalizeExperiment, readFlagsmith } = load("lib/analyst/data");
const { analyze } = load("lib/analyst/agent");
const { initialSummaryQuestion } = load("lib/analyst/contract");
const { createProposal, decideProposal } = load("lib/analyst/approval");
const api = load("app/api/analyst/route");

const config = {
  id: 599, name: "Onboarding Experience Optimization", status: "running", hypothesis: "Fixture hypothesis",
  feature: { name: "onboarding_experience", multivariate_options: [{ id: 11, key: "guided" }, { id: 12, key: "instant" }] },
  experiment_rollout: {
    enabled: true, rollout_percentage: 100,
    multivariate_feature_state_values: [
      { multivariate_feature_option: 11, percentage_allocation: 50 },
      { multivariate_feature_option: 12, percentage_allocation: 50 },
    ],
  },
  metrics: [{ metric: 590, metric_name: "first_launch_created", aggregation: "occurrence", expected_direction: "increase" }],
};
const bucket = "2026-11-27T06:00:00Z";
const results = { results: { as_of: bucket, payload: {
  metrics: [{
    metric_id: 590, variants: { guided: { n: 3, sum: 2 }, instant: { n: 2, sum: 0 } },
    inference: { guided: { ci_low: -0.2, ci_high: 0.3, chance_to_win: 0.72 }, instant: null },
    conversions_timeseries: { granularity: "hour", points: [{ bucket, converted_identities: { guided: 2 } }] },
  }],
  exposures_timeseries: { granularity: "hour", points: [{ bucket, new_identities: { guided: 3, instant: 2 } }] },
} } };
const evidence = {
  interpretation: "Guided has a higher observed rate, but this sample cannot support a winner.",
  category: "continue", recommendation: "Keep collecting data", reason: "The sample is small",
  evidence: ["guided", "instant", "inference"], uncertainty: "High", impact: "More usable evidence",
  risks: "Early rates may shift", nextAction: "Review the next snapshot", action: "none",
};

function withEnv(values, run) {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  return run().finally(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
}

test("the Flagsmith adapter only reads the fixed experiment and handles missing credentials and HTTP failures", async () => {
  await assert.rejects(readFlagsmith("start/", () => assert.fail()), { status: 400 });
  await withEnv({ FLAGSMITH_MANAGEMENT_API_KEY: undefined, FLAGSMITH_ANALYST_ENVIRONMENT_KEY: "fixture" }, async () => {
    await assert.rejects(readFlagsmith("", () => assert.fail()), { status: 503 });
  });
  await withEnv({ FLAGSMITH_MANAGEMENT_API_KEY: "fixture-api-key", FLAGSMITH_ANALYST_ENVIRONMENT_KEY: "fixture" }, async () => {
    assert.equal(await readFlagsmith("results/", async (url, options) => {
      assert.equal(url, "https://api.flagsmith.com/api/v1/environments/fixture/experiments/599/results/");
      assert.equal(options.method, "GET");
      assert.equal(options.headers.Authorization, "Api-Key fixture-api-key");
      assert.equal(options.redirect, "error");
      return new Response(null, { status: 404 });
    }), null);
    await assert.rejects(readFlagsmith("", async () => new Response(null, { status: 403 })), { status: 502 });
  });
});

test("development diagnostics show statuses and redact credentials and upstream bodies", async () => {
  const logs = [];
  const original = console.info;
  console.info = (...args) => logs.push(args);
  try {
    const environment = "fixture-environment-secret";
    const token = "fixture-management-secret";
    const reject = () => Response.json({ detail: `API key not found: ${token}`, extra: environment }, { status: 401 });
    await withEnv({
      NODE_ENV: "development",
      FLAGSMITH_ANALYST_ENVIRONMENT_KEY: environment,
      FLAGSMITH_MANAGEMENT_API_KEY: token,
    }, async () => {
      await assert.rejects(readFlagsmith("", reject), { status: 502 });
      await assert.rejects(readFlagsmith("results/", reject), { status: 502 });
    });
    assert.deepEqual(logs.map(([, log]) => log.operation), ["experiment-details", "experiment-results-history"]);
    for (const [, log] of logs) {
      assert.equal(log.upstreamStatus, 401);
      assert.equal(log.error, "API key not found");
      assert.match(log.path, /\[redacted\]/);
      assert.equal(log.present.FLAGSMITH_MANAGEMENT_API_KEY, true);
      assert.equal(log.present.FLAGSMITH_ANALYST_ENVIRONMENT_KEY, true);
    }
    assert.ok(!JSON.stringify(logs).includes(token));
    assert.ok(!JSON.stringify(logs).includes(environment));
    await withEnv({
      NODE_ENV: "production",
      FLAGSMITH_ANALYST_ENVIRONMENT_KEY: environment,
      FLAGSMITH_MANAGEMENT_API_KEY: token,
    }, async () => {
      await assert.rejects(readFlagsmith("", reject), { status: 502 });
    });
    assert.equal(logs.length, 2);
  } finally {
    console.info = original;
  }
});

test("Flagsmith source values and derived rates remain distinct", async () => {
  const { snapshot, history } = await getExperiment(async (suffix) => suffix ? results : config);
  assert.equal(snapshot.derived.rates.guided, 2 / 3);
  assert.equal(snapshot.derived.rates.instant, 0);
  assert.equal(snapshot.derived.observedLeader, "guided");
  assert.equal(snapshot.derived.limitedSample, true);
  assert.equal(snapshot.controlAllocation, 0);
  assert.deepEqual(snapshot.variants[0].interval, [-0.2, 0.3]);
  assert.equal(snapshot.variants[0].winProbability, 0.72);
  assert.equal(snapshot.variants[1].interval, null);
  assert.deepEqual(history.conversions.points, [{ bucket, guided: 2, instant: null }]);
  assert.throws(() => normalizeExperiment({ ...config, id: 600 }, results), /unexpected experiment/);
});

test("missing or unavailable results never become fabricated counts or rates", async () => {
  const missing = normalizeExperiment(config, null);
  assert.equal(missing.resultsState, "missing");
  assert.equal(missing.variants[0].exposures, null);
  assert.equal(missing.derived.rates.guided, null);
  assert.equal(missing.derived.observedLeader, null);
  const { snapshot } = await getExperiment(async (suffix) => {
    if (suffix) throw new Error("offline");
    return config;
  });
  assert.equal(snapshot.resultsState, "unavailable");
});

const candidate = (part) =>
  Response.json({ candidates: [{ content: { role: "model", parts: [part] }, finishReason: "STOP" }] });
const tool = (name, args = {}) =>
  candidate({ functionCall: { name, args, id: "call_fixture" }, thoughtSignature: "Zml4dHVyZQ==" });
const response = (value) => candidate({ text: JSON.stringify(value) });

async function withGemini(mock, run, settings = {}) {
  return withEnv({ GEMINI_API_KEY: "fixture", GEMINI_ANALYST_MODEL: undefined, ...settings }, async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      const endpoint = new URL(url);
      assert.equal(endpoint.hostname, "generativelanguage.googleapis.com");
      assert.match(endpoint.pathname, /:generateContent$/);
      assert.equal(new Headers(options.headers).get("x-goog-api-key"), "fixture");
      return mock(endpoint, JSON.parse(options.body), options.signal);
    };
    try { return await run(); }
    finally { globalThis.fetch = original; }
  });
}

test("the initial summary uses one Gemini request with the snapshot and no history", async () => {
  const experiment = await getExperiment(async (suffix) => suffix ? results : config);
  const timings = [];
  let requests = 0;
  const answer = await withGemini((_, body) => {
    requests++;
    assert.equal(body.tools, undefined);
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    const context = JSON.parse(body.contents[0].parts[0].text);
    assert.equal(context.snapshot.id, 599);
    assert.equal(context.history, undefined);
    return response(evidence);
  }, () => analyze(initialSummaryQuestion, [], experiment, (event, detail) => timings.push([event, detail.stage])));
  assert.equal(requests, 1);
  assert.equal(answer.category, "continue");
  assert.deepEqual(timings, [
    ["gemini-request-started", "structured-analysis"],
    ["gemini-response-received", "structured-analysis"],
  ]);
});

test("the internal analysis deadline aborts the SDK request and has a distinct error", async (t) => {
  const experiment = await getExperiment(async (suffix) => suffix ? results : config);
  const deadline = new AbortController();
  t.mock.method(AbortSignal, "timeout", (ms) => {
    assert.equal(ms, 40_000);
    return deadline.signal;
  });
  let requests = 0;
  await assert.rejects(withGemini((_, body, signal) => {
    requests++;
    if (requests === 1) return tool("get_experiment_snapshot");
    assert.ok(signal);
    deadline.abort(new DOMException("Fixture analysis deadline", "TimeoutError"));
    signal.throwIfAborted();
    assert.fail("The deadline must propagate to the Gemini fetch");
  }, () => analyze("Review previous results", [], experiment)), { status: 504, message: /internal time limit/ });
  assert.equal(requests, 2);
});

test("Gemini uses the snapshot tool, preserves thought signatures, and validates a contextual response", async () => {
  const experiment = await getExperiment(async (suffix) => suffix ? results : config);
  const calls = [];
  const answer = await withGemini((url, body) => {
    assert.match(url.pathname, /\/models\/gemini-3\.1-flash-lite:generateContent$/);
    calls.push(body);
    if (calls.length === 1) return tool("get_experiment_snapshot");
    if (calls.length === 2) return tool("get_experiment_history");
    return response({ ...evidence, evidence: [...evidence.evidence, "history"] });
  }, () => analyze("Explain the trend", [{ role: "user", content: "Earlier question" }], experiment));
  assert.equal(calls[0].toolConfig.functionCallingConfig.mode, "ANY");
  assert.deepEqual(calls[0].toolConfig.functionCallingConfig.allowedFunctionNames, ["get_experiment_snapshot"]);
  assert.deepEqual(calls[0].tools[0].functionDeclarations.map((entry) => entry.name), ["get_experiment_snapshot"]);
  assert.equal(calls[1].toolConfig.functionCallingConfig.mode, "VALIDATED");
  assert.deepEqual(calls[1].tools[0].functionDeclarations.map((entry) => entry.name), ["get_experiment_history"]);
  for (const request of calls.slice(0, 2)) {
    assert.deepEqual(request.tools[0].functionDeclarations[0].parametersJsonSchema, {
      type: "object", properties: {}, additionalProperties: false,
    });
  }
  assert.equal(calls[1].contents[1].parts[0].thoughtSignature, "Zml4dHVyZQ==");
  assert.equal(calls[1].contents.at(-1).parts[0].functionResponse.id, "call_fixture");
  assert.equal(calls[1].contents.at(-1).parts[0].functionResponse.response.snapshot.derived.limitedSample, true);
  assert.equal(calls[2].tools, undefined);
  assert.equal(calls[2].generationConfig.responseMimeType, "application/json");
  assert.ok(calls[2].generationConfig.responseJsonSchema.properties.recommendation);
  const context = JSON.parse(calls[2].contents[0].parts[0].text);
  assert.equal(context.history.exposures.points[0].guided, 3);
  assert.equal(context.conversation[0].content, "Earlier question");
  assert.equal(answer.category, "continue");
  assert.match(answer.interpretation, /cannot support a winner/);
});

test("unapproved tools, invented numeric claims and ungrounded history references are rejected", async () => {
  const experiment = await getExperiment(async (suffix) => suffix ? results : config);
  const ask = () => analyze("Assess", [], experiment);
  await assert.rejects(withGemini(() => tool("apply_approved_change"), ask), /approved scope/);
  await assert.rejects(withGemini(() => tool("get_experiment_snapshot", { id: 1 }), ask), /approved scope/);
  let historyStep = 0;
  await assert.rejects(withGemini(() => ++historyStep === 1
    ? tool("get_experiment_snapshot") : tool("get_experiment_history", { id: 1 }), ask), /approved scope/);
  for (const invalid of [{ ...evidence, impact: "100 percent" }, { ...evidence, evidence: ["history"] }]) {
    let step = 0;
    await assert.rejects(withGemini(() => {
      step += 1;
      return step === 1 ? tool("get_experiment_snapshot") : step === 2 ? candidate({ text: "Ready" }) : response(invalid);
    }, ask), /evidence validation/);
  }
});

test("Gemini errors are actionable, sanitized, and do not retry against exhausted quota", async () => {
  const experiment = await getExperiment(async (suffix) => suffix ? results : config);
  const ask = () => analyze("Assess", [], experiment);
  await assert.rejects(withEnv({ GEMINI_API_KEY: undefined }, ask), { status: 503, message: /GEMINI_API_KEY/ });
  for (const [status, message, expected] of [
    [400, "API_KEY_INVALID: fixture-sensitive-detail", /rejected the server API key/],
    [429, "Quota exhausted", /rate or quota limit/],
    [404, "Model unavailable", /GEMINI_ANALYST_MODEL/],
    [503, "Backend temporarily down", /temporarily unavailable/],
    [504, "Upstream deadline exceeded", /Gemini API reported a timeout/],
  ]) {
    let requests = 0;
    await assert.rejects(withGemini((url) => {
      requests += 1;
      assert.match(url.pathname, /\/models\/gemini-fixture:generateContent$/);
      return Response.json({ error: { code: status, message } }, { status });
    }, ask, { GEMINI_ANALYST_MODEL: "gemini-fixture" }), (error) => {
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /fixture-sensitive-detail/);
      assert.equal(error.status, status === 429 || status === 504 ? status : status === 503 ? 502 : 503);
      return true;
    });
    assert.equal(requests, 1);
  }
});

test("Gemini diagnostics identify the failed turn without logging request data", async (t) => {
  const logs = t.mock.method(console, "warn", () => {});
  const experiment = await getExperiment(async (suffix) => suffix ? results : config);
  let step = 0;
  await assert.rejects(withGemini(() => {
    if (++step === 1) return tool("get_experiment_snapshot");
    return Response.json({ error: { code: 400, message: "Missing thought signature: fixture-sensitive-detail" } }, { status: 400 });
  }, () => analyze("Fixture question", [], experiment)), /temporarily unavailable/);
  assert.deepEqual(logs.mock.calls.map(({ arguments: args }) => args), [["[analyst:gemini]", {
    stage: "optional-history-tool", category: "invalid-request", upstreamStatus: 400,
    message: "Invalid or missing thought signature",
  }]]);
});

test("a rehearsal requires explicit approval, rejects out-of-scope changes and records a terminal decision", () => {
  assert.equal(createProposal(75), null);
  assert.throws(() => decideProposal("unrecognized", "approve"), { status: 409 });
  const rejected = createProposal(100);
  assert.throws(() => decideProposal(rejected.id, "auto"), { status: 400 });
  assert.deepEqual(decideProposal(rejected.id, "reject"), { status: "rejected", rollout: 100 });
  assert.throws(() => decideProposal(rejected.id, "approve"), { status: 409 });
  const approved = createProposal(100);
  assert.deepEqual(decideProposal(approved.id, "approve"), { status: "verified", rollout: 50 });
  assert.throws(() => decideProposal(approved.id, "approve"), { status: 409 });
});

test("API authentication gates access and rejects client-supplied mutation targets", async () => {
  const secret = "fixture-analyst-access-token-at-least-thirty-two";
  await withEnv({ ANALYST_ACCESS_TOKEN: secret }, async () => {
    assert.equal((await api.GET(new Request("http://local/api/analyst"))).status, 401);
    const proposal = createProposal(100);
    const post = (body, token = secret) => api.POST(new Request("http://local/api/analyst", {
      method: "POST", body: JSON.stringify(body), headers: { Authorization: `Bearer ${token}` },
    }));
    assert.equal((await post({ kind: "decision", decision: "approve", id: proposal.id }, "wrong")).status, 401);
    assert.equal((await post({ kind: "decision", decision: "approve", id: proposal.id, experimentId: 599 })).status, 400);
    assert.equal((await post({ kind: "decision", decision: "approve", id: proposal.id })).status, 200);
  });
});

test("the authenticated analyst flow proposes, defers approval, and verifies locally with no Flagsmith writes", async () => {
  const secret = "fixture-analyst-access-token-at-least-thirty-two";
  await withEnv({
    ANALYST_ACCESS_TOKEN: secret, FLAGSMITH_ANALYST_ENVIRONMENT_KEY: "fixture",
    FLAGSMITH_MANAGEMENT_API_KEY: "fixture-management-key", GEMINI_API_KEY: "fixture-gemini-key",
  }, async () => {
    const original = globalThis.fetch;
    let toolCalls = 0;
    const operations = [];
    globalThis.fetch = async (url, options) => {
      operations.push([new URL(url).hostname, options.method]);
      if (new URL(url).hostname === "api.flagsmith.com") {
        return Response.json(url.endsWith("results/") ? results : config);
      }
      assert.equal(new URL(url).hostname, "generativelanguage.googleapis.com");
      assert.match(new URL(url).pathname, /:generateContent$/);
      toolCalls += 1;
      if (toolCalls === 1) return tool("get_experiment_snapshot");
      if (toolCalls === 2) return candidate({ text: "Ready" });
      return response({ ...evidence, category: "rehearsal", action: "rehearse_rollout" });
    };
    try {
      const post = (body) => api.POST(new Request("http://local/api/analyst", {
        method: "POST", body: JSON.stringify(body), headers: { Authorization: `Bearer ${secret}` },
      }));
      const requested = await post({ kind: "ask", question: "Propose a sandbox rehearsal", history: [] });
      assert.equal(requested.status, 200);
      const { proposal, snapshot } = await requested.json();
      assert.equal(proposal.current, snapshot.rollout);
      assert.equal(proposal.scope, "Isolated rehearsal");
      assert.equal((await post({ kind: "decision", id: proposal.id })).status, 400);
      const approved = await post({ kind: "decision", id: proposal.id, decision: "approve" });
      assert.deepEqual(await approved.json(), { decision: { status: "verified", rollout: 50 } });
      assert.deepEqual(operations.filter(([host]) => host === "api.flagsmith.com"), [
        ["api.flagsmith.com", "GET"], ["api.flagsmith.com", "GET"],
      ]);
    } finally {
      globalThis.fetch = original;
    }
  });
});
