/**
 * Multi-tab interactive browser state & command queue.
 *
 * Pure TypeScript (no `react-native` imports) so it can be unit-tested in Node.
 * Both the user-facing Chrome-style Browser screen (`src/app/(root)/browser.tsx`)
 * and the persistent WebView host (`src/components/ui/browser-host.tsx`) share
 * this store, so navigation, tabs, cookies, logins, and agent actions happen
 * on the exact same live browser tabs.
 */

export type BrowserViewMode = "mobile" | "desktop";

export type BrowserConsoleEntry = {
  level: "log" | "warn" | "error";
  message: string;
  timestamp: number;
};

export type BrowserNetworkEntry = {
  method: string;
  url: string;
  status: number;
  durationMs: number;
  error: string | null;
  timestamp: number;
};

export type BrowserTab = {
  id: string;
  url: string;
  title: string | null;
  viewMode: BrowserViewMode;
  isLoading: boolean;
  progress: number;
  canGoBack: boolean;
  canGoForward: boolean;
  lockedByAgent: boolean;
  devtoolsOpen: boolean;
  consoleErrors: number;
  networkErrors: number;
  createdAt: number;
};

export type BrowserBookmark = {
  id: string;
  title: string;
  url: string;
  createdAt: number;
};

export type BrowserHistoryEntry = {
  url: string;
  title: string | null;
  visitedAt: number;
};

export type BrowserUiControlAction =
  | { kind: "navigate"; tabId: string; url: string }
  | { kind: "back"; tabId: string }
  | { kind: "forward"; tabId: string }
  | { kind: "reload"; tabId: string }
  | { kind: "stop"; tabId: string }
  | { kind: "set_view_mode"; tabId: string; mode: BrowserViewMode }
  | { kind: "find_in_page"; tabId: string; query: string }
  | { kind: "toggle_devtools"; tabId: string; show?: boolean }
  | { kind: "run_extension"; tabId: string; name?: string; code: string };

export type BrowserViewportRect = {
  visible: boolean;
  top: number;
  left: number;
  width: number;
  height: number;
};

export type BrowserTarget = {
  /** Absolute URL of the page, post-redirects. */
  url: string;
  title: string | null;
  tabId?: string;
};

export type ReadLink = { href: string; text: string };

export type BrowserComputerAction =
  | "screenshot"
  | "left_click"
  | "double_click"
  | "type"
  | "key"
  | "scroll"
  | "scroll_to"
  | "wait";

export type BrowserCommand =
  | { kind: "navigate"; url: string; tabId?: string }
  | { kind: "open_url"; url: string; newTab?: boolean; tabId?: string; mode?: BrowserViewMode }
  | { kind: "list_tabs" }
  | { kind: "switch_tab"; tabId: string }
  | { kind: "close_tab"; tabId?: string }
  | { kind: "set_view_mode"; tabId?: string; mode: BrowserViewMode }
  | { kind: "lock"; locked: boolean; tabId?: string }
  | { kind: "back"; tabId?: string }
  | { kind: "forward"; tabId?: string }
  | { kind: "reload"; tabId?: string }
  | { kind: "scroll"; dy?: number; top?: number; tabId?: string }
  | { kind: "click"; selector: string; tabId?: string }
  | { kind: "type"; selector: string; text: string; submit?: boolean; tabId?: string }
  | { kind: "read"; tabId?: string }
  | { kind: "read_page"; tabId?: string; filter?: "all" | "interactive"; refId?: string; maxChars?: number }
  | { kind: "find"; tabId?: string; query: string }
  | { kind: "get_page_text"; tabId?: string; format?: "text" | "markdown" | "links"; maxChars?: number }
  | { kind: "form_input"; tabId?: string; ref: string; value: string | boolean }
  | { kind: "eval_js"; tabId?: string; code: string }
  | { kind: "get_console_logs"; tabId?: string; limit?: number }
  | { kind: "get_network_logs"; tabId?: string; limit?: number }
  | { kind: "toggle_devtools"; tabId?: string; show?: boolean }
  | { kind: "run_extension"; tabId?: string; name?: string; code: string }
  | {
      kind: "computer";
      tabId?: string;
      action: BrowserComputerAction;
      ref?: string;
      coordinate?: [number, number];
      text?: string;
      scrollDirection?: "up" | "down" | "left" | "right";
      scrollAmount?: number;
      duration?: number;
    }
  | { kind: "screenshot"; fullPage?: boolean; maxSlices?: number; tabId?: string };

