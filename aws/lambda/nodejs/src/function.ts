import { Static, Type } from "@sinclair/typebox";
import {
  CancellationSource,
  celTimestampFromMillis,
  ControllerContext,
  Invocable,
  InvokeContext,
  isCelTimestamp,
  KindRef,
  Ref,
  ResourceContext,
  ResourceInstance,
} from "@telorun/sdk";
import { CLASSIFIERS, HandlerKindKey } from "./common/classifier.js";

const FunctionManifest = Type.Object({
  handlers: Type.Array(Type.Unsafe<KindRef<Invocable>>(Ref("aws/lambda#Handler")), {
    minItems: 1,
  }),
});
type FunctionManifest = Static<typeof FunctionManifest>;

export async function register(_ctx: ControllerContext): Promise<void> {}

/**
 * Lambda.Function — the `Telo.Operation` standing for one AWS Lambda artifact
 * (one ARN). The bootstrap calls `kernel.invoke` against this instance per AWS
 * event; the Function classifies the event by shape and dispatches to the
 * matching handler. The outer loop is never here: AWS owns it under managed
 * runtimes, `custom.mjs` under custom ones.
 */
export class LambdaFunction implements ResourceInstance {
  /** Map from classified kind key → resolved handler instance (post Phase 5 injection). */
  private readonly handlersByKind = new Map<
    HandlerKindKey,
    { resource: { kind: string; name: string }; instance: ResourceInstance }
  >();

  constructor(
    private readonly ctx: ResourceContext,
    private readonly manifest: FunctionManifest,
    private readonly handlerRefs: Array<{ kind: string; name: string }>,
  ) {}

  async init(): Promise<void> {
    const seen = new Set<HandlerKindKey>();
    for (let i = 0; i < this.manifest.handlers.length; i++) {
      const ref = this.handlerRefs[i];
      // After Phase 5 injection, `handlers[i]` is the live ResourceInstance.
      const instance = this.manifest.handlers[i] as unknown as ResourceInstance;
      const key = this.classifyHandlerKind(ref.kind);
      if (!key) {
        throw new Error(
          `Lambda.Function: handler '${ref.kind}/${ref.name}' has no classifier entry — ` +
            `not a recognised Lambda.Handler concrete kind`,
        );
      }
      if (seen.has(key)) {
        throw new Error(
          `Lambda.Function: handler kind '${key}' listed more than once — each kind may appear ` +
            `at most once per Function (ambiguous classification)`,
        );
      }
      seen.add(key);
      this.handlersByKind.set(key, { resource: ref, instance });
    }
  }

  /** Called per AWS event by the bootstrap. */
  async invoke(inputs: { event: unknown; context: unknown }): Promise<unknown> {
    const { event, context } = inputs;
    const classified = this.classifyEvent(event);
    if (!classified) {
      throw new Error("Lambda.Function: no handler matched the incoming event shape");
    }
    const entry = this.handlersByKind.get(classified);
    if (!entry) {
      throw new Error(
        `Lambda.Function: event classified as '${classified}' but no handler of that kind is ` +
          `registered on this Function`,
      );
    }
    // Arm cancellation at the AWS deadline so honoring handlers stop before the
    // platform hard-kills the invocation.
    const deadlineMs = (context as { deadlineMs?: number } | undefined)?.deadlineMs;
    let source: CancellationSource | undefined;
    if (deadlineMs !== undefined) {
      const deadline = celTimestampFromMillis(deadlineMs);
      if (!isCelTimestamp(deadline)) {
        throw new Error(`Lambda.Function: deadlineMs ${deadlineMs} is not a valid instant`);
      }
      source = this.ctx.createCancellationSource();
      source.cancelAt(deadline);
    }
    try {
      return await this.ctx.invokeResolved(
        entry.resource.kind,
        entry.resource.name,
        entry.instance,
        { event, context },
        source?.context,
      );
    } finally {
      // Release the deadline timer when the handler finishes early.
      source?.dispose();
    }
  }

  /** Resolves a handler's declared kind to a classifier entry key. Accepts
   *  aliased forms (e.g. "Lambda.HttpApi") and canonical forms (e.g.
   *  "aws/lambda.HttpApi"). */
  private classifyHandlerKind(kind: string): HandlerKindKey | undefined {
    // Strip alias prefix if present (anything ending in ".HttpApi" / ".Sqs" /
    // ".Direct"). The canonical kind keys live in CLASSIFIERS.
    for (const c of CLASSIFIERS) {
      const suffix = c.kind.slice(c.kind.lastIndexOf(".") + 1);
      if (kind === c.kind) return c.kind;
      if (kind.endsWith(`.${suffix}`)) return c.kind;
    }
    return undefined;
  }

  private classifyEvent(event: unknown): HandlerKindKey | undefined {
    for (const c of CLASSIFIERS) {
      // Skip classifier entries for which this Function has no registered
      // handler — otherwise Direct's catch-all would swallow events meant for
      // a Function that only declares HttpApi but receives a non-HTTP event by
      // accident (better to surface "unroutable" than route to the wrong one).
      if (!this.handlersByKind.has(c.kind)) continue;
      if (c.matches(event)) return c.kind;
    }
    return undefined;
  }
}

export async function create(
  resource: any,
  ctx: ResourceContext,
): Promise<LambdaFunction> {
  ctx.validateSchema(resource, FunctionManifest);
  // Capture each handler's {kind, name} before Phase 5 injection replaces the
  // ref with the live ResourceInstance. invokeResolved() needs the kind/name
  // for properly-scoped Invoked / InvokeRejected event emission.
  const refs: Array<{ kind: string; name: string }> = [];
  for (const h of (resource.handlers ?? []) as unknown[]) {
    refs.push(ctx.resolveChildren(h));
  }
  return new LambdaFunction(
    ctx,
    resource as FunctionManifest,
    refs,
  );
}
