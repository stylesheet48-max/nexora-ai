import { useFocusEffect, useRouter } from "expo-router";
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  Server,
  Smartphone,
  Unlock,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import {
  DEFAULT_NEW_TAB_URL,
  closeBrowserTab,
  createBrowserTab,
  getBrowserTab,
  hasBrowserHost,
  requestBrowserCommand,
  setBrowserLockState,
  setBrowserViewport,
  subscribeBrowserTabs,
  switchBrowserTab,
} from "@/modules/preview/browser-session";

function normalizeBrowserInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_NEW_TAB_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.includes(".") && !trimmed.includes(" ")) {
    return `https://${trimmed}`;
  }
  return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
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

  const [urlInput, setUrlInput] = useState(activeTab?.url ?? DEFAULT_NEW_TAB_URL);
  const [tabSwitcherOpen, setTabSwitcherOpen] = useState(false);
  const [focused, setFocused] = useState(true);
  const [rect, setRect] = useState({ top: 0, left: 0, width: 0, height: 0 });

  useEffect(() => {
    return subscribeBrowserTabs((snap) => {
      setTabSnapshot(snap);
    });
  }, []);

  useEffect(() => {
    if (activeTab?.url) {
      setUrlInput(activeTab.url);
    }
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
      visible: focused && !tabSwitcherOpen && rect.width > 0 && rect.height > 0,
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [focused, rect, tabSwitcherOpen]);

  const runOnActive = useCallback(
    async (
      command:
        | { kind: "navigate"; url: string }
        | { kind: "back" }
        | { kind: "forward" }
        | { kind: "reload" }
        | { kind: "set_view_mode"; mode: "mobile" | "desktop" },
    ) => {
      if (!hasBrowserHost() || !activeTab) return;
      try {
        await requestBrowserCommand({
          command: { ...command, tabId: activeTab.id },
        });
      } catch (err) {
        console.error(err);
      }
    },
    [activeTab],
  );

  const handleNavigate = () => {
    const nextUrl = normalizeBrowserInput(urlInput);
    setUrlInput(nextUrl);
    void runOnActive({ kind: "navigate", url: nextUrl });
  };

  const isDesktop = activeTab?.viewMode === "desktop";

  return (
    <Container
      contentClassName="flex-1 gap-sp-2 !px-3 py-sp-2"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center gap-sp-2">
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
            placeholder="Enter URL or search…"
            returnKeyType="go"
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
      </View>

      <View className="flex-row items-center justify-between gap-sp-2 px-1">
        <View className="flex-row items-center gap-sp-1">
          <Button
            accessibilityLabel="Browser back"
            disabled={!activeTab?.canGoBack}
            leftIcon={<ChevronLeft color={theme.text} size={16} />}
            onPress={() => void runOnActive({ kind: "back" })}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel="Browser forward"
            disabled={!activeTab?.canGoForward}
            leftIcon={<ChevronRight color={theme.text} size={16} />}
            onPress={() => void runOnActive({ kind: "forward" })}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel="Reload page"
            leftIcon={<RefreshCw color={theme.text} size={15} />}
            onPress={() => void runOnActive({ kind: "reload" })}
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
            onPress={() =>
              void runOnActive({
                kind: "set_view_mode",
                mode: isDesktop ? "mobile" : "desktop",
              })
            }
            size="icon-xs"
            variant="ghost"
          />
          <Text className="ml-1 font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
            {activeTab?.isLoading ? "Loading…" : isDesktop ? "Desktop" : "Mobile"}
          </Text>
        </View>

        <Button
          leftIcon={<Server color={theme.text} size={14} />}
          onPress={() => router.push("/settings/integrations?phoneTools=1")}
          size="sm"
          variant="outline"
        >
          Browser MCP
        </Button>
      </View>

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
        className="flex-1 items-center justify-center rounded-2xl border border-border bg-card/40 dark:border-border-dark dark:bg-card-dark/40"
        onLayout={measureViewport}
      >
        {!hasBrowserHost() ? (
          <Text className="px-6 text-center font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
            The live multi-tab browser runs on Android builds.
          </Text>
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
    </Container>
  );
}
