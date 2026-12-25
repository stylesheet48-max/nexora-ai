import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  BROWSER_CAPTURE_TIMEOUT_MS,
  BROWSER_COMMAND_TIMEOUT_MS,
  BROWSER_MAX_SLICES,
  BROWSER_PAGE_LOAD_TIMEOUT_MS,
  DEFAULT_NEW_TAB_URL,
  browserCommandBudgetMs,
  browserCommandTimeoutError,
  browserLoadTimeoutError,
  clearBrowserHistory,
  clearBrowserTabLogs,
  closeBrowserTab,
  createBrowserTab,
  dispatchBrowserUiControl,
  getBrowserBookmarks,
  getBrowserConsoleLogs,
  getBrowserHistory,
  getBrowserNetworkLogs,
  getBrowserTab,
  getBrowserTabSnapshot,
  hasBrowserHost,
  isNewTabUrl,
  pushBrowserConsoleEntry,
  pushBrowserNetworkEntry,
  recordBrowserHistory,
  requestBrowserCommand,
  resetBrowserTabsForTests,
  setBrowserLockState,
  subscribeBrowser,
  subscribeBrowserUiControl,
  switchBrowserTab,
  toggleBrowserBookmark,
  updateBrowserTab,
  type BrowserCommandWithResult,
} from "@/modules/preview/browser-session";

