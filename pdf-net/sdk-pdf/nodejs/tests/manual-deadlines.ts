import type { Deadline } from "../src/document-address.js";

/** A clock of deadlines that pass only when a test says so. */
export class ManualDeadlines {
  private readonly armed: { milliseconds: number; controller: AbortController }[] = [];

  readonly deadline: Deadline = (milliseconds, dropped) => {
    const controller = new AbortController();
    dropped?.addEventListener("abort", () => controller.abort(dropped.reason), { once: true });
    this.armed.push({ milliseconds, controller });
    return controller.signal;
  };

  /** Lets this long pass for every request armed so far. */
  pass(milliseconds: number) {
    for (const armed of this.armed) {
      if (armed.milliseconds <= milliseconds) armed.controller.abort(new DOMException("Timed out", "TimeoutError"));
    }
  }
}