export type BrowserCommandResult =
  | ({ kind: "navigate" } & BrowserTarget)
  | ({ kind: "open_url" } & BrowserTarget & { tab: BrowserTab })
  | { kind: "list_tabs"; tabs: BrowserTab[]; activeTabId: string }
  | { kind: "switch_tab"; activeTabId: string; tab: BrowserTab }
  | { kind: "close_tab"; closedTabId: string; activeTabId: string; tabs: BrowserTab[] }
  | ({ kind: "set_view_mode"; mode: BrowserViewMode } & BrowserTarget)
  | { kind: "lock"; locked: boolean; tabId: string | null }
  | ({ kind: "back" } & BrowserTarget)
  | ({ kind: "forward" } & BrowserTarget)
  | ({ kind: "reload" } & BrowserTarget)
  | ({ kind: "scroll"; top: number } & BrowserTarget)
  | ({ kind: "click"; heading: string | null } & BrowserTarget)
  | ({ kind: "type"; heading: string | null; submit: boolean } & BrowserTarget)
  | ({ kind: "read"; text: string; links: ReadLink[] } & BrowserTarget)
  | ({ kind: "read_page"; tree: string; refCount: number } & BrowserTarget)
  | ({ kind: "find"; matches: { ref: string; role: string; label: string; selectorHint: string }[] } & BrowserTarget)
  | ({ kind: "get_page_text"; format: "text" | "markdown" | "links"; content: string } & BrowserTarget)
  | ({ kind: "form_input"; ref: string; updated: boolean } & BrowserTarget)
  | ({ kind: "eval_js"; value: unknown } & BrowserTarget)
  | ({ kind: "get_console_logs"; logs: BrowserConsoleEntry[] } & BrowserTarget)
  | ({ kind: "get_network_logs"; requests: BrowserNetworkEntry[] } & BrowserTarget)
  | ({ kind: "toggle_devtools"; visible: boolean } & BrowserTarget)
  | ({ kind: "run_extension"; extension: string; value: unknown } & BrowserTarget)
  | ({ kind: "computer"; action: BrowserComputerAction; detail: string; screenshot?: BrowserCommandScreenshotPayload } & BrowserTarget)
  | ({
      kind: "screenshot";
      /** True when the caller asked for the whole page (slices present). */
      fullPage: boolean;
    } & BrowserCommandScreenshotPayload);

export type BrowserCommandScreenshotPayload = {
  /** Total rendered page height in CSS pixels. */
  pageHeight: number;
  /** True when the whole page never fit the slice budget. */
  truncated: boolean;
  /** Captured screens: one for a viewport shot, N top-to-bottom slices otherwise. */
  shots: { uri: string; top: number }[];
  /** Zoomed-out whole-page overview (full-page shots only). */
  overview: { uri: string; truncated: boolean } | null;
  /** Why the page is incomplete (budget ran out, slice cap hit). */
  note?: string | null;
} & BrowserTarget;

export type BrowserCommandWithResult = {
  id: string;
  command: BrowserCommand;
  signal?: AbortSignal;
  resolve: (result: BrowserCommandResult) => void;
  reject: (error: Error) => void;
};

export type BrowserTabSnapshot = {
  tabs: BrowserTab[];
  activeTabId: string;
};

type BrowserCommandListener = (job: BrowserCommandWithResult) => void;
type BrowserTabsListener = (snapshot: BrowserTabSnapshot) => void;
type BrowserViewportListener = (viewport: BrowserViewportRect) => void;
type BrowserUiControlListener = (action: BrowserUiControlAction) => void;

