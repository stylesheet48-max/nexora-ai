import vm from "node:vm";
import { describe, expect, it } from "vitest";

import { BRIDGE_SCRIPT } from "@/modules/preview/browser-bridge-script";

describe("browser-bridge-script", () => {
  it("parses cleanly as ES5-safe browser JS without syntax errors", () => {
    expect(() => new vm.Script(BRIDGE_SCRIPT)).not.toThrow();
    expect(BRIDGE_SCRIPT).toContain("window.__nexoraAiBrowser = api");
    expect(BRIDGE_SCRIPT).toContain("window.__antigemAgent = api");
    expect(BRIDGE_SCRIPT).toContain("__nexoraExtensions");
  });

  it("boots inside a mock browser context and executes commands", async () => {
    const posted: unknown[] = [];
    const listeners: Record<string, ((ev: unknown) => void)[]> = {};
    const noop = () => {};

    const sandbox: Record<string, unknown> = {
      Date,
      Math,
      JSON,
      Promise,
      WeakMap,
      Error,
      URL,
      Function,
      setTimeout,
      clearTimeout,
      requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
      getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1", zoom: "1" }),
      HTMLInputElement: function HTMLInputElement() {},
      HTMLTextAreaElement: function HTMLTextAreaElement() {},
      Event: function Event(type: string) {
        return { type };
      },
      KeyboardEvent: function KeyboardEvent(type: string) {
        return { type };
      },
      MouseEvent: function MouseEvent(type: string) {
        return { type };
      },
      PointerEvent: function PointerEvent(type: string) {
        return { type };
      },
      console: { log: noop, warn: noop, error: noop },
      location: { href: "https://example.com/", replace: noop, reload: noop },
      history: { back: noop, forward: noop },
      localStorage: { getItem: () => null, setItem: noop },
      document: {
        title: "Test Page",
        body: { innerText: "Hello World", scrollHeight: 800 },
        documentElement: { scrollHeight: 800, style: {} },
        head: { appendChild: noop },
        activeElement: null,
        querySelector: () => null,
        querySelectorAll: () => [],
        getElementsByTagName: () => [],
        elementFromPoint: () => null,
      },
      innerWidth: 400,
      innerHeight: 800,
      scrollY: 0,
      scrollTo: noop,
      scrollBy: noop,
      addEventListener: (name: string, fn: (ev: unknown) => void) => {
        listeners[name] = listeners[name] ?? [];
        listeners[name].push(fn);
      },
      ReactNativeWebView: {
        postMessage: (raw: string) => {
          posted.push(JSON.parse(raw));
        },
      },
    };
    sandbox.window = sandbox;

    vm.runInNewContext(BRIDGE_SCRIPT, sandbox);

    const api = (sandbox as { __nexoraAiBrowser: { run: (id: number, json: string) => void } })
      .__nexoraAiBrowser;
    expect(api).toBeDefined();
    expect(posted[0]).toMatchObject({ src: "nexoraAiBrowser", kind: "boot", title: "Test Page" });

    api.run(1, JSON.stringify({ kind: "runExtension", name: "ext1", code: "return browser ? 42 : 0;" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(posted.find((m: any) => m.requestId === 1)).toMatchObject({
      requestId: 1,
      status: "ok",
      result: { extension: "ext1", value: 42 },
    });
  });
});
