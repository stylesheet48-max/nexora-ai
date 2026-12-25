import { useCallback, useEffect, useRef, useState } from "react";
import { PixelRatio, Platform, View } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";
import { getBrowserCdpModule } from "browser-cdp";

import { BRIDGE_SCRIPT } from "@/modules/preview/browser-bridge-script";
import {
  BROWSER_CAPTURE_TIMEOUT_MS,
  BROWSER_HISTORY_SETTLE_MS,
  BROWSER_MAX_SLICES,
  BROWSER_SETTLE_MS,
  browserCommandBudgetMs,
  browserCommandTimeoutError,
  browserLoadTimeoutError,
  closeBrowserTab,
  createBrowserTab,
  getBrowserConsoleLogs,
  getBrowserNetworkLogs,
  getBrowserTab,
  getBrowserTabSnapshot,
  getBrowserViewport,
  isNewTabUrl,
  pushBrowserConsoleEntry,
  pushBrowserNetworkEntry,
  recordBrowserHistory,
  setBrowserLockState,
  subscribeBrowser,
  subscribeBrowserTabs,
  subscribeBrowserUiControl,
  subscribeBrowserViewport,
  switchBrowserTab,
  updateBrowserTab,
  type BrowserCommand,
  type BrowserCommandResult,
  type BrowserCommandWithResult,
  type BrowserConsoleEntry,
  type BrowserNetworkEntry,
  type BrowserTab,
  type BrowserViewportRect,
} from "@/modules/preview/browser-session";
import { captureViewToTmpFile, isBlankCapture } from "@/modules/preview/view-shot";

const VIEWPORT_WIDTH = 1280;
const VIEWPORT_HEIGHT = 800;
const OVERVIEW_MIN_ZOOM = 0.22;
const ZOOM_SETTLE_MS = 1_000;
const SLICE_SETTLE_MS = 1_000;
const NAV_BOOT_WINDOW_MS = 2_500;
const MAX_CAPTURE_WIDTH_PX = 1568;
const MAX_CONSOLE_ENTRIES = 120;

const MOBILE_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function resolveWebViewSourceUri(url: string | undefined): string {
  return isNewTabUrl(url) ? "about:blank" : (url as string);
}

function buildErudaToggleScript(erudaSource: string, show?: boolean): string {
  const modeAction =
    show === true
      ? "window.eruda.show(); return true;"
      : show === false
        ? "window.eruda.hide(); return false;"
        : "var c = document.querySelector('.eruda-container') || document.getElementById('eruda'); var open = c ? getComputedStyle(c).display !== 'none' : false; if (open) { window.eruda.hide(); return false; } window.eruda.show(); return true;";

  return `(function () {
    try {
      if (typeof window.eruda === 'undefined') {
        (function () { var module, exports, define;
          ${erudaSource}
        }).call(window);
      }
      if (typeof window.eruda === 'undefined') return false;
      if (!window.__eruda_inited) {
        window.eruda.init();
        window.__eruda_inited = true;
      }
      ${modeAction}
    } catch (e) {
      console.error('Eruda toggle error:', e);
      return false;
    }
  })();`;
}

type PageResult = {
  url?: unknown;
  title?: unknown;
  heading?: unknown;
  clicked?: unknown;
  text?: unknown;
  links?: unknown;
  top?: unknown;
  pageHeight?: unknown;
  innerH?: unknown;
  contentH?: unknown;
  scrollY?: unknown;
  navigated?: unknown;
  tree?: unknown;
  refCount?: unknown;
  matches?: unknown;
  format?: unknown;
  content?: unknown;
  ref?: unknown;
  updated?: unknown;
  value?: unknown;
};

type BridgeMessage =
  | { type: "boot"; url: string; title: string | null }
  | { type: "console"; level: "log" | "warn" | "error"; message: string }
  | { type: "network"; entry: BrowserNetworkEntry }
  | { type: "command"; requestId: number; status: "ok"; result: PageResult }
  | { type: "command"; requestId: number; status: "error"; message: string };

function parseBridgeMessage(data: string): BridgeMessage | null {
  try {
    const parsed = JSON.parse(data) as Record<string, unknown>;
    if (parsed.src !== "nexoraAiBrowser") return null;
    if (parsed.kind === "boot" && typeof parsed.url === "string") {
      return {
        type: "boot",
        url: parsed.url,
        title: typeof parsed.title === "string" ? parsed.title : null,
      };
    }
    if (parsed.kind === "console" && typeof parsed.message === "string") {
      const lvl =
        parsed.level === "error" || parsed.level === "warn" ? parsed.level : "log";
      return { type: "console", level: lvl, message: parsed.message };
    }
    if (
      parsed.kind === "network" &&
      parsed.entry &&
      typeof parsed.entry === "object"
    ) {
      const raw = parsed.entry as Record<string, unknown>;
      if (typeof raw.url === "string") {
        return {
          type: "network",
          entry: {
            method: typeof raw.method === "string" ? raw.method : "GET",
            url: raw.url,
            status: typeof raw.status === "number" ? raw.status : 0,
            durationMs: typeof raw.durationMs === "number" ? raw.durationMs : 0,
            error: typeof raw.error === "string" ? raw.error : null,
            timestamp:
              typeof raw.timestamp === "number" ? raw.timestamp : Date.now(),
          },
        };
      }
    }
    if (typeof parsed.requestId !== "number") return null;
    if (parsed.status === "ok") {
      return {
        type: "command",
        requestId: parsed.requestId,
        status: "ok",
        result: (parsed.result ?? {}) as PageResult,
      };
    }
    if (parsed.status === "error") {
      return {
        type: "command",
        requestId: parsed.requestId,
        status: "error",
        message: String(parsed.message ?? "Command failed."),
      };
    }
    return null;
  } catch {
    return null;
  }
}