export const DEFAULT_NEW_TAB_URL = "nexora://newtab";
export const MAX_BROWSER_TABS = 12;

export const QUICK_DIAL_SITES: readonly { title: string; url: string }[] = [
  { title: "Google", url: "https://www.google.com" },
  { title: "YouTube", url: "https://m.youtube.com" },
  { title: "GitHub", url: "https://github.com" },
  { title: "Hugging Face", url: "https://huggingface.co" },
  { title: "DeepSeek", url: "https://chat.deepseek.com" },
  { title: "ChatGPT", url: "https://chatgpt.com" },
  { title: "Claude", url: "https://claude.ai" },
  { title: "Wikipedia", url: "https://en.wikipedia.org" },
];

export function isNewTabUrl(url: string | null | undefined): boolean {
  const clean = (url ?? "").trim().toLowerCase();
  return !clean || clean === "nexora://newtab" || clean === "about:blank";
}

let tabCounter = 1;
let jobCounter = 0;

function makeInitialTab(url = DEFAULT_NEW_TAB_URL, viewMode: BrowserViewMode = "mobile"): BrowserTab {
  return {
    id: `tab-${tabCounter++}`,
    url,
    title: url === DEFAULT_NEW_TAB_URL ? "New Tab" : null,
    viewMode,
    isLoading: false,
    progress: 0,
    canGoBack: false,
    canGoForward: false,
    lockedByAgent: false,
    devtoolsOpen: false,
    consoleErrors: 0,
    networkErrors: 0,
    createdAt: Date.now(),
  };
}

let tabsState: BrowserTab[] = [makeInitialTab()];
let activeTabIdState: string = tabsState[0].id;
let viewportState: BrowserViewportRect = {
  visible: false,
  top: 0,
  left: 0,
  width: 0,
  height: 0,
};

const listeners = new Set<BrowserCommandListener>();
const tabListeners = new Set<BrowserTabsListener>();
const viewportListeners = new Set<BrowserViewportListener>();
const uiControlListeners = new Set<BrowserUiControlListener>();

let bookmarksState: BrowserBookmark[] = [
  { id: "bm-google", title: "Google", url: "https://www.google.com", createdAt: 1 },
  { id: "bm-github", title: "GitHub", url: "https://github.com", createdAt: 2 },
  { id: "bm-youtube", title: "YouTube", url: "https://m.youtube.com", createdAt: 3 },
];
let historyState: BrowserHistoryEntry[] = [];
const MAX_HISTORY_ENTRIES = 80;

function notifyTabs() {
  const snapshot: BrowserTabSnapshot = {
    tabs: tabsState.map((tab) => ({ ...tab })),
    activeTabId: activeTabIdState,
  };
  for (const listener of [...tabListeners]) {
    listener(snapshot);
  }
}

export function getBrowserTabSnapshot(): BrowserTabSnapshot {
  return {
    tabs: tabsState.map((tab) => ({ ...tab })),
    activeTabId: activeTabIdState,
  };
}

export function getBrowserTab(tabId?: string): BrowserTab {
  const targetId = tabId?.trim() || activeTabIdState;
  return (
    tabsState.find((tab) => tab.id === targetId) ??
    tabsState.find((tab) => tab.id === activeTabIdState) ??
    tabsState[0]
  );
}

export function subscribeBrowserTabs(listener: BrowserTabsListener): () => void {
  tabListeners.add(listener);
  listener(getBrowserTabSnapshot());
  return () => {
    tabListeners.delete(listener);
  };
}

