#!/usr/bin/env node
// Shipped bootstrap for AWS Lambda custom runtimes (provided.al2023 or
// container images). Copy verbatim into your Lambda artifact root, e.g.:
//   cp node_modules/@telorun/lambda/custom.mjs ./bootstrap && chmod +x ./bootstrap
//
// Owns the loop AWS leaves to a custom runtime: poll the Runtime API for the
// next invocation, forward it to
// `kernel.invoke("aws/lambda#Function", "main", { event, context })` — the same
// call managed.mjs makes — and post the result or the error back.
// See https://docs.aws.amazon.com/lambda/latest/dg/runtimes-api.html.
//
// Conventional Function name is `main`; if your manifest names it differently,
// copy this file and edit the literal below.

import { dirname, join, resolve } from "node:path";

import {
  Kernel,
  LocalFileSource,
  LocalManifestCacheSource,
  resolveCacheRoot,
} from "@telorun/kernel";

const FUNCTION = { kind: "aws/lambda#Function", name: "main" };
const ENTRY = "./telo.yaml";
const cacheRoot = resolveCacheRoot(ENTRY);

if (!process.env.AWS_LAMBDA_RUNTIME_API) {
  throw new Error(
    "AWS_LAMBDA_RUNTIME_API is not set: this bootstrap runs only under an AWS Lambda custom " +
      "runtime. Use managed.mjs on a managed runtime.",
  );
}
const RUNTIME = `http://${process.env.AWS_LAMBDA_RUNTIME_API}/2018-06-01/runtime/invocation`;

// See managed.mjs: serves `telo install`'s vendored manifests so a packaged
// artifact boots without reaching the registry.
const kernel = new Kernel({
  sources: [
    new LocalFileSource(),
    new LocalManifestCacheSource(
      dirname(resolve(ENTRY)),
      undefined,
      cacheRoot ? join(cacheRoot, "manifests") : undefined,
    ),
  ],
});

// SIGTERM interrupts the idle long-poll, which has no timeout of its own; an
// invocation already in flight finishes and is answered before teardown.
const stop = new AbortController();
process.once("SIGTERM", () => stop.abort());

await kernel.load(ENTRY);
try {
  await kernel.boot();
  // Whatever else the application starts (a migration, a warm-up).
  await kernel.runTargets();
  while (!stop.signal.aborted) await serveNext();
} finally {
  await kernel.teardown();
}

/** Serves one invocation. A failure of the invocation itself is reported to AWS
 *  and the loop goes on; a failure to reach the Runtime API ends the process. */
async function serveNext() {
  let next;
  try {
    next = await fetch(`${RUNTIME}/next`, { signal: stop.signal });
  } catch (err) {
    if (stop.signal.aborted) return;
    throw err;
  }
  if (!next.ok) {
    throw new Error(`Lambda Runtime API /next returned ${next.status}: ${await next.text()}`);
  }

  const requestId = next.headers.get("lambda-runtime-aws-request-id");
  let body;
  try {
    const event = await next.json();
    const result = await kernel.invoke(FUNCTION, { event, context: contextOf(next.headers) });
    body = JSON.stringify(result ?? null);
  } catch (err) {
    await postError(requestId, err);
    return;
  }
  await post(`${requestId}/response`, body);
}

function contextOf(headers) {
  const context = {
    awsRequestId: headers.get("lambda-runtime-aws-request-id"),
    invokedFunctionArn: headers.get("lambda-runtime-invoked-function-arn") ?? "",
    clientContext: parseOptional(headers.get("lambda-runtime-client-context")),
    identity: parseOptional(headers.get("lambda-runtime-cognito-identity")),
  };
  // Epoch milliseconds at which AWS kills the invocation.
  const deadline = headers.get("lambda-runtime-deadline-ms");
  if (deadline) context.deadlineMs = Number(deadline);
  return context;
}

/** Caller-supplied extras no dispatch depends on, so malformed JSON reads as absent. */
function parseOptional(json) {
  if (!json) return undefined;
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

async function postError(requestId, err) {
  const error = err instanceof Error ? err : new Error(String(err));
  const errorType = error.name || "Error";
  await post(
    `${requestId}/error`,
    JSON.stringify({
      errorType,
      errorMessage: error.message,
      stackTrace: (error.stack ?? "").split("\n"),
    }),
    { "lambda-runtime-function-error-type": errorType },
  );
}

async function post(path, body, headers = {}) {
  const res = await fetch(`${RUNTIME}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
  // Reported, not fatal: AWS refuses an answer to an invocation that already
  // timed out or is too large, and the next invocation can still be served.
  if (!res.ok) {
    console.error(`Lambda Runtime API ${path} returned ${res.status}: ${await res.text()}`);
  }
}