const text = (value: unknown): string | null =>
  typeof value === "string" ? value : null;
const num = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Owns the persistent multi-tab WebViews behind both the interactive `browser`
 * toolset (`browser_mcp`) and the user-facing Chrome-style Browser screen.
 * Mounted once in the root layout so tabs, history, cookies, and logins persist.
 */
export function BrowserHost() {
  const active = Platform.OS === "android";

  const [pending, setPending] = useState<BrowserCommandWithResult[]>([]);
  const [running, setRunning] = useState(false);
  const [tabSnapshot, setTabSnapshot] = useState(() => getBrowserTabSnapshot());
  const [viewport, setViewport] = useState<BrowserViewportRect>(() =>
    getBrowserViewport(),
  );
  const [initialUrls, setInitialUrls] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      getBrowserTabSnapshot().tabs.map((tab) => [
        tab.id,
        resolveWebViewSourceUri(tab.url),
      ]),
    ),
  );
  const initialUrlsRef = useRef(initialUrls);
  initialUrlsRef.current = initialUrls;

  const webViewRefs = useRef<Record<string, WebView | null>>({});
  const captureHostRefs = useRef<Record<string, View | null>>({});
  const hostSizesRef = useRef<Record<string, { width: number; height: number }>>(
    {},
  );
  const consoleLogsRef = useRef<Record<string, BrowserConsoleEntry[]>>({});
  const bootWaitersRef = useRef<
    Record<string, Set<(boot: { url: string; title: string | null }) => void>>
  >({});
  const commandWaitersRef = useRef<
    Map<number, (message: BridgeMessage) => void>
  >(new Map());
  const jobRef = useRef<BrowserCommandWithResult | null>(null);
  const settledRef = useRef<WeakSet<BrowserCommandWithResult>>(new WeakSet());
  const abortCleanupRef = useRef<(() => void) | null>(null);
  const guardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return subscribeBrowserTabs((snap) => {
      setTabSnapshot(snap);
      setInitialUrls((prev) => {
        let changed = false;
        const next = { ...prev };
        const alive = new Set(snap.tabs.map((t) => t.id));
        for (const tab of snap.tabs) {
          if (!(tab.id in next)) {
            next[tab.id] = resolveWebViewSourceUri(tab.url);
            changed = true;
          }
        }
        for (const key of Object.keys(next)) {
          if (!alive.has(key)) {
            delete next[key];
            delete webViewRefs.current[key];
            delete captureHostRefs.current[key];
            delete consoleLogsRef.current[key];
            delete bootWaitersRef.current[key];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });
  }, []);

  useEffect(() => {
    return subscribeBrowserViewport(setViewport);
  }, []);

  const settle = useCallback(
    (
      job: BrowserCommandWithResult,
      outcome:
        | { type: "resolve"; result: BrowserCommandResult }
        | { type: "reject"; error: Error },
    ) => {
      if (settledRef.current.has(job)) return;
      settledRef.current.add(job);
      if (outcome.type === "resolve") job.resolve(outcome.result);
      else job.reject(outcome.error);
    },
    [],
  );

  const clearGuardTimer = useCallback(() => {
    if (guardTimerRef.current) {
      clearTimeout(guardTimerRef.current);
      guardTimerRef.current = null;
    }
  }, []);

  const finishJob = useCallback(() => {
    abortCleanupRef.current?.();
    abortCleanupRef.current = null;
    clearGuardTimer();
    jobRef.current = null;
    setRunning(false);
  }, [clearGuardTimer]);

  const stopActive = useCallback(
    (error: Error) => {
      const job = jobRef.current;
      if (job) settle(job, { type: "reject", error });
      finishJob();
    },
    [finishJob, settle],
  );

  const nextBoot = useCallback(
    (tabId: string) =>
      new Promise<{ url: string; title: string | null }>((resolve) => {
        if (!bootWaitersRef.current[tabId]) {
          bootWaitersRef.current[tabId] = new Set();
        }
        bootWaitersRef.current[tabId].add(resolve);
      }),
    [],
  );

  const nextBootWithin = useCallback(
    (tabId: string, windowMs: number) =>
      Promise.race([nextBoot(tabId), delay(windowMs).then(() => null)]),
    [nextBoot],
  );

  const postCommand = useCallback(
    (tabId: string, command: Record<string, unknown>): Promise<PageResult> => {
      const webView = webViewRefs.current[tabId];
      if (!webView) {
        return Promise.reject(new Error(`Browser tab "${tabId}" view is not mounted yet.`));
      }
      const requestId = ++requestIdRef.current;
      return new Promise<PageResult>((resolve, reject) => {
        commandWaitersRef.current.set(requestId, (message) => {
          commandWaitersRef.current.delete(requestId);
          if (message.type !== "command") return;
          if (message.status === "ok") resolve(message.result);
          else reject(new Error(message.message));
        });
        webView.injectJavaScript(
          `window.__nexoraAiBrowser ? window.__nexoraAiBrowser.run(${requestId}, ${JSON.stringify(
            JSON.stringify(command),
          )}) : window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ src: 'nexoraAiBrowser', requestId: ${requestId}, status: 'error', message: 'The browser bridge is not running on this page.' }));`,
        );
      });
    },
    [],
  );

  const finalState = useCallback(
    async (tabId: string): Promise<PageResult> =>
      postCommand(tabId, { kind: "state" }),
    [postCommand],
  );

  const navigateBySource = useCallback((tabId: string, url: string) => {
    const sourceUri = resolveWebViewSourceUri(url);
    const sameInitial = initialUrlsRef.current[tabId] === sourceUri;
    setInitialUrls((prev) => ({ ...prev, [tabId]: sourceUri }));
    updateBrowserTab(tabId, {
      url,
      title: isNewTabUrl(url) ? "New Tab" : null,
      isLoading: !isNewTabUrl(url),
      progress: isNewTabUrl(url) ? 0 : 0.15,
    });
    if (sameInitial && !isNewTabUrl(url)) {
      webViewRefs.current[tabId]?.injectJavaScript(
        `window.location.assign(${JSON.stringify(url)}); true;`,
      );
    } else if (isNewTabUrl(url)) {
      webViewRefs.current[tabId]?.stopLoading();
    }
  }, []);

  const installBridge = useCallback((tabId: string) => {
    webViewRefs.current[tabId]?.injectJavaScript(BRIDGE_SCRIPT);
  }, []);

  const beginNav = useCallback(
    async (
      tabId: string,
      kind: "navigate" | "back" | "forward" | "reload",
      url?: string,
    ): Promise<PageResult> => {
      if (kind === "navigate" && url) {
        navigateBySource(tabId, url);
      } else if (kind === "back") {
        webViewRefs.current[tabId]?.goBack();
      } else if (kind === "forward") {
        webViewRefs.current[tabId]?.goForward();
      } else if (kind === "reload") {
        webViewRefs.current[tabId]?.reload();
      }
      if (kind === "back" || kind === "forward") {
        const booted = await nextBootWithin(tabId, BROWSER_HISTORY_SETTLE_MS);
        if (booted) await delay(BROWSER_SETTLE_MS);
        else await delay(SLICE_SETTLE_MS);
      } else {
        await nextBootWithin(tabId, BROWSER_PAGE_LOAD_TIMEOUT_MS);
        await delay(BROWSER_SETTLE_MS);
      }
      return finalState(tabId);
    },
    [finalState, navigateBySource, nextBootWithin],
  );

  const beginMaybeNav = useCallback(
    async (
      tabId: string,
      selector: string | undefined,
      textToType: string | undefined,
      submit: boolean,
      coordinate?: [number, number],
    ): Promise<PageResult> => {
      const result = await postCommand(
        tabId,
        textToType === undefined
          ? { kind: "click", selector, coordinate }
          : { kind: "type", selector, text: textToType, submit },
      );
      const fresh = await nextBootWithin(tabId, NAV_BOOT_WINDOW_MS);
      if (fresh) await delay(BROWSER_SETTLE_MS);
      else await delay(SLICE_SETTLE_MS);
      const state = await finalState(tabId);
      return {
        ...result,
        url: text(state.url) ?? text(result.url),
        title: text(state.title) ?? text(result.title),
      };
    },
    [finalState, nextBootWithin, postCommand],
  );

  const capturePage = useCallback(
    async (tabId: string, what: string): Promise<{ uri: string; ms: number }> => {
      const hostView = captureHostRefs.current[tabId];
      if (!hostView) throw new Error("The browser view is gone.");
      const size = hostSizesRef.current[tabId] ?? {
        width: VIEWPORT_WIDTH,
        height: VIEWPORT_HEIGHT,
      };
      const startedAt = Date.now();
      let uri: string;
      try {
        uri = await captureViewToTmpFile(
          { current: hostView },
          captureOptions(size),
          what,
        );
      } catch (error) {
        throw new Error(
          `${what} failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      const ms = Date.now() - startedAt;
      if (isBlankCapture(uri)) {
        throw new Error(
          `${what} produced an empty image — the page did not paint. Reload the page, wait for it to settle, and try again.`,
        );
      }
      return { uri, ms };
    },
    [],
  );

  const captureFullPage = useCallback(
    async (
      tabId: string,
      fullPage: boolean,
      maxSlices: number,
      deadline: number,
    ): Promise<BrowserCommandResult> => {
      const d = await postCommand(tabId, { kind: "dims" });
      const innerH = num(d.innerH, VIEWPORT_HEIGHT);
      const contentH = Math.max(1, num(d.contentH, VIEWPORT_HEIGHT));

      const shots: { uri: string; top: number }[] = [];
      let overview: { uri: string; truncated: boolean } | null = null;
      let note: string | null = null;
      let sliceCostMs = BROWSER_CAPTURE_TIMEOUT_MS;

      if (!fullPage) {
        const shot = await capturePage(tabId, "Page capture");
        shots.push({ uri: shot.uri, top: Math.round(num(d.scrollY, 0)) });
        return {
          kind: "screenshot",
          tabId,
          fullPage: false,
          pageHeight: Math.round(contentH),
          truncated: false,
          shots,
          overview: null,
          note: null,
          url: text(d.url) ?? "",
          title: text(d.title) ?? null,
        };
      }

      if (contentH <= innerH * 1.05) {
        await postCommand(tabId, { kind: "scroll", top: 0 });
        await delay(SLICE_SETTLE_MS);
        const shot = await capturePage(tabId, "Full-page capture");
        shots.push({ uri: shot.uri, top: 0 });
        return {
          kind: "screenshot",
          tabId,
          fullPage: true,
          pageHeight: Math.round(contentH),
          truncated: false,
          shots,
          overview: null,
          note: null,
          url: text(d.url) ?? "",
          title: text(d.title) ?? null,
        };
      }

      const zoom = Math.max(
        OVERVIEW_MIN_ZOOM,
        Math.min(1, VIEWPORT_HEIGHT / contentH),
      );
      if (zoom < 1) {
        const after = await postCommand(tabId, { kind: "zoom", scale: zoom });
        const zoomedH = num(after.contentH, contentH);
        if (zoomedH < contentH * (zoom + 0.25) && zoomedH > innerH * 0.5) {
          await delay(ZOOM_SETTLE_MS);
          const shot = await capturePage(tabId, "Full-page capture");
          overview = {
            uri: shot.uri,
            truncated: zoomedH > VIEWPORT_HEIGHT * 1.02,
          };
        }
        await postCommand(tabId, { kind: "resetZoom" });
        await delay(ZOOM_SETTLE_MS);
      }

      const step = Math.max(1, Math.floor(innerH));
      const totalSlices = Math.ceil(contentH / step);
      const budget = Math.max(1, Math.min(maxSlices, BROWSER_MAX_SLICES));
      const count = Math.min(totalSlices, budget);
      for (let i = 0; i < count; i += 1) {
        if (Date.now() + sliceCostMs > deadline) {
          note =
            `Captured ${shots.length} of ${count} slices before the time budget ran out — ` +
            `each slice rasterizes and encodes a full viewport.`;
          break;
        }
        const top = i * step;
        await postCommand(tabId, { kind: "scroll", top });
        await delay(SLICE_SETTLE_MS);
        const shot = await capturePage(tabId, "Full-page capture");
        shots.push({ uri: shot.uri, top });
        sliceCostMs = shot.ms + SLICE_SETTLE_MS + 500;
      }

      return {
        kind: "screenshot",
        tabId,
        fullPage: true,
        pageHeight: Math.round(contentH),
        truncated: totalSlices > count || note !== null,
        shots,
        overview,
        note:
          note ??
          (totalSlices > count
            ? `The page is taller than the slice budget (${Math.round(contentH)}px captured as top slices).`
            : null),
        url: text(d.url) ?? "",
        title: text(d.title) ?? null,
      };
    },
    [capturePage, postCommand],
  );

  const execute = useCallback(
    async (
      command: BrowserCommand,
      deadline: number,
    ): Promise<BrowserCommandResult> => {
      switch (command.kind) {
        case "list_tabs": {
          const snap = getBrowserTabSnapshot();
          return {
            kind: "list_tabs",
            tabs: snap.tabs,
            activeTabId: snap.activeTabId,
          };
        }
        case "switch_tab": {
          const tab = switchBrowserTab(command.tabId);
          return {
            kind: "switch_tab",
            activeTabId: tab.id,
            tab,
          };
        }
        case "close_tab": {
          const closed = closeBrowserTab(command.tabId);
          return {
            kind: "close_tab",
            ...closed,
          };
        }
        case "set_view_mode": {
          const tab = getBrowserTab(command.tabId);
          updateBrowserTab(tab.id, { viewMode: command.mode });
          await postCommand(tab.id, {
            kind: "setDesktopViewport",
            desktop: command.mode === "desktop",
          }).catch(() => {});
          return {
            kind: "set_view_mode",
            tabId: tab.id,
            mode: command.mode,
            url: tab.url,
            title: tab.title,
          };
        }
        case "lock": {
          const id = setBrowserLockState(command.locked, command.tabId);
          return {
            kind: "lock",
            locked: command.locked,
            tabId: id,
          };
        }
        case "open_url": {
          let targetTab: BrowserTab;
          if (command.newTab) {
            targetTab = createBrowserTab({
              url: command.url,
              viewMode: command.mode ?? "mobile",
              activate: true,
            });
            // Allow React to mount the new tab WebView before awaiting load.
            await delay(250);
            await nextBootWithin(targetTab.id, BROWSER_PAGE_LOAD_TIMEOUT_MS);
            await delay(BROWSER_SETTLE_MS);
            const state = await finalState(targetTab.id).catch(() => ({
              url: targetTab.url,
              title: targetTab.title,
            }));
            const fresh = getBrowserTab(targetTab.id);
            return {
              kind: "open_url",
              tabId: fresh.id,
              url: text(state.url) ?? fresh.url,
              title: text(state.title) ?? fresh.title,
              tab: fresh,
            };
          }
          targetTab = getBrowserTab(command.tabId);
          if (command.mode && command.mode !== targetTab.viewMode) {
            updateBrowserTab(targetTab.id, { viewMode: command.mode });
          }
          const state = await beginNav(targetTab.id, "navigate", command.url);
          const fresh = getBrowserTab(targetTab.id);
          return {
            kind: "open_url",
            tabId: fresh.id,
            url: text(state.url) ?? command.url,
            title: text(state.title) ?? fresh.title,
            tab: fresh,
          };
        }
        case "navigate": {
          const tab = getBrowserTab(command.tabId);
          const state = await beginNav(tab.id, "navigate", command.url);
          return {
            kind: "navigate",
            tabId: tab.id,
            url: text(state.url) ?? command.url,
            title: text(state.title) ?? null,
          };
        }
        case "back": {
          const tab = getBrowserTab(command.tabId);
          const state = await beginNav(tab.id, "back");
          return {
            kind: "back",
            tabId: tab.id,
            url: text(state.url) ?? "",
            title: text(state.title) ?? null,
          };
        }
        case "forward": {
          const tab = getBrowserTab(command.tabId);
          const state = await beginNav(tab.id, "forward");
          return {
            kind: "forward",
            tabId: tab.id,
            url: text(state.url) ?? "",
            title: text(state.title) ?? null,
          };
        }
        case "reload": {
          const tab = getBrowserTab(command.tabId);
          const state = await beginNav(tab.id, "reload");
          return {
            kind: "reload",
            tabId: tab.id,
            url: text(state.url) ?? "",
            title: text(state.title) ?? null,
          };
        }
        case "click": {
          const tab = getBrowserTab(command.tabId);
          const merged = await beginMaybeNav(tab.id, command.selector, undefined, false);
          return {
            kind: "click",
            tabId: tab.id,
            url: text(merged.url) ?? "",
            title: text(merged.title) ?? null,
            heading: text(merged.heading) ?? null,
          };
        }
        case "type": {
          const tab = getBrowserTab(command.tabId);
          const merged = await beginMaybeNav(
            tab.id,
            command.selector,
            command.text,
            command.submit === true,
          );
          return {
            kind: "type",
            tabId: tab.id,
            url: text(merged.url) ?? "",
            title: text(merged.title) ?? null,
            heading: text(merged.heading) ?? null,
            submit: command.submit === true,
          };
        }
        case "scroll": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "scroll",
            top: command.top,
            dy: command.dy,
          });
          return {
            kind: "scroll",
            tabId: tab.id,
            url: text(result.url) ?? "",
            title: text(result.title) ?? null,
            top: num(result.top, 0),
          };
        }
        case "read": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, { kind: "read" });
          const links = Array.isArray(result.links)
            ? result.links.filter(
                (item): item is { href: string; text: string } =>
                  typeof (item as { href?: unknown })?.href === "string",
              )
            : [];
          return {
            kind: "read",
            tabId: tab.id,
            url: text(result.url) ?? "",
            title: text(result.title) ?? null,
            text: text(result.text) ?? "",
            links,
          };
        }
        case "read_page": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "readPage",
            filter: command.filter ?? "interactive",
            refId: command.refId,
            maxChars: command.maxChars,
          });
          return {
            kind: "read_page",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            tree: text(result.tree) ?? "",
            refCount: num(result.refCount, 0),
          };
        }
        case "find": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "find",
            query: command.query,
          });
          const matches = Array.isArray(result.matches)
            ? result.matches.filter(
                (m): m is { ref: string; role: string; label: string; selectorHint: string } =>
                  typeof (m as { ref?: unknown })?.ref === "string",
              )
            : [];
          return {
            kind: "find",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            matches,
          };
        }
        case "get_page_text": {
          const tab = getBrowserTab(command.tabId);
          const format = command.format ?? "text";
          const result = await postCommand(tab.id, {
            kind: "getPageText",
            format,
            limit: command.maxChars,
          });
          return {
            kind: "get_page_text",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            format,
            content: text(result.content) ?? "",
          };
        }
        case "form_input": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "formInput",
            ref: command.ref,
            value: command.value,
          });
          return {
            kind: "form_input",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            ref: command.ref,
            updated: result.updated === true,
          };
        }
        case "eval_js": {
          const tab = getBrowserTab(command.tabId);
          const result = await postCommand(tab.id, {
            kind: "evalJs",
            code: command.code,
          });
          return {
            kind: "eval_js",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            value: result.value ?? null,
          };
        }
        case "get_console_logs": {
          const tab = getBrowserTab(command.tabId);
          return {
            kind: "get_console_logs",
            tabId: tab.id,
            url: tab.url,
            title: tab.title,
            logs: getBrowserConsoleLogs(tab.id, command.limit),
          };
        }
        case "get_network_logs": {
          const tab = getBrowserTab(command.tabId);
          return {
            kind: "get_network_logs",
            tabId: tab.id,
            url: tab.url,
            title: tab.title,
            requests: getBrowserNetworkLogs(tab.id, command.limit),
          };
        }
        case "toggle_devtools": {
          const tab = getBrowserTab(command.tabId);
          const webView = webViewRefs.current[tab.id];
          if (!webView) {
            throw new Error(`Browser tab "${tab.id}" view is not mounted yet.`);
          }
          const cdp = getBrowserCdpModule();
          if (!cdp) {
            throw new Error("In-app DevTools (Eruda) requires the native Android build.");
          }
          const erudaSource = await cdp.getErudaBundle();
          const nextVisible = command.show ?? !tab.devtoolsOpen;
          webView.injectJavaScript(buildErudaToggleScript(erudaSource, nextVisible));
          updateBrowserTab(tab.id, { devtoolsOpen: nextVisible });
          return {
            kind: "toggle_devtools",
            tabId: tab.id,
            url: tab.url,
            title: tab.title,
            visible: nextVisible,
          };
        }
        case "run_extension": {
          const tab = getBrowserTab(command.tabId);
          const extName = command.name?.trim() || "userscript";
          const result = await postCommand(tab.id, {
            kind: "runExtension",
            name: extName,
            code: command.code,
          });
          return {
            kind: "run_extension",
            tabId: tab.id,
            url: text(result.url) ?? tab.url,
            title: text(result.title) ?? tab.title,
            extension: extName,
            value: result.value ?? null,
          };
        }
        case "computer": {
          const tab = getBrowserTab(command.tabId);
          if (command.action === "screenshot") {
            const shot = await captureFullPage(tab.id, false, 1, deadline);
            if (shot.kind !== "screenshot") throw new Error("Unexpected screenshot output.");
            return {
              kind: "computer",
              tabId: tab.id,
              action: "screenshot",
              url: shot.url,
              title: shot.title,
              detail: "Captured current tab viewport.",
              screenshot: shot,
            };
          }
          if (command.action === "wait") {
            const ms = Math.min(10_000, Math.max(100, (command.duration ?? 1) * 1000));
            await delay(ms);
            const state = await finalState(tab.id).catch(() => ({ url: tab.url, title: tab.title }));
            return {
              kind: "computer",
              tabId: tab.id,
              action: "wait",
              url: text(state.url) ?? tab.url,
              title: text(state.title) ?? tab.title,
              detail: `Waited ${ms}ms.`,
            };
          }
          if (command.action === "scroll") {
            const result = await postCommand(tab.id, {
              kind: "scroll",
              direction: command.scrollDirection ?? "down",
              amount: command.scrollAmount ?? 3,
            });
            return {
              kind: "computer",
              tabId: tab.id,
              action: "scroll",
              url: text(result.url) ?? tab.url,
              title: text(result.title) ?? tab.title,
              detail: `Scrolled ${command.scrollDirection ?? "down"} at ${num(result.top, 0)}px.`,
            };
          }
          if (command.action === "scroll_to") {
            const result = await postCommand(tab.id, {
              kind: "scrollToRef",
              ref: command.ref,
            });
            return {
              kind: "computer",
              tabId: tab.id,
              action: "scroll_to",
              url: text(result.url) ?? tab.url,
              title: text(result.title) ?? tab.title,
              detail: `Scrolled ${command.ref ?? ""} into view.`,
            };
          }
          if (command.action === "type") {
            const merged = await beginMaybeNav(
              tab.id,
              command.ref,
              command.text ?? "",
              false,
            );
            return {
              kind: "computer",
              tabId: tab.id,
              action: "type",
              url: text(merged.url) ?? tab.url,
              title: text(merged.title) ?? tab.title,
              detail: `Typed into ${command.ref ?? "focused element"}.`,
            };
          }
          if (command.action === "key") {
            const result = await postCommand(tab.id, {
              kind: "key",
              text: command.text ?? "Enter",
            });
            return {
              kind: "computer",
              tabId: tab.id,
              action: "key",
              url: text(result.url) ?? tab.url,
              title: text(result.title) ?? tab.title,
              detail: `Pressed key(s): ${command.text ?? "Enter"}.`,
            };
          }
          const merged = await beginMaybeNav(
            tab.id,
            command.ref,
            undefined,
            false,
            command.coordinate,
          );
          return {
            kind: "computer",
            tabId: tab.id,
            action: command.action,
            url: text(merged.url) ?? tab.url,
            title: text(merged.title) ?? tab.title,
            detail: `Clicked ${text(merged.clicked) ?? command.ref ?? "target"}.`,
          };
        }
        case "screenshot": {
          const tab = getBrowserTab(command.tabId);
          return captureFullPage(
            tab.id,
            command.fullPage === true,
            command.maxSlices ?? BROWSER_MAX_SLICES,
            deadline,
          );
        }
      }
    },
    [beginMaybeNav, beginNav, captureFullPage, finalState, nextBootWithin, postCommand],
  );

  const runJob = useCallback(
    (job: BrowserCommandWithResult) => {
      jobRef.current = job;
      setRunning(true);

      const targetTabId =
        "tabId" in job.command && job.command.tabId
          ? job.command.tabId
          : getBrowserTab().id;
      installBridge(targetTabId);

      if (job.signal) {
        const onAbort = () => stopActive(new Error("Browser command was cancelled."));
        job.signal.addEventListener("abort", onAbort);
        abortCleanupRef.current = () =>
          job.signal?.removeEventListener("abort", onAbort);
      }

      const budget = browserCommandBudgetMs(job.command);
      const deadline = Date.now() + budget;
      guardTimerRef.current = setTimeout(() => {
        stopActive(
          job.command.kind === "navigate" ||
            job.command.kind === "open_url" ||
            job.command.kind === "reload"
            ? browserLoadTimeoutError(job.command)
            : browserCommandTimeoutError(job.command),
        );
      }, budget + BROWSER_CAPTURE_TIMEOUT_MS);

      void (async () => {
        try {
          const result = await execute(job.command, deadline);
          if (jobRef.current !== job) return;
          settle(job, { type: "resolve", result });
          finishJob();
        } catch (error) {
          if (jobRef.current !== job) return;
          stopActive(error instanceof Error ? error : new Error(String(error)));
        }
      })();
    },
    [execute, finishJob, installBridge, settle, stopActive],
  );

  useEffect(() => {
    if (running || pending.length === 0) return;
    const [next, ...rest] = pending;
    setPending(rest);
    if (next.signal?.aborted) {
      settle(next, {
        type: "reject",
        error: new Error("Browser command was cancelled."),
      });
      return;
    }
    runJob(next);
  }, [pending, runJob, running, settle]);

  useEffect(() => {
    if (!active) return;
    getBrowserCdpModule()?.setWebDebuggingEnabled(true).catch(() => {});
    const unsubCmd = subscribeBrowser((job) => {
      setPending((current) => [...current, job]);
    });
    const unsubUi = subscribeBrowserUiControl((action) => {
      const wv = webViewRefs.current[action.tabId];
      switch (action.kind) {
        case "navigate":
          navigateBySource(action.tabId, action.url);
          break;
        case "back":
          wv?.goBack();
          break;
        case "forward":
          wv?.goForward();
          break;
        case "reload":
          wv?.reload();
          break;
        case "stop":
          wv?.stopLoading();
          updateBrowserTab(action.tabId, { isLoading: false, progress: 0 });
          break;
        case "set_view_mode":
          updateBrowserTab(action.tabId, { viewMode: action.mode });
          wv?.injectJavaScript(
            `window.__nexoraAiBrowser && window.__nexoraAiBrowser.setDesktopViewport(${action.mode === "desktop"}); true;`,
          );
          wv?.reload();
          break;
        case "find_in_page":
          if (action.query.trim()) {
            wv?.injectJavaScript(
              `window.find(${JSON.stringify(action.query)}, false, false, true); true;`,
            );
          }
          break;
        case "toggle_devtools":
          void (async () => {
            try {
              const erudaSource = await getBrowserCdpModule()?.getErudaBundle();
              if (!erudaSource) return;
              const current = getBrowserTab(action.tabId).devtoolsOpen;
              const nextOpen = action.show ?? !current;
              wv?.injectJavaScript(buildErudaToggleScript(erudaSource, nextOpen));
              updateBrowserTab(action.tabId, { devtoolsOpen: nextOpen });
            } catch {
              // Ignore devtools load errors in UI toggle.
            }
          })();
          break;
        default:
          break;
      }
    });
    return () => {
      unsubCmd();
      unsubUi();
    };
  }, [active, navigateBySource]);

  useEffect(() => {
    return () => {
      const inFlight = jobRef.current;
      if (inFlight) {
        settle(inFlight, {
          type: "reject",
          error: new Error("The interactive browser was shut down."),
        });
      }
      abortCleanupRef.current?.();
      abortCleanupRef.current = null;
      clearGuardTimer();
    };
  }, [clearGuardTimer, settle]);

  const handleLoadEnd = useCallback((tabId: string) => {
    const tab = getBrowserTab(tabId);
    webViewRefs.current[tabId]?.injectJavaScript(
      "window.__nexoraAiBrowser || " + BRIDGE_SCRIPT,
    );
    if (tab.viewMode === "desktop") {
      webViewRefs.current[tabId]?.injectJavaScript(
        "window.__nexoraAiBrowser && window.__nexoraAiBrowser.setDesktopViewport(true);",
      );
    }
    updateBrowserTab(tabId, { isLoading: false });
  }, []);

  const handleMessage = useCallback(
    (tabId: string, event: WebViewMessageEvent) => {
      const message = parseBridgeMessage(event.nativeEvent.data);
      if (!message) return;
      if (message.type === "boot") {
        updateBrowserTab(tabId, {
          url: message.url,
          title: message.title,
          isLoading: false,
        });
        const waiters = [...(bootWaitersRef.current[tabId] ?? [])];
        bootWaitersRef.current[tabId]?.clear();
        for (const waiter of waiters) {
          waiter({ url: message.url, title: message.title });
        }
        return;
      }
      if (message.type === "console") {
        const list = consoleLogsRef.current[tabId] ?? [];
        const entry: BrowserConsoleEntry = {
          level: message.level,
          message: message.message,
          timestamp: Date.now(),
        };
        const updated = [...list.slice(-(MAX_CONSOLE_ENTRIES - 1)), entry];
        consoleLogsRef.current[tabId] = updated;
        pushBrowserConsoleEntry(tabId, entry);
        if (message.level === "error") {
          const tab = getBrowserTab(tabId);
          updateBrowserTab(tabId, { consoleErrors: tab.consoleErrors + 1 });
        }
        return;
      }
      if (message.type === "network") {
        pushBrowserNetworkEntry(tabId, message.entry);
        if (message.entry.error || message.entry.status >= 400 || message.entry.status === 0) {
          const tab = getBrowserTab(tabId);
          updateBrowserTab(tabId, { networkErrors: tab.networkErrors + 1 });
        }
        return;
      }
      const waiter = commandWaitersRef.current.get(message.requestId);
      if (waiter) waiter(message);
    },
    [],
  );

  const handleRenderProcessGone = useCallback(
    (tabId: string, event: { nativeEvent: { didCrash?: boolean } }) => {
      updateBrowserTab(tabId, { isLoading: false });
      stopActive(
        new Error(
          event.nativeEvent.didCrash === true
            ? "Browser command failed: the page renderer crashed."
            : "Browser command failed: the page renderer was killed.",
        ),
      );
    },
    [stopActive],
  );

  const handleWebViewError = useCallback(
    (tabId: string) => {
      const tab = getBrowserTab(tabId);
      updateBrowserTab(tabId, {
        isLoading: false,
        networkErrors: tab.networkErrors + 1,
      });
      stopActive(
        new Error(
          "Browser command failed: the page could not load. Check the URL and try fetchPage for the raw text.",
        ),
      );
    },
    [stopActive],
  );

  if (!active) return null;

  const isVisible =
    viewport.visible && viewport.width > 0 && viewport.height > 0;
  const activeTab = getBrowserTab(tabSnapshot.activeTabId);

  return (
    <View
      pointerEvents={
        !isVisible ? "none" : activeTab.lockedByAgent ? "none" : "box-none"
      }
      style={
        isVisible
          ? {
              backgroundColor: "#ffffff",
              height: viewport.height,
              left: viewport.left,
              opacity: 1,
              position: "absolute",
              top: viewport.top,
              width: viewport.width,
              zIndex: 20,
              elevation: 20,
              overflow: "hidden",
              borderRadius: 16,
            }
          : {
              backgroundColor: "#ffffff",
              height: VIEWPORT_HEIGHT,
              left: 0,
              opacity: 0.01,
              position: "absolute",
              top: 0,
              width: VIEWPORT_WIDTH,
              zIndex: -1,
            }
      }
    >
      {tabSnapshot.tabs.map((tab) => {
        const isCurrent = tab.id === tabSnapshot.activeTabId;
        const desktop = tab.viewMode === "desktop";
        return (
          <View
            key={tab.id}
            collapsable={false}
            onLayout={(event) => {
              const { width, height } = event.nativeEvent.layout;
              hostSizesRef.current[tab.id] = { width, height };
            }}
            pointerEvents={
              isVisible && isCurrent && !tab.lockedByAgent ? "auto" : "none"
            }
            ref={(el) => {
              captureHostRefs.current[tab.id] = el;
            }}
            style={{
              bottom: 0,
              left: 0,
              opacity: isCurrent ? 1 : 0,
              position: "absolute",
              right: 0,
              top: 0,
              zIndex: isCurrent ? 2 : 0,
            }}
          >
            <WebView
              ref={(el) => {
                webViewRefs.current[tab.id] = el;
              }}
              allowsFullscreenVideo={true}
              allowsInlineMediaPlayback={true}
              domStorageEnabled={true}
              injectedJavaScript={BRIDGE_SCRIPT}
              javaScriptCanOpenWindowsAutomatically={true}
              javaScriptEnabled={true}
              mixedContentMode="compatibility"
              onError={() => handleWebViewError(tab.id)}
              onLoadEnd={() => handleLoadEnd(tab.id)}
              onLoadProgress={({ nativeEvent }) => {
                updateBrowserTab(tab.id, { progress: nativeEvent.progress });
              }}
              onLoadStart={() =>
                updateBrowserTab(tab.id, { isLoading: true, progress: 0.1 })
              }
              onMessage={(event) => handleMessage(tab.id, event)}
              onNavigationStateChange={(navState) => {
                const currentTab = getBrowserTab(tab.id);
                const navUrl = navState.url || "";
                if (navUrl === "about:blank" && isNewTabUrl(currentTab.url)) {
                  updateBrowserTab(tab.id, {
                    isLoading: false,
                    progress: 0,
                    canGoBack: navState.canGoBack,
                    canGoForward: navState.canGoForward,
                  });
                  return;
                }
                if (navUrl && /^https?:\/\//i.test(navUrl)) {
                  recordBrowserHistory(navUrl, navState.title);
                }
                updateBrowserTab(tab.id, {
                  url: navUrl || currentTab.url,
                  title: navState.title || currentTab.title,
                  canGoBack: navState.canGoBack,
                  canGoForward: navState.canGoForward,
                  isLoading: navState.loading,
                  progress: navState.loading ? currentTab.progress : 1,
                });
              }}
              onOpenWindow={(syntheticEvent) => {
                const targetUrl = syntheticEvent.nativeEvent?.targetUrl;
                if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
                  createBrowserTab({
                    url: targetUrl,
                    viewMode: tab.viewMode,
                    activate: true,
                  });
                }
              }}
              onRenderProcessGone={(event) =>
                handleRenderProcessGone(tab.id, event)
              }
              originWhitelist={["http://*", "https://*", "about:*"]}
              setSupportMultipleWindows={true}
              sharedCookiesEnabled={true}
              source={{ uri: initialUrls[tab.id] ?? resolveWebViewSourceUri(tab.url) }}
              style={{ backgroundColor: "#ffffff", flex: 1 }}
              thirdPartyCookiesEnabled={true}
              userAgent={desktop ? DESKTOP_USER_AGENT : MOBILE_USER_AGENT}
            />
          </View>
        );
      })}
    </View>
  );
}

function resolveNavCommand(command: BrowserCommand): Record<string, unknown> {
  if (command.kind === "navigate") return { kind: "navigate", url: command.url };
  if (command.kind === "reload") return { kind: "reload" };
  return { kind: "back" };
}

function captureOptions(size: { width: number; height: number }) {
  const base = {
    format: "png" as const,
    quality: 1,
    result: "tmpfile" as const,
  };
  const pixelWidth = Math.round(size.width * PixelRatio.get());
  const pixelHeight = Math.round(size.height * PixelRatio.get());
  if (pixelWidth <= 0 || pixelHeight <= 0 || pixelWidth <= MAX_CAPTURE_WIDTH_PX) {
    return base;
  }
  const scale = MAX_CAPTURE_WIDTH_PX / pixelWidth;
  return {
    ...base,
    width: Math.round(pixelWidth * scale),
    height: Math.round(pixelHeight * scale),
  };
}