describe("browser session queue", () => {
  it("rejects when no host is registered", async () => {
    expect(hasBrowserHost()).toBe(false);
    await expect(
      requestBrowserCommand({ command: { kind: "navigate", url: "https://example.com" } }),
    ).rejects.toThrow(/only available on Android/);
  });

  it("rejects immediately when the signal is already aborted", async () => {
    const unsubscribe = subscribeBrowser(() => {});
    const controller = new AbortController();
    controller.abort();

    await expect(
      requestBrowserCommand({
        command: { kind: "read" },
        signal: controller.signal,
      }),
    ).rejects.toThrow(/cancelled/);

    unsubscribe();
  });

  it("hands the command to a subscriber and resolves with its result", async () => {
    const listener = vi.fn((job: BrowserCommandWithResult) => {
      job.resolve({ kind: "read", url: "https://example.com", title: "Example", text: "hi", links: [] });
    });
    const unsubscribe = subscribeBrowser(listener);

    const result = await requestBrowserCommand({ command: { kind: "read" } });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      kind: "read",
      url: "https://example.com",
      title: "Example",
      text: "hi",
      links: [],
    });

    unsubscribe();
  });

  it("stops notifying unsubscribed listeners", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeBrowser(listener);
    unsubscribe();

    await expect(requestBrowserCommand({ command: { kind: "read" } })).rejects.toThrow(
      /only available on Android/,
    );
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("browser command budget", () => {
  it("gives a full-page screenshot room for every capture", () => {
    const budget = browserCommandBudgetMs({
      kind: "screenshot",
      fullPage: true,
      maxSlices: 4,
    });
    // One overview plus four slices, each with its own capture allowance.
    expect(budget).toBe(
      BROWSER_COMMAND_TIMEOUT_MS + BROWSER_CAPTURE_TIMEOUT_MS * 5,
    );
  });

  it("caps the full-page budget at the maximum slice count", () => {
    const budget = browserCommandBudgetMs({
      kind: "screenshot",
      fullPage: true,
      maxSlices: BROWSER_MAX_SLICES * 4,
    });
    expect(budget).toBe(
      BROWSER_COMMAND_TIMEOUT_MS +
        BROWSER_CAPTURE_TIMEOUT_MS * (BROWSER_MAX_SLICES + 1),
    );
  });

  it("keeps a viewport screenshot on the single-command budget", () => {
    expect(
      browserCommandBudgetMs({ kind: "screenshot", fullPage: false }),
    ).toBe(BROWSER_COMMAND_TIMEOUT_MS);
  });

  it("gives page loads the load budget", () => {
    expect(browserCommandBudgetMs({ kind: "navigate", url: "https://x" })).toBe(
      BROWSER_PAGE_LOAD_TIMEOUT_MS,
    );
  });

  it("reports the real budget in the timeout message", () => {
    const command = { kind: "screenshot", fullPage: true, maxSlices: 4 } as const;
    const seconds = Math.round(browserCommandBudgetMs(command) / 1000);
    expect(browserCommandTimeoutError(command).message).toContain(
      `timed out after ${seconds}s`,
    );
    expect(browserCommandTimeoutError(command).message).toContain(
      "full-page screenshot",
    );
  });

  it("reports the load budget in the navigation timeout message", () => {
    const command = { kind: "navigate", url: "https://x" } as const;
    expect(browserLoadTimeoutError(command).message).toContain(
      `timed out after ${Math.round(BROWSER_PAGE_LOAD_TIMEOUT_MS / 1000)}s`,
    );
  });
});

describe("browser multi-tab store", () => {
  beforeEach(() => {
    resetBrowserTabsForTests();
  });

  it("creates, switches, and closes tabs while keeping at least one tab", () => {
    expect(getBrowserTabSnapshot().tabs).toHaveLength(1);
    const tab2 = createBrowserTab({
      url: "https://example.com",
      viewMode: "desktop",
      activate: true,
    });
    expect(tab2.id).toBe("tab-2");
    expect(getBrowserTabSnapshot().activeTabId).toBe("tab-2");

    switchBrowserTab("tab-1");
    expect(getBrowserTabSnapshot().activeTabId).toBe("tab-1");

    const closed = closeBrowserTab("tab-1");
    expect(closed.activeTabId).toBe("tab-2");

    const lastClosed = closeBrowserTab("tab-2");
    expect(lastClosed.tabs).toHaveLength(1);
    expect(lastClosed.tabs[0].url).toBe("about:blank");
  });

  it("tracks agent locks and metadata updates per tab", () => {
    const tab2 = createBrowserTab({ url: "https://github.com", activate: true });
    setBrowserLockState(true, "tab-1");
    setBrowserLockState(true, tab2.id);
    expect(getBrowserTab("tab-1").lockedByAgent).toBe(true);
    expect(getBrowserTab(tab2.id).lockedByAgent).toBe(true);

    setBrowserLockState(false);
    expect(getBrowserTab("tab-1").lockedByAgent).toBe(false);
    expect(getBrowserTab(tab2.id).lockedByAgent).toBe(false);

    updateBrowserTab("tab-1", { title: "NEXORA AI", consoleErrors: 3 });
    expect(getBrowserTab("tab-1").title).toBe("NEXORA AI");
    expect(getBrowserTab("tab-1").consoleErrors).toBe(3);

    pushBrowserConsoleEntry("tab-1", {
      level: "error",
      message: "Boom",
      timestamp: 1000,
    });
    pushBrowserNetworkEntry("tab-1", {
      method: "GET",
      url: "https://example.com/api",
      status: 500,
      durationMs: 42,
      error: "HTTP 500",
      timestamp: 1001,
    });
    expect(getBrowserConsoleLogs("tab-1")).toHaveLength(1);
    expect(getBrowserNetworkLogs("tab-1")).toHaveLength(1);

    clearBrowserTabLogs("tab-1");
    expect(getBrowserConsoleLogs("tab-1")).toHaveLength(0);
    expect(getBrowserNetworkLogs("tab-1")).toHaveLength(0);
    expect(getBrowserTab("tab-1").consoleErrors).toBe(0);
  });

  it("opens new tabs on Chrome start page and tracks bookmarks, history, and direct UI controls", () => {
    expect(DEFAULT_NEW_TAB_URL).toBe("nexora://newtab");
    expect(isNewTabUrl(DEFAULT_NEW_TAB_URL)).toBe(true);
    expect(isNewTabUrl("about:blank")).toBe(true);
    expect(isNewTabUrl("https://www.google.com")).toBe(false);

    const added = toggleBrowserBookmark("https://example.org/docs", "Docs");
    expect(added).toBe(true);
    expect(getBrowserBookmarks().some((b) => b.url === "https://example.org/docs")).toBe(
      true,
    );

    recordBrowserHistory("https://example.org/docs", "Docs");
    expect(getBrowserHistory()).toHaveLength(1);
    clearBrowserHistory();
    expect(getBrowserHistory()).toHaveLength(0);

    const uiSpy = vi.fn();
    const unsub = subscribeBrowserUiControl(uiSpy);
    expect(
      dispatchBrowserUiControl({
        kind: "navigate",
        tabId: "tab-1",
        url: "https://www.google.com",
      }),
    ).toBe(true);
    expect(uiSpy).toHaveBeenCalledWith({
      kind: "navigate",
      tabId: "tab-1",
      url: "https://www.google.com",
    });
    unsub();
  });
});