export function createBrowserTab(options?: {
  url?: string;
  viewMode?: BrowserViewMode;
  activate?: boolean;
  lockedByAgent?: boolean;
}): BrowserTab {
  const nextTab = makeInitialTab(
    options?.url?.trim() || DEFAULT_NEW_TAB_URL,
    options?.viewMode ?? "mobile",
  );
  nextTab.lockedByAgent = options?.lockedByAgent === true;

  if (tabsState.length >= MAX_BROWSER_TABS) {
    // Evict oldest unlocked non-active tab if tab limit is reached.
    const victimIndex = tabsState.findIndex(
      (tab) => tab.id !== activeTabIdState && !tab.lockedByAgent,
    );
    if (victimIndex >= 0) {
      tabsState = [
        ...tabsState.slice(0, victimIndex),
        ...tabsState.slice(victimIndex + 1),
      ];
    } else {
      tabsState = tabsState.slice(1);
    }
  }

  tabsState = [...tabsState, nextTab];
  if (options?.activate !== false) {
    activeTabIdState = nextTab.id;
  }
  notifyTabs();
  return { ...nextTab };
}

export function switchBrowserTab(tabId: string): BrowserTab {
  const found = tabsState.find((tab) => tab.id === tabId);
  if (!found) {
    throw new Error(`Browser tab "${tabId}" not found.`);
  }
  activeTabIdState = found.id;
  notifyTabs();
  return { ...found };
}

export function closeBrowserTab(tabId?: string): {
  closedTabId: string;
  activeTabId: string;
  tabs: BrowserTab[];
} {
  const target = getBrowserTab(tabId);
  consoleLogsByTab.delete(target.id);
  networkLogsByTab.delete(target.id);
  const remaining = tabsState.filter((tab) => tab.id !== target.id);
  if (remaining.length === 0) {
    const fresh = makeInitialTab("about:blank");
    tabsState = [fresh];
    activeTabIdState = fresh.id;
  } else {
    tabsState = remaining;
    if (activeTabIdState === target.id) {
      activeTabIdState = remaining[remaining.length - 1].id;
    }
  }
  notifyTabs();
  return {
    closedTabId: target.id,
    activeTabId: activeTabIdState,
    tabs: tabsState.map((tab) => ({ ...tab })),
  };
}

export function updateBrowserTab(
  tabId: string,
  patch: Partial<Omit<BrowserTab, "id" | "createdAt">>,
): BrowserTab | null {
  let updated: BrowserTab | null = null;
  tabsState = tabsState.map((tab) => {
    if (tab.id !== tabId) return tab;
    updated = { ...tab, ...patch };
    return updated;
  });
  if (updated) notifyTabs();
  return updated;
}

const MAX_LOG_ENTRIES = 120;
const consoleLogsByTab = new Map<string, BrowserConsoleEntry[]>();
const networkLogsByTab = new Map<string, BrowserNetworkEntry[]>();

export function pushBrowserConsoleEntry(tabId: string, entry: BrowserConsoleEntry) {
  const current = consoleLogsByTab.get(tabId) ?? [];
  consoleLogsByTab.set(tabId, [...current.slice(-(MAX_LOG_ENTRIES - 1)), entry]);
}

export function getBrowserConsoleLogs(tabId?: string, limit = 50): BrowserConsoleEntry[] {
  const id = getBrowserTab(tabId).id;
  const entries = consoleLogsByTab.get(id) ?? [];
  return entries.slice(-Math.max(1, Math.min(limit, MAX_LOG_ENTRIES)));
}

export function pushBrowserNetworkEntry(tabId: string, entry: BrowserNetworkEntry) {
  const current = networkLogsByTab.get(tabId) ?? [];
  networkLogsByTab.set(tabId, [...current.slice(-(MAX_LOG_ENTRIES - 1)), entry]);
}

export function getBrowserNetworkLogs(tabId?: string, limit = 50): BrowserNetworkEntry[] {
  const id = getBrowserTab(tabId).id;
  const entries = networkLogsByTab.get(id) ?? [];
  return entries.slice(-Math.max(1, Math.min(limit, MAX_LOG_ENTRIES)));
}

export function clearBrowserTabLogs(tabId: string) {
  consoleLogsByTab.delete(tabId);
  networkLogsByTab.delete(tabId);
  updateBrowserTab(tabId, { consoleErrors: 0, networkErrors: 0 });
}

