import { useFocusEffect, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { getBrowserCdpModule, type BrowserCdpServerStatus } from "browser-cdp";
import {
  Bookmark,
  Bug,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  History,
  Home,
  Lock,
  Monitor,
  MoreVertical,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Share2,
  Smartphone,
  Star,
  Trash2,
  Unlock,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
} from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NetworkInspectorModal } from "@/components/ui/network-inspector-modal";
import { useTheme } from "@/hooks/use-theme";
import {
  DEFAULT_NEW_TAB_URL,
  QUICK_DIAL_SITES,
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
  hasBrowserHost,
  isBookmarkedUrl,
  isNewTabUrl,
  requestBrowserCommand,
  setBrowserLockState,
  setBrowserViewport,
  subscribeBrowserTabs,
  switchBrowserTab,
  toggleBrowserBookmark,
} from "@/modules/preview/browser-session";

function normalizeBrowserInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_NEW_TAB_URL;
  if (/^(https?|nexora|about):\/\//i.test(trimmed)) return trimmed;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(trimmed)) return `http://${trimmed}`;
  if (trimmed.includes(".") && !trimmed.includes(" ")) {
    return `https://${trimmed}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

export default function InAppBrowserScreen() {
  const router = useRouter();
  const theme = useTheme();
  const viewportRef = useRef<View>(null);

  const [tabSnapshot, setTabSnapshot] = useState(() => ({
    tabs: [getBrowserTab()],
    activeTabId: getBrowserTab().id,
  }));
  const activeTab =
    tabSnapshot.tabs.find((t) => t.id === tabSnapshot.activeTabId) ??
    tabSnapshot.tabs[0];

  const [urlInput, setUrlInput] = useState(
    isNewTabUrl(activeTab?.url) ? "" : (activeTab?.url ?? ""),
  );
  const [startSearch, setStartSearch] = useState("");
  const [tabSwitcherOpen, setTabSwitcherOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [networkModalOpen, setNetworkModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [bookmarksTab, setBookmarksTab] = useState<"bookmarks" | "history">("bookmarks");
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [inspectorTab, setInspectorTab] = useState<"cdp" | "console" | "network" | "ext">(
    "cdp",
  );
  const [cdpStatus, setCdpStatus] = useState<BrowserCdpServerStatus>({
    running: false,
    port: null,
    httpUrl: null,
    wsUrl: null,
    targetCount: 0,
  });
  const [cdpBusy, setCdpBusy] = useState(false);
  const [extensionCode, setExtensionCode] = useState(
    "return { title: document.title, links: document.querySelectorAll('a').length };",
  );
  const [extensionOutput, setExtensionOutput] = useState<string | null>(null);
  const [copiedBanner, setCopiedBanner] = useState<string | null>(null);
  const [focused, setFocused] = useState(true);
  const [rect, setRect] = useState({ top: 0, left: 0, width: 0, height: 0 });

  const isNewTabHome = isNewTabUrl(activeTab?.url);
  const bookmarked = Boolean(activeTab?.url && isBookmarkedUrl(activeTab.url));

  useEffect(() => {
    return subscribeBrowserTabs((snap) => {
      setTabSnapshot(snap);
    });
  }, []);

  useEffect(() => {
    setUrlInput(isNewTabUrl(activeTab?.url) ? "" : (activeTab?.url ?? ""));
  }, [activeTab?.id, activeTab?.url]);

  const measureViewport = useCallback(() => {
    viewportRef.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        setRect({ top: y, left: x, width, height });
      }
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      const timer = setTimeout(measureViewport, 60);
      return () => {
        clearTimeout(timer);
        setFocused(false);
        setBrowserViewport({ visible: false, top: 0, left: 0, width: 0, height: 0 });
      };
    }, [measureViewport]),
  );

  useEffect(() => {
    setBrowserViewport({
      visible:
        focused &&
        !isNewTabHome &&
        !tabSwitcherOpen &&
        !inspectorOpen &&
        !networkModalOpen &&
        !menuOpen &&
        !bookmarksOpen &&
        rect.width > 0 &&
        rect.height > 0,
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [
    bookmarksOpen,
    focused,
    inspectorOpen,
    isNewTabHome,
    menuOpen,
    networkModalOpen,
    rect,
    tabSwitcherOpen,
  ]);

  const refreshCdpStatus = useCallback(async () => {
    const cdp = getBrowserCdpModule();
    if (!cdp) return;
    try {
      setCdpStatus(await cdp.getStatus());
    } catch {
      // Ignore CDP probe failures outside Android native runtime.
    }
  }, []);

  useEffect(() => {
    if (!inspectorOpen) return;
    void refreshCdpStatus();
  }, [inspectorOpen, refreshCdpStatus]);

  const runOnActive = useCallback(
    async (
      command:
        | { kind: "navigate"; url: string }
        | { kind: "back" }
        | { kind: "forward" }
        | { kind: "reload" }
        | { kind: "toggle_devtools"; show?: boolean }
        | { kind: "run_extension"; name?: string; code: string }
        | { kind: "set_view_mode"; mode: "mobile" | "desktop" },
    ) => {
      if (!hasBrowserHost() || !activeTab) return null;
      try {
        return await requestBrowserCommand({
          command: { ...command, tabId: activeTab.id },
        });
      } catch (err) {
        console.error(err);
        return null;
      }
    },
    [activeTab],
  );

  const toggleCdpServer = async () => {
    const cdp = getBrowserCdpModule();
    if (!cdp) return;
    setCdpBusy(true);
    try {
      if (cdpStatus.running) {
        await cdp.stopServer();
      } else {
        await cdp.startServer(9222);
      }
      await refreshCdpStatus();
    } finally {
      setCdpBusy(false);
    }
  };

  const copyText = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value);
    setCopiedBanner(label);
    setTimeout(() => setCopiedBanner(null), 1800);
  };

  const runUserscript = async () => {
    const trimmed = extensionCode.trim();
    if (!trimmed) return;
    const res = await runOnActive({
      kind: "run_extension",
      name: "browser-userscript",
      code: trimmed,
    });
    setExtensionOutput(
      res ? JSON.stringify(res, null, 2) : "Failed to run extension script on active tab.",
    );
  };

  const navigateTo = useCallback(
    (rawUrl: string) => {
      if (!activeTab) return;
      const nextUrl = normalizeBrowserInput(rawUrl);
      setUrlInput(isNewTabUrl(nextUrl) ? "" : nextUrl);
      if (
        dispatchBrowserUiControl({
          kind: "navigate",
          tabId: activeTab.id,
          url: nextUrl,
        })
      ) {
        return;
      }
      void runOnActive({ kind: "navigate", url: nextUrl });
    },
    [activeTab, runOnActive],
  );

  const handleNavigate = () => {
    navigateTo(urlInput);
  };

  const handleClearSiteData = () => {
    Alert.alert(
      "Clear Cookies & Site Data?",
      "This signs out of websites and clears browsing cookies, local storage, and history.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: () => {
            void getBrowserCdpModule()?.clearSiteData();
            clearBrowserHistory();
            if (activeTab) clearBrowserTabLogs(activeTab.id);
            setMenuOpen(false);
          },
        },
      ],
    );
  };

  const isDesktop = activeTab?.viewMode === "desktop";
  const bookmarks = getBrowserBookmarks();
  const historyList = getBrowserHistory(30);

  return (
    <Container
      contentClassName="flex-1 gap-sp-2 !px-3 py-sp-2"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center gap-1.5">
        <Button
          accessibilityLabel="Back to chat"
          leftIcon={<ChevronLeft color={theme.text} size={18} />}
          onPress={() => router.back()}
          size="icon-xs"
          variant="ghost"
        />
        <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            className="h-10 flex-1"
            keyboardType="url"
            onChangeText={setUrlInput}
            onSubmitEditing={handleNavigate}
            placeholder="Search Google or type URL…"
            returnKeyType="go"
            selectTextOnFocus
            value={urlInput}
          />
          <Button
            accessibilityLabel="Open URL"
            leftIcon={<Globe color={theme.background} size={15} />}
            onPress={handleNavigate}
            size="sm"
          >
            Go
          </Button>
        </View>
        {!isNewTabHome && activeTab ? (
          <Button
            accessibilityLabel={bookmarked ? "Remove bookmark" : "Bookmark page"}
            leftIcon={
              <Star
                color={bookmarked ? theme.accent : theme.text}
                fill={bookmarked ? theme.accent : "transparent"}
                size={16}
              />
            }
            onPress={() => {
              toggleBrowserBookmark(activeTab.url, activeTab.title);
            }}
            size="icon-xs"
            variant="ghost"
          />
        ) : null}
        <Pressable
          accessibilityLabel={`Switch tabs (${tabSnapshot.tabs.length} open)`}
          accessibilityRole="button"
          className="h-9 min-w-9 items-center justify-center rounded-xl border border-border bg-card px-2 dark:border-border-dark dark:bg-card-dark"
          onPress={() => setTabSwitcherOpen(true)}
        >
          <Text className="font-mono text-xs font-semibold text-foreground dark:text-foreground-dark">
            {tabSnapshot.tabs.length}
          </Text>
        </Pressable>
        <Button
          accessibilityLabel="Browser menu"
          leftIcon={<MoreVertical color={theme.text} size={16} />}
          onPress={() => setMenuOpen(true)}
          size="icon-xs"
          variant="ghost"
        />
      </View>

      {activeTab?.isLoading ? (
        <View className="h-0.5 w-full overflow-hidden rounded-full bg-border dark:bg-border-dark">
          <View
            style={{
              height: "100%",
              width: `${Math.max(12, Math.min(100, Math.round((activeTab.progress || 0.2) * 100)))}%`,
              backgroundColor: theme.accent,
            }}
          />
        </View>
      ) : null}

      <View className="flex-row items-center justify-between gap-sp-2 px-1">
        <View className="flex-row items-center gap-sp-1">
          <Button
            accessibilityLabel="Browser back"
            disabled={!activeTab?.canGoBack}
            leftIcon={<ChevronLeft color={theme.text} size={16} />}
            onPress={() => {
              if (!activeTab) return;
              if (!dispatchBrowserUiControl({ kind: "back", tabId: activeTab.id })) {
                void runOnActive({ kind: "back" });
              }
            }}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel="Browser forward"
            disabled={!activeTab?.canGoForward}
            leftIcon={<ChevronRight color={theme.text} size={16} />}
            onPress={() => {
              if (!activeTab) return;
              if (!dispatchBrowserUiControl({ kind: "forward", tabId: activeTab.id })) {
                void runOnActive({ kind: "forward" });
              }
            }}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel={activeTab?.isLoading ? "Stop loading" : "Reload page"}
            leftIcon={
              activeTab?.isLoading ? (
                <X color={theme.text} size={15} />
              ) : (
                <RefreshCw color={theme.text} size={15} />
              )
            }
            onPress={() => {
              if (!activeTab) return;
              if (activeTab.isLoading) {
                dispatchBrowserUiControl({ kind: "stop", tabId: activeTab.id });
              } else if (
                !dispatchBrowserUiControl({ kind: "reload", tabId: activeTab.id })
              ) {
                void runOnActive({ kind: "reload" });
              }
            }}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel="Home / Start Page"
            leftIcon={<Home color={theme.text} size={15} />}
            onPress={() => navigateTo(DEFAULT_NEW_TAB_URL)}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel="New tab"
            leftIcon={<Plus color={theme.text} size={16} />}
            onPress={() => {
              createBrowserTab({ url: DEFAULT_NEW_TAB_URL, activate: true });
            }}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel={
              isDesktop ? "Switch to mobile view" : "Switch to desktop view"
            }
            leftIcon={
              isDesktop ? (
                <Monitor color={theme.accent} size={15} />
              ) : (
                <Smartphone color={theme.text} size={15} />
              )
            }
            onPress={() => {
              if (!activeTab) return;
              const nextMode = isDesktop ? "mobile" : "desktop";
              if (
                !dispatchBrowserUiControl({
                  kind: "set_view_mode",
                  tabId: activeTab.id,
                  mode: nextMode,
                })
              ) {
                void runOnActive({ kind: "set_view_mode", mode: nextMode });
              }
            }}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel={
              activeTab?.devtoolsOpen ? "Hide Eruda DevTools" : "Show Eruda DevTools"
            }
            leftIcon={
              <Code2
                color={activeTab?.devtoolsOpen ? theme.accent : theme.text}
                size={15}
              />
            }
            onPress={() => {
              if (!activeTab) return;
              if (
                !dispatchBrowserUiControl({
                  kind: "toggle_devtools",
                  tabId: activeTab.id,
                })
              ) {
                void runOnActive({ kind: "toggle_devtools" });
              }
            }}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel="Open Browser Inspector and CDP"
            leftIcon={
              <Bug
                color={
                  (activeTab?.consoleErrors ?? 0) + (activeTab?.networkErrors ?? 0) > 0
                    ? theme.accent
                    : theme.text
                }
                size={15}
              />
            }
            onPress={() => setInspectorOpen(true)}
            size="icon-xs"
            variant="ghost"
          />
        </View>

        <Button
          leftIcon={<Server color={theme.text} size={14} />}
          onPress={() => router.push("/settings/integrations?phoneTools=1")}
          size="sm"
          variant="outline"
        >
          MCP
        </Button>
      </View>

      {findBarOpen && !isNewTabHome ? (
        <View className="flex-row items-center gap-1.5 rounded-xl border border-border bg-card px-2 py-1.5 dark:border-border-dark dark:bg-card-dark">
          <Search color={theme.textSecondary} size={15} />
          <Input
            autoCapitalize="none"
            className="h-8 flex-1"
            onChangeText={setFindQuery}
            onSubmitEditing={() => {
              if (activeTab) {
                dispatchBrowserUiControl({
                  kind: "find_in_page",
                  tabId: activeTab.id,
                  query: findQuery,
                });
              }
            }}
            placeholder="Find in page…"
            returnKeyType="search"
            value={findQuery}
          />
          <Button
            onPress={() => {
              if (activeTab) {
                dispatchBrowserUiControl({
                  kind: "find_in_page",
                  tabId: activeTab.id,
                  query: findQuery,
                });
              }
            }}
            size="sm"
            variant="outline"
          >
            Next
          </Button>
          <Button
            leftIcon={<X color={theme.text} size={14} />}
            onPress={() => setFindBarOpen(false)}
            size="icon-xs"
            variant="ghost"
          />
        </View>
      ) : null}

      {activeTab?.lockedByAgent ? (
        <View className="flex-row items-center justify-between rounded-xl border border-border bg-card px-3 py-2 dark:border-border-dark dark:bg-card-dark">
          <View className="flex-row items-center gap-2">
            <Lock color={theme.accent} size={14} />
            <Text className="font-sans text-xs text-foreground dark:text-foreground-dark">
              Controlled by Agent (OpenCode / Antigravity / Codex)
            </Text>
          </View>
          <Button
            leftIcon={<Unlock color={theme.text} size={13} />}
            onPress={() => setBrowserLockState(false, activeTab.id)}
            size="sm"
            variant="outline"
          >
            Unlock
          </Button>
        </View>
      ) : null}

      <View
        ref={viewportRef}
        className="flex-1 overflow-hidden rounded-2xl border border-border bg-card/40 dark:border-border-dark dark:bg-card-dark/40"
        onLayout={measureViewport}
      >
        {isNewTabHome ? (
          <ScrollView contentContainerClassName="gap-sp-4 p-sp-4">
            <View className="gap-2 rounded-2xl border border-border bg-card/90 p-sp-4 dark:border-border-dark dark:bg-card-dark/90">
              <Text className="font-sans text-lg font-semibold text-foreground dark:text-foreground-dark">
                NEXORA Chrome Browser
              </Text>
              <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                Full mobile WebView with Chrome account logins, multi-tabs &amp; agent MCP.
              </Text>
              <View className="mt-1 flex-row items-center gap-2">
                <Input
                  autoCapitalize="none"
                  autoCorrect={false}
                  className="h-10 flex-1"
                  onChangeText={setStartSearch}
                  onSubmitEditing={() => {
                    if (startSearch.trim()) {
                      navigateTo(startSearch);
                      setStartSearch("");
                    }
                  }}
                  placeholder="Search Google or enter any website…"
                  returnKeyType="go"
                  value={startSearch}
                />
                <Button
                  leftIcon={<Search color={theme.background} size={15} />}
                  onPress={() => {
                    if (startSearch.trim()) {
                      navigateTo(startSearch);
                      setStartSearch("");
                    }
                  }}
                  size="sm"
                >
                  Search
                </Button>
              </View>
            </View>

            <View className="gap-2">
              <Text className="font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground dark:text-muted-foreground-dark">
                Quick Access &amp; Bookmarks
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {[
                  ...bookmarks,
                  ...QUICK_DIAL_SITES.filter(
                    (site) => !bookmarks.some((b) => b.url === site.url),
                  ),
                ]
                  .slice(0, 12)
                  .map((site) => (
                    <Pressable
                      key={site.url}
                      className="w-[48%] gap-0.5 rounded-xl border border-border bg-card p-3 dark:border-border-dark dark:bg-card-dark"
                      onPress={() => navigateTo(site.url)}
                    >
                      <Text
                        className="font-sans text-sm font-medium text-foreground dark:text-foreground-dark"
                        numberOfLines={1}
                      >
                        {site.title}
                      </Text>
                      <Text
                        className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark"
                        numberOfLines={1}
                      >
                        {site.url.replace(/^https?:\/\//i, "")}
                      </Text>
                    </Pressable>
                  ))}
              </View>
            </View>

            {historyList.length > 0 ? (
              <View className="gap-2">
                <View className="flex-row items-center justify-between">
                  <Text className="font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground dark:text-muted-foreground-dark">
                    Recent History
                  </Text>
                  <Button
                    onPress={clearBrowserHistory}
                    size="sm"
                    variant="ghost"
                  >
                    Clear
                  </Button>
                </View>
                <View className="gap-1.5">
                  {historyList.slice(0, 6).map((item) => (
                    <Pressable
                      key={item.url}
                      className="gap-0.5 rounded-xl border border-border bg-card px-3 py-2 dark:border-border-dark dark:bg-card-dark"
                      onPress={() => navigateTo(item.url)}
                    >
                      <Text
                        className="font-sans text-sm font-medium text-foreground dark:text-foreground-dark"
                        numberOfLines={1}
                      >
                        {item.title || item.url}
                      </Text>
                      <Text
                        className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark"
                        numberOfLines={1}
                      >
                        {item.url}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {!hasBrowserHost() ? (
              <Text className="px-4 text-center font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                Live WebView pages run on Android native builds.
              </Text>
            ) : null}
          </ScrollView>
        ) : !hasBrowserHost() ? (
          <View className="flex-1 items-center justify-center p-6">
            <Text className="text-center font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
              The live multi-tab browser runs on Android builds.
            </Text>
          </View>
        ) : null}
      </View>

      <Modal
        animationType="slide"
        onRequestClose={() => setTabSwitcherOpen(false)}
        transparent={false}
        visible={tabSwitcherOpen}
      >
        <Container
          contentClassName="flex-1 gap-sp-3 py-sp-3"
          includeBottomTabInset={false}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
              Browser Tabs ({tabSnapshot.tabs.length})
            </Text>
            <View className="flex-row items-center gap-sp-2">
              <Button
                leftIcon={<Plus color={theme.background} size={15} />}
                onPress={() => {
                  createBrowserTab({ url: DEFAULT_NEW_TAB_URL, activate: true });
                  setTabSwitcherOpen(false);
                }}
                size="sm"
              >
                New Tab
              </Button>
              <Button
                onPress={() => setTabSwitcherOpen(false)}
                size="sm"
                variant="outline"
              >
                Done
              </Button>
            </View>
          </View>

          <ScrollView contentContainerClassName="gap-sp-2 pb-sp-6">
            {tabSnapshot.tabs.map((tab) => {
              const selected = tab.id === tabSnapshot.activeTabId;
              return (
                <Pressable
                  key={tab.id}
                  className={
                    selected
                      ? "flex-row items-center gap-sp-3 rounded-2xl border border-foreground bg-secondary p-sp-3 dark:border-foreground-dark dark:bg-secondary-dark"
                      : "flex-row items-center gap-sp-3 rounded-2xl border border-border bg-card p-sp-3 dark:border-border-dark dark:bg-card-dark"
                  }
                  onPress={() => {
                    switchBrowserTab(tab.id);
                    setTabSwitcherOpen(false);
                  }}
                >
                  <View className="min-w-0 flex-1 gap-1">
                    <Text
                      className="font-sans text-base font-medium text-foreground dark:text-foreground-dark"
                      numberOfLines={1}
                    >
                      {tab.title || tab.url}
                    </Text>
                    <Text
                      className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark"
                      numberOfLines={1}
                    >
                      {tab.viewMode === "desktop" ? "Desktop · " : "Mobile · "}
                      {tab.url}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityLabel={`Close tab ${tab.title || tab.id}`}
                    hitSlop={8}
                    onPress={() => {
                      closeBrowserTab(tab.id);
                    }}
                  >
                    <X color={theme.textSecondary} size={18} />
                  </Pressable>
                </Pressable>
              );
            })}
          </ScrollView>
        </Container>
      </Modal>

      <Modal
        animationType="slide"
        onRequestClose={() => setInspectorOpen(false)}
        transparent={false}
        visible={inspectorOpen}
      >
        <Container
          contentClassName="flex-1 gap-sp-3 py-sp-3"
          includeBottomTabInset={false}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
              Browser Inspector & CDP
            </Text>
            <Button
              onPress={() => setInspectorOpen(false)}
              size="sm"
              variant="outline"
            >
              Done
            </Button>
          </View>

          <View className="flex-row gap-sp-2">
            {(
              [
                ["cdp", "CDP Server"],
                ["console", `Console (${activeTab?.consoleErrors ?? 0})`],
                ["network", `Network (${activeTab?.networkErrors ?? 0})`],
                ["ext", "Userscript"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                onPress={() => setInspectorTab(key)}
                size="sm"
                variant={inspectorTab === key ? "default" : "outline"}
              >
                {label}
              </Button>
            ))}
          </View>

          {copiedBanner ? (
            <Text className="font-sans text-xs font-medium text-primary dark:text-primary-dark">
              Copied {copiedBanner}
            </Text>
          ) : null}

          <ScrollView contentContainerClassName="gap-sp-3 pb-sp-6">
            {inspectorTab === "cdp" ? (
              <View className="gap-sp-3 rounded-2xl border border-border bg-card p-sp-3 dark:border-border-dark dark:bg-card-dark">
                <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
                  Chrome DevTools Protocol (Playwright / Puppeteer)
                </Text>
                <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                  Exposes localhost CDP so OpenCode, Antigravity, Claude, and Codex can attach via `chromium.connectOverCDP(...)`.
                </Text>
                <View className="flex-row items-center justify-between">
                  <Text className="font-mono text-xs text-foreground dark:text-foreground-dark">
                    {cdpStatus.running
                      ? `Running on port ${cdpStatus.port} (${cdpStatus.targetCount} targets)`
                      : getBrowserCdpModule()
                        ? "Stopped"
                        : "Available in Android native APK"}
                  </Text>
                  <Button
                    disabled={!getBrowserCdpModule() || cdpBusy}
                    onPress={() => void toggleCdpServer()}
                    size="sm"
                  >
                    {cdpStatus.running ? "Stop CDP" : "Start CDP"}
                  </Button>
                </View>

                {cdpStatus.wsUrl ? (
                  <View className="gap-sp-2 rounded-xl border border-border bg-background p-sp-2 dark:border-border-dark dark:bg-background-dark">
                    <Text className="font-mono text-xs text-foreground dark:text-foreground-dark">
                      {cdpStatus.wsUrl}
                    </Text>
                    <View className="flex-row gap-sp-2">
                      <Button
                        leftIcon={<Copy color={theme.text} size={13} />}
                        onPress={() => void copyText(cdpStatus.wsUrl ?? "", "CDP WebSocket URL")}
                        size="sm"
                        variant="outline"
                      >
                        Copy WS URL
                      </Button>
                      {cdpStatus.httpUrl ? (
                        <Button
                          leftIcon={<Copy color={theme.text} size={13} />}
                          onPress={() =>
                            void copyText(
                              `${cdpStatus.httpUrl}/json/list`,
                              "CDP HTTP targets URL",
                            )
                          }
                          size="sm"
                          variant="outline"
                        >
                          Copy /json/list
                        </Button>
                      ) : null}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}

            {inspectorTab === "console" && activeTab ? (
              <View className="gap-sp-2">
                <View className="flex-row items-center justify-between">
                  <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                    Tab: {activeTab.title || activeTab.url}
                  </Text>
                  <Button
                    leftIcon={<Trash2 color={theme.text} size={13} />}
                    onPress={() => clearBrowserTabLogs(activeTab.id)}
                    size="sm"
                    variant="outline"
                  >
                    Clear Logs
                  </Button>
                </View>
                {getBrowserConsoleLogs(activeTab.id, 80)
                  .slice()
                  .reverse()
                  .map((entry, idx) => (
                    <View
                      key={`${entry.timestamp}-${idx}`}
                      className="rounded-xl border border-border bg-card p-sp-2 dark:border-border-dark dark:bg-card-dark"
                    >
                      <Text className="font-mono text-[11px] font-semibold text-muted-foreground dark:text-muted-foreground-dark">
                        [{entry.level.toUpperCase()}]
                      </Text>
                      <Text className="font-mono text-xs text-foreground dark:text-foreground-dark">
                        {entry.message}
                      </Text>
                    </View>
                  ))}
              </View>
            ) : null}

            {inspectorTab === "network" && activeTab ? (
              <View className="gap-sp-2">
                <View className="flex-row items-center justify-between">
                  <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                    Captured fetch & XHR calls
                  </Text>
                  <Button
                    leftIcon={<Globe color={theme.text} size={13} />}
                    onPress={() => {
                      setInspectorOpen(false);
                      setNetworkModalOpen(true);
                    }}
                    size="sm"
                    variant="outline"
                  >
                    Full Network Inspector
                  </Button>
                  <Button
                    leftIcon={<Trash2 color={theme.text} size={13} />}
                    onPress={() => clearBrowserTabLogs(activeTab.id)}
                    size="sm"
                    variant="outline"
                  >
                    Clear
                  </Button>
                </View>
                {getBrowserNetworkLogs(activeTab.id, 80)
                  .slice()
                  .reverse()
                  .map((req, idx) => (
                    <View
                      key={`${req.timestamp}-${idx}`}
                      className="gap-0.5 rounded-xl border border-border bg-card p-sp-2 dark:border-border-dark dark:bg-card-dark"
                    >
                      <Text className="font-mono text-xs font-semibold text-foreground dark:text-foreground-dark">
                        {req.method} · {req.status || "ERR"} · {req.durationMs}ms
                      </Text>
                      <Text
                        className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark"
                        numberOfLines={2}
                      >
                        {req.url}
                      </Text>
                      {req.error ? (
                        <Text className="font-mono text-[11px] text-destructive dark:text-destructive-dark">
                          {req.error}
                        </Text>
                      ) : null}
                    </View>
                  ))}
              </View>
            ) : null}

            {inspectorTab === "ext" ? (
              <View className="gap-sp-2 rounded-2xl border border-border bg-card p-sp-3 dark:border-border-dark dark:bg-card-dark">
                <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
                  Run Userscript / Extension (`browser` & `chrome` API context)
                </Text>
                <Input
                  autoCapitalize="none"
                  autoCorrect={false}
                  className="min-h-24 font-mono text-xs"
                  multiline
                  onChangeText={setExtensionCode}
                  value={extensionCode}
                />
                <Button
                  leftIcon={<Play color={theme.background} size={14} />}
                  onPress={() => void runUserscript()}
                  size="sm"
                >
                  Run on Active Tab
                </Button>
                {extensionOutput ? (
                  <Text className="rounded-xl border border-border bg-background p-sp-2 font-mono text-xs text-foreground dark:border-border-dark dark:bg-background-dark">
                    {extensionOutput}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </Container>
      </Modal>

      <NetworkInspectorModal
        onClear={() => {
          if (activeTab) clearBrowserTabLogs(activeTab.id);
        }}
        onClose={() => setNetworkModalOpen(false)}
        requests={activeTab ? getBrowserNetworkLogs(activeTab.id, 120) : []}
        visible={networkModalOpen}
      />

      <Modal
        animationType="slide"
        onRequestClose={() => setBookmarksOpen(false)}
        transparent={false}
        visible={bookmarksOpen}
      >
        <Container
          contentClassName="flex-1 gap-sp-3 py-sp-3"
          includeBottomTabInset={false}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
              Bookmarks &amp; History
            </Text>
            <Button
              onPress={() => setBookmarksOpen(false)}
              size="sm"
              variant="outline"
            >
              Done
            </Button>
          </View>
          <View className="flex-row gap-2">
            <Button
              className="flex-1"
              onPress={() => setBookmarksTab("bookmarks")}
              size="sm"
              variant={bookmarksTab === "bookmarks" ? "default" : "outline"}
            >
              Bookmarks ({bookmarks.length})
            </Button>
            <Button
              className="flex-1"
              onPress={() => setBookmarksTab("history")}
              size="sm"
              variant={bookmarksTab === "history" ? "default" : "outline"}
            >
              History ({historyList.length})
            </Button>
          </View>
          <ScrollView contentContainerClassName="gap-2 pb-6">
            {bookmarksTab === "bookmarks" ? (
              bookmarks.length === 0 ? (
                <Text className="py-6 text-center font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
                  No bookmarks saved yet. Tap the star icon on any page.
                </Text>
              ) : (
                bookmarks.map((bm) => (
                  <View
                    key={bm.id}
                    className="flex-row items-center gap-2 rounded-xl border border-border bg-card p-3 dark:border-border-dark dark:bg-card-dark"
                  >
                    <Pressable
                      className="min-w-0 flex-1 gap-0.5"
                      onPress={() => {
                        setBookmarksOpen(false);
                        navigateTo(bm.url);
                      }}
                    >
                      <Text
                        className="font-sans text-sm font-medium text-foreground dark:text-foreground-dark"
                        numberOfLines={1}
                      >
                        {bm.title}
                      </Text>
                      <Text
                        className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark"
                        numberOfLines={1}
                      >
                        {bm.url}
                      </Text>
                    </Pressable>
                    <Button
                      leftIcon={<Trash2 color={theme.destructive} size={14} />}
                      onPress={() => toggleBrowserBookmark(bm.url, bm.title)}
                      size="icon-xs"
                      variant="ghost"
                    />
                  </View>
                ))
              )
            ) : historyList.length === 0 ? (
              <Text className="py-6 text-center font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
                No browsing history in this session yet.
              </Text>
            ) : (
              <>
                <Button
                  leftIcon={<Trash2 color={theme.destructive} size={14} />}
                  onPress={clearBrowserHistory}
                  size="sm"
                  variant="outline"
                >
                  Clear History
                </Button>
                {historyList.map((item) => (
                  <Pressable
                    key={item.url}
                    className="gap-0.5 rounded-xl border border-border bg-card p-3 dark:border-border-dark dark:bg-card-dark"
                    onPress={() => {
                      setBookmarksOpen(false);
                      navigateTo(item.url);
                    }}
                  >
                    <Text
                      className="font-sans text-sm font-medium text-foreground dark:text-foreground-dark"
                      numberOfLines={1}
                    >
                      {item.title || item.url}
                    </Text>
                    <Text
                      className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark"
                      numberOfLines={1}
                    >
                      {item.url}
                    </Text>
                  </Pressable>
                ))}
              </>
            )}
          </ScrollView>
        </Container>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
        transparent
        visible={menuOpen}
      >
        <Pressable
          className="flex-1 justify-end bg-black/45 p-3"
          onPress={() => setMenuOpen(false)}
        >
          <Pressable
            className="gap-2 rounded-2xl border border-border bg-card p-4 dark:border-border-dark dark:bg-card-dark"
            onPress={(e) => e.stopPropagation()}
          >
            <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
              Browser Options
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <Button
                leftIcon={<Bookmark color={theme.text} size={14} />}
                onPress={() => {
                  setMenuOpen(false);
                  setBookmarksOpen(true);
                }}
                size="sm"
                variant="outline"
              >
                Bookmarks &amp; History
              </Button>
              <Button
                leftIcon={<Search color={theme.text} size={14} />}
                onPress={() => {
                  setMenuOpen(false);
                  setFindBarOpen(true);
                }}
                size="sm"
                variant="outline"
              >
                Find in Page
              </Button>
              <Button
                leftIcon={<Monitor color={theme.text} size={14} />}
                onPress={() => {
                  if (activeTab) {
                    const nextMode = isDesktop ? "mobile" : "desktop";
                    dispatchBrowserUiControl({
                      kind: "set_view_mode",
                      tabId: activeTab.id,
                      mode: nextMode,
                    });
                  }
                  setMenuOpen(false);
                }}
                size="sm"
                variant="outline"
              >
                {isDesktop ? "Mobile View" : "Desktop Site"}
              </Button>
              <Button
                leftIcon={<Share2 color={theme.text} size={14} />}
                onPress={() => {
                  const target = activeTab?.url;
                  setMenuOpen(false);
                  if (target && !isNewTabUrl(target)) {
                    void Share.share({ message: target, url: target });
                  }
                }}
                size="sm"
                variant="outline"
              >
                Share URL
              </Button>
              <Button
                leftIcon={<ExternalLink color={theme.text} size={14} />}
                onPress={() => {
                  const target = activeTab?.url;
                  setMenuOpen(false);
                  if (target && /^https?:\/\//i.test(target)) {
                    void Linking.openURL(target);
                  }
                }}
                size="sm"
                variant="outline"
              >
                Open Externally
              </Button>
              <Button
                leftIcon={<Trash2 color={theme.destructive} size={14} />}
                onPress={handleClearSiteData}
                size="sm"
                variant="outline"
              >
                Clear Cookies &amp; Data
              </Button>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </Container>
  );
}