export function setBrowserLockState(locked: boolean, tabId?: string): string | null {
  if (!locked && !tabId) {
    tabsState = tabsState.map((tab) =>
      tab.lockedByAgent ? { ...tab, lockedByAgent: false } : tab,
    );
    notifyTabs();
    return null;
  }
  const target = getBrowserTab(tabId);
  updateBrowserTab(target.id, { lockedByAgent: locked });
  return target.id;
}

export function resetBrowserTabsForTests() {
  tabCounter = 1;
  tabsState = [makeInitialTab()];
  activeTabIdState = tabsState[0].id;
  viewportState = { visible: false, top: 0, left: 0, width: 0, height: 0 };
  consoleLogsByTab.clear();
  networkLogsByTab.clear();
  historyState = [];
  notifyTabs();
}

export function getBrowserBookmarks(): BrowserBookmark[] {
  return bookmarksState.map((b) => ({ ...b }));
}

export function isBookmarkedUrl(url: string): boolean {
  const clean = url.trim();
  return bookmarksState.some((b) => b.url === clean);
}

export function toggleBrowserBookmark(url: string, title?: string | null): boolean {
  const clean = url.trim();
  if (!clean || isNewTabUrl(clean)) return false;
  const exists = bookmarksState.some((b) => b.url === clean);
  if (exists) {
    bookmarksState = bookmarksState.filter((b) => b.url !== clean);
    notifyTabs();
    return false;
  }
  const label = title?.trim() || clean.replace(/^https?:\/\//i, "").split("/")[0] || clean;
  bookmarksState = [
    { id: `bm-${Date.now()}`, title: label, url: clean, createdAt: Date.now() },
    ...bookmarksState,
  ];
  notifyTabs();
  return true;
}

export function recordBrowserHistory(url: string, title?: string | null) {
  const clean = url.trim();
  if (!clean || !/^https?:\/\//i.test(clean)) return;
  const deduped = historyState.filter((item) => item.url !== clean);
  historyState = [
    { url: clean, title: title?.trim() || null, visitedAt: Date.now() },
    ...deduped,
  ].slice(0, MAX_HISTORY_ENTRIES);
}

export function getBrowserHistory(limit = 30): BrowserHistoryEntry[] {
  return historyState.slice(0, Math.max(1, limit)).map((h) => ({ ...h }));
}

export function clearBrowserHistory() {
  historyState = [];
  notifyTabs();
}

export function subscribeBrowserUiControl(listener: BrowserUiControlListener): () => void {
  uiControlListeners.add(listener);
  return () => {
    uiControlListeners.delete(listener);
  };
}

export function dispatchBrowserUiControl(action: BrowserUiControlAction): boolean {
  if (uiControlListeners.size === 0) return false;
  for (const listener of [...uiControlListeners]) {
    listener(action);
  }
  return true;
}

export function getBrowserViewport(): BrowserViewportRect {
  return { ...viewportState };
}

export function setBrowserViewport(next: BrowserViewportRect) {
  if (
    viewportState.visible === next.visible &&
    viewportState.top === next.top &&
    viewportState.left === next.left &&
    viewportState.width === next.width &&
    viewportState.height === next.height
  ) {
    return;
  }
  viewportState = { ...next };
  for (const listener of [...viewportListeners]) {
    listener(viewportState);
  }
}

export function subscribeBrowserViewport(
  listener: BrowserViewportListener,
): () => void {
  viewportListeners.add(listener);
  listener(getBrowserViewport());
  return () => {
    viewportListeners.delete(listener);
  };
}

/** Registers the host that performs browser commands. Returns an unsubscribe. */
export function subscribeBrowser(listener: BrowserCommandListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True when a mounted host can service browser commands on this platform. */
export function hasBrowserHost(): boolean {
  return listeners.size > 0;
}

/**
 * Enqueues one command against the persistent session; the host runs commands
 * one at a time in order, so a sequence from the tool keeps its semantics.
 */
export function requestBrowserCommand(options: {
  command: BrowserCommand;
  signal?: AbortSignal;
}): Promise<BrowserCommandResult> {
  const { command, signal } = options;
  if (signal?.aborted) {
    return Promise.reject(new Error("Browser command was cancelled."));
  }
  if (!hasBrowserHost()) {
    return Promise.reject(
      new Error("The interactive browser is only available on Android builds."),
    );
  }
  return new Promise<BrowserCommandResult>((resolve, reject) => {
    const job: BrowserCommandWithResult = {
      id: `browser-command-${++jobCounter}`,
      command,
      signal,
      resolve,
      reject,
    };
    for (const listener of [...listeners]) {
      listener(job);
    }
  });
}

/**
 * Time the host allows ONE page load (navigate/reload/back) to announce
 * itself. Long enough for slow public pages; short enough that a dead URL
 * fails inside the run instead of hanging it.
 */
export const BROWSER_PAGE_LOAD_TIMEOUT_MS = 45_000;

/** Time bound for one in-page command (scroll/click/type/read/screenshot). */
export const BROWSER_COMMAND_TIMEOUT_MS = 30_000;

/**
 * Time one capture may take. A capture rasterizes the viewport in software
 * and encodes it to PNG, so it is by far the most expensive step of a
 * screenshot command — the budget has to be sized around it.
 */
export const BROWSER_CAPTURE_TIMEOUT_MS = 8_000;

/** Back button on single-page apps never fires a new load; cap the settle. */
export const BROWSER_HISTORY_SETTLE_MS = 1_500;

/** Functional wait after a command for late paint (not a watchdog). */
export const BROWSER_SETTLE_MS = 1_200;

/** Uppercase bound of slices one screenshot command may take. */
export const BROWSER_MAX_SLICES = 8;

/**
 * How long the host waits for a command before failing it. A full-page
 * screenshot is one overview plus N slices, and every slice rasterizes and
 * encodes a whole viewport, so the budget scales with the slice count
 * instead of pretending the command is a single fast step.
 */
export function browserCommandBudgetMs(command: BrowserCommand): number {
  if (
    command.kind === "navigate" ||
    command.kind === "open_url" ||
    command.kind === "reload" ||
    command.kind === "back" ||
    command.kind === "forward"
  ) {
    return BROWSER_PAGE_LOAD_TIMEOUT_MS;
  }
  if (
    (command.kind === "screenshot" && command.fullPage) ||
    (command.kind === "computer" && command.action === "screenshot")
  ) {
    const slices =
      command.kind === "screenshot"
        ? Math.min(command.maxSlices ?? BROWSER_MAX_SLICES, BROWSER_MAX_SLICES)
        : 1;
    // One overview plus every slice, each with its own capture allowance.
    return (
      BROWSER_COMMAND_TIMEOUT_MS + BROWSER_CAPTURE_TIMEOUT_MS * (slices + 1)
    );
  }
  return BROWSER_COMMAND_TIMEOUT_MS;
}

/** Fallback heading for click/type results when no heading was found. */
export function describeCommandDetails(command: BrowserCommand): string {
  switch (command.kind) {
    case "navigate":
    case "open_url":
      return command.url;
    case "click":
      return `click ${command.selector}`;
    case "type":
      return `type into ${command.selector}`;
    case "find":
      return `find ${command.query}`;
    case "computer":
      return `computer ${command.action}`;
    case "screenshot":
      return command.fullPage ? "full-page screenshot" : "viewport screenshot";
    default:
      return command.kind;
  }
}

/** The page never announced itself after a navigation command. */
export function browserLoadTimeoutError(command: BrowserCommand): Error {
  return new Error(
    `Browser navigation timed out after ${Math.round(browserCommandBudgetMs(command) / 1000)}s ` +
      `(${describeCommandDetails(command)}). The page may be unreachable or too slow — try again later or use fetchPage for its raw text.`,
  );
}

/** The page loaded but never answered the command. */
export function browserCommandTimeoutError(command: BrowserCommand): Error {
  return new Error(
    `Browser command timed out after ${Math.round(browserCommandBudgetMs(command) / 1000)}s ` +
      `(${describeCommandDetails(command)}). The page may be busy, or the selector matched nothing — try text= with the visible label or read the page first.`,
  );
}
