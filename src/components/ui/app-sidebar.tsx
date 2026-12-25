import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalDescription,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "@/components/ui/modal";
import {
  Sidebar,
  SidebarClose,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAppState } from "@/hooks/use-app-state";
import { useChat } from "@/hooks/use-chat";
import { usePathname, useRouter } from "expo-router";
import {
  Code2,
  Download,
  ChevronDown,
  Edit,
  EllipsisVertical,
  Globe,
  Library,
  Palette,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Settings2,
  StickyNote,
  Terminal,
  Trash2,
  Upload,
  Users,
} from "lucide-react-native";
import { useState, memo, useCallback, useEffect, useMemo } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  withTiming,
} from "react-native-reanimated";

import { ChatImportDrawer } from "@/components/chat/chat-import-drawer";
import { ExportChatDrawer } from "@/components/chat/export-chat-drawer";
import type { Conversation } from "@/core/types/app-state";
import { cn } from "@/core/utils";
import { useTheme } from "@/hooks/use-theme";
import { useHarness } from "@/providers/harness-state";

function SessionSectionChevron({
  open,
  color,
}: {
  open: boolean;
  color: string;
}) {
  const reducedMotion = useReducedMotion();
  const rotation = useDerivedValue(() =>
    withTiming(open ? 180 : 0, { duration: reducedMotion ? 0 : 160 }),
  );
  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));
  return (
    <Animated.View style={style}>
      <ChevronDown color={color} size={16} />
    </Animated.View>
  );
}

export function AppSidebar() {
  const harness = useHarness();
  const opencode = harness.harnesses.opencode;
  const [openCodeSessionsOpen, setOpenCodeSessionsOpen] = useState(true);
  const theme = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const settingsActive =
    pathname === "/settings" || pathname.startsWith("/settings/");
  const agentsActive = pathname === "/settings/agents";
  const { hydrating } = useAppState();
  const {
    conversations,
    createConversation,
    currentConversation,
    currentConversationRunStatus,
    deleteConversation,
    renameConversation,
    runStatusByConversation,
    selectConversation,
    setConversationPinned,
  } = useChat();
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [importDrawerOpen, setImportDrawerOpen] = useState(false);
  const [exportConversationId, setExportConversationId] = useState<
    string | null
  >(null);
  const sidebar = useSidebar();
  const refreshSessions = harness.refreshSessions;
  useEffect(() => {
    if (sidebar.open) void refreshSessions();
  }, [refreshSessions, sidebar.open]);
  const pinnedConversations = useMemo(
    () => conversations.filter((conversation) => conversation.pinnedAt),
    [conversations],
  );
  const otherConversations = useMemo(
    () => conversations.filter((conversation) => !conversation.pinnedAt),
    [conversations],
  );
  const pinnedCount = pinnedConversations.length;
  const currentConversationId = harness.active
    ? (harness.linkedConversationId ?? currentConversation?.id)
    : currentConversation?.id;

  const handleExportConversation = useCallback((conversationId: string) => {
    setExportConversationId(conversationId);
  }, []);

  const handleRenameRequest = useCallback((conversation: Conversation) => {
    setRenameTarget(conversation);
    setRenameTitle(conversation.title);
    setRenameError(null);
  }, []);

  const handleSelectConversation = useCallback(
    (conversationId: string) => {
      // Re-selecting the active chat should only close the sidebar. Detaching
      // here would drop a live harness session for no reason.
      if (conversationId === currentConversationId) {
        router.dismissTo("/");
        return;
      }
      selectConversation(conversationId)
        .then(() => {
          router.dismissTo("/");
        })
        .catch(console.error);
    },
    [currentConversationId, router, selectConversation],
  );

  const handleTogglePin = useCallback(
    (conversationId: string, pinned: boolean) => {
      setConversationPinned(conversationId, !pinned).catch(console.error);
    },
    [setConversationPinned],
  );

  const handleDeleteConversation = useCallback(
    (conversationId: string) => {
      deleteConversation(conversationId).catch(console.error);
    },
    [deleteConversation],
  );

  function renderConversation(conversation: (typeof conversations)[number]) {
    return (
      <ConversationRow
        key={conversation.id}
        active={conversation.id === currentConversationId}
        conversation={conversation}
        onDelete={handleDeleteConversation}
        onExport={handleExportConversation}
        onRename={handleRenameRequest}
        onSelect={handleSelectConversation}
        onTogglePin={handleTogglePin}
        pinnedCount={pinnedCount}
        runStatus={
          harness.active && harness.linkedConversationId === conversation.id
            ? currentConversationRunStatus
            : runStatusByConversation[conversation.id]
        }
      />
    );
  }

  const submitRename = () => {
    if (!renameTarget || !renameTitle.trim() || renaming) {
      return;
    }

    setRenaming(true);
    setRenameError(null);
    renameConversation(renameTarget.id, renameTitle)
      .then(() => {
        setRenameTarget(null);
      })
      .catch((renameFailure) => {
        setRenameError(
          renameFailure instanceof Error
            ? renameFailure.message
            : "Could not rename this chat.",
        );
      })
      .finally(() => {
        setRenaming(false);
      });
  };

  const sidebarQuickTiles = [
    {
      label: "Browser",
      subtitle: "Chrome · Tabs",
      path: "/browser",
      active: pathname === "/browser",
      icon: Globe,
    },
    {
      label: "Code IDE",
      subtitle: "Projects · Git",
      path: "/ide",
      active: pathname === "/ide",
      icon: Code2,
    },
    {
      label: "Terminal",
      subtitle: "PRoot Shell",
      path: "/terminal",
      active: pathname === "/terminal",
      icon: Terminal,
    },
    {
      label: "Notes",
      subtitle: "To-Do · Sync",
      path: "/notes",
      active: pathname === "/notes",
      icon: StickyNote,
    },
    {
      label: "Library",
      subtitle: "Files · Apps",
      path: "/library",
      active: pathname === "/library",
      icon: Library,
    },
    {
      label: "Agents",
      subtitle: "Harnesses",
      path: "/settings/agents",
      active: agentsActive,
      icon: Users,
    },
    {
      label: "Linux CLI",
      subtitle: "Ubuntu · Arch",
      path: "/settings/local-runtime",
      active: pathname === "/settings/local-runtime",
      icon: Terminal,
    },
    {
      label: "Themes",
      subtitle: "Glass · Pets",
      path: "/settings/appearance",
      active: pathname === "/settings/appearance",
      icon: Palette,
    },
  ] as const;

  return (
    <>
      <Sidebar width={256}>
        <SidebarHeader className="min-h-8 flex-row items-center justify-between pb-1">
          <View className="min-w-0 flex-1 flex-row items-center gap-2">
            <Svg height={24} viewBox="0 0 24 24" width={24}>
              <Defs>
                <LinearGradient id="nx-logo" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0%" stopColor="#3B82F6" />
                  <Stop offset="100%" stopColor="#8B5CF6" />
                </LinearGradient>
              </Defs>
              <Rect fill="url(#nx-logo)" height="22" rx="7" width="22" x="1" y="1" />
              <Circle cx="12" cy="12" fill="#FFFFFF" opacity={0.9} r="4.5" />
            </Svg>
            <View className="min-w-0 flex-1">
              <Text
                className="font-sans text-sm font-bold text-foreground dark:text-foreground-dark"
                numberOfLines={1}
              >
                NEXORA AI
              </Text>
              <Text
                className="font-mono text-[10px] text-muted-foreground dark:text-muted-foreground-dark"
                numberOfLines={1}
              >
                v3.4 · Glass Studio
              </Text>
            </View>
          </View>
          <View className="flex-row items-center gap-0.5">
            <SidebarClose asChild>
              <Button
                accessibilityLabel="Import chat"
                className="h-8 w-8 shrink-0"
                onPress={() => {
                  setImportDrawerOpen(true);
                }}
                size="icon-xs"
                variant="ghost"
              >
                <Upload color={theme.text} size={16} />
              </Button>
            </SidebarClose>
            <SidebarClose asChild>
              <Button
                accessibilityLabel="New chat"
                className="h-8 w-8 shrink-0"
                onPress={() => {
                  createConversation()
                    .then(() => {
                      router.dismissTo("/");
                    })
                    .catch(console.error);
                }}
                size="icon-xs"
                variant="ghost"
              >
                <Edit color={theme.text} size={16} />
              </Button>
            </SidebarClose>
          </View>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <View className="flex-row flex-wrap gap-1.5">
              {sidebarQuickTiles.map((tile) => {
                const IconComp = tile.icon;
                return (
                  <SidebarClose key={tile.path} asChild>
                    <Pressable
                      className={cn(
                        "w-[48%] flex-row items-center gap-1.5 rounded-xl border px-2 py-1.5",
                        tile.active
                          ? "border-foreground bg-foreground dark:border-foreground-dark dark:bg-foreground-dark"
                          : "border-border/75 bg-background/60 dark:border-white/12 dark:bg-white/5",
                      )}
                      onPress={() => {
                        if (pathname !== tile.path) {
                          router.dismissTo("/");
                          router.push(tile.path as never);
                        }
                      }}
                    >
                      <IconComp
                        color={tile.active ? theme.background : theme.accent}
                        size={14}
                      />
                      <View className="min-w-0 flex-1">
                        <Text
                          className={cn(
                            "font-sans text-xs font-semibold leading-tight",
                            tile.active
                              ? "text-background dark:text-background-dark"
                              : "text-foreground dark:text-foreground-dark",
                          )}
                          numberOfLines={1}
                        >
                          {tile.label}
                        </Text>
                        <Text
                          className={cn(
                            "font-mono text-[9px] leading-tight",
                            tile.active
                              ? "text-background/80 dark:text-background-dark/80"
                              : "text-muted-foreground dark:text-muted-foreground-dark",
                          )}
                          numberOfLines={1}
                        >
                          {tile.subtitle}
                        </Text>
                      </View>
                    </Pressable>
                  </SidebarClose>
                );
              })}
            </View>
          </SidebarGroup>
          {pinnedConversations.length > 0 ? (
            <SidebarGroup>
              <SidebarGroupLabel
                style={{ fontFamily: "Geist_600SemiBold" }}
                className="!px-0 text-sm font-semibold normal-case tracking-normal text-foreground dark:text-foreground-dark"
              >
                Pinned
              </SidebarGroupLabel>
              <SidebarMenu>
                {pinnedConversations.map(renderConversation)}
              </SidebarMenu>
            </SidebarGroup>
          ) : null}
          {opencode.connected ? (
            <SidebarGroup>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="OpenCode sessions"
                accessibilityState={{ expanded: openCodeSessionsOpen }}
                className="min-h-10 flex-row items-center gap-sp-2"
                onPress={() => setOpenCodeSessionsOpen((value) => !value)}
              >
                <Text
                  style={{ fontFamily: "Geist_600SemiBold" }}
                  className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark"
                >
                  OpenCode sessions
                </Text>
                <SessionSectionChevron
                  open={openCodeSessionsOpen}
                  color={theme.textSecondary}
                />
              </Pressable>
              {openCodeSessionsOpen ? (
                <SidebarMenu>
                  {opencode.sessions.map((session) => (
                    <SidebarMenuItem key={session.id}>
                      <SidebarClose asChild>
                        <SidebarMenuButton
                          isActive={
                            opencode.active && opencode.sessionID === session.id
                          }
                          onPress={() => {
                            void harness
                              .selectSession(session.id)
                              .then(() => router.dismissTo("/"));
                          }}
                        >
                          <Text
                            numberOfLines={1}
                            className={cn(
                              "flex-1 font-sans text-sm",
                              opencode.active && opencode.sessionID === session.id
                                ? "text-background dark:text-background-dark"
                                : "text-foreground dark:text-foreground-dark",
                            )}
                          >
                            {session.title || "OpenCode chat"}
                          </Text>
                        </SidebarMenuButton>
                      </SidebarClose>
                    </SidebarMenuItem>
                  ))}
                  {opencode.sessions.length === 0 ? (
                    <Text className="font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
                      No sessions yet
                    </Text>
                  ) : null}
                </SidebarMenu>
              ) : null}
            </SidebarGroup>
          ) : null}
          <SidebarGroup>
            <SidebarGroupLabel
              style={{ fontFamily: "Geist_600SemiBold" }}
              className="!px-0 text-sm font-semibold normal-case tracking-normal text-foreground dark:text-foreground-dark"
            >
              Chats
            </SidebarGroupLabel>
            <SidebarMenu>
              {otherConversations.map(renderConversation)}
              {conversations.length === 0 ? (
                <SidebarMenuItem>
                  {hydrating ? (
                    <View className="flex-row items-center gap-sp-2 px-sp-2 py-sp-2">
                      <ActivityIndicator
                        color={theme.textSecondary}
                        size="small"
                      />
                      <Text className="font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
                        Loading chats…
                      </Text>
                    </View>
                  ) : (
                    <Text className="px-sp-2 font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
                      No chats yet. Start a new conversation.
                    </Text>
                  )}
                </SidebarMenuItem>
              ) : null}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="pt-1">
          <View className="border-t border-border/75 pt-2 dark:border-white/12">
            <SidebarClose asChild>
              <Pressable
                className={cn(
                  "flex-row items-center gap-2 rounded-xl border px-2.5 py-2",
                  settingsActive
                    ? "border-foreground bg-foreground dark:border-foreground-dark dark:bg-foreground-dark"
                    : "border-border/75 bg-background/60 dark:border-white/12 dark:bg-white/5",
                )}
                onPress={() => {
                  if (pathname !== "/settings") {
                    router.dismissTo("/");
                    router.push("/settings");
                  }
                }}
              >
                <Settings2
                  color={settingsActive ? theme.background : theme.text}
                  size={15}
                />
                <View className="min-w-0 flex-1">
                  <Text
                    className={cn(
                      "font-sans text-xs font-semibold leading-tight",
                      settingsActive
                        ? "text-background dark:text-background-dark"
                        : "text-foreground dark:text-foreground-dark",
                    )}
                    numberOfLines={1}
                  >
                    Settings
                  </Text>
                  <Text
                    className={cn(
                      "font-mono text-[9px] leading-tight",
                      settingsActive
                        ? "text-background/80 dark:text-background-dark/80"
                        : "text-muted-foreground dark:text-muted-foreground-dark",
                    )}
                    numberOfLines={1}
                  >
                    Models · Keys · System
                  </Text>
                </View>
              </Pressable>
            </SidebarClose>
          </View>
        </SidebarFooter>
      </Sidebar>
      <Modal
        dismissible={!renaming}
        onOpenChange={(open) => {
          if (!open && !renaming) {
            setRenameTarget(null);
            setRenameError(null);
          }
        }}
        open={renameTarget !== null}
      >
        <ModalContent>
          <ModalHeader>
            <ModalTitle>Rename chat</ModalTitle>
            <ModalDescription>
              Choose a title that makes this chat easy to find.
            </ModalDescription>
          </ModalHeader>
          <ModalBody>
            <Input
              accessibilityLabel="Chat title"
              autoFocus
              maxLength={80}
              onChangeText={setRenameTitle}
              onSubmitEditing={submitRename}
              returnKeyType="done"
              selectTextOnFocus
              value={renameTitle}
            />
            {renameError ? (
              <Text className="font-sans text-sm text-destructive dark:text-destructive-dark">
                {renameError}
              </Text>
            ) : null}
          </ModalBody>
          <ModalFooter>
            <Button
              disabled={renaming}
              onPress={() => {
                setRenameTarget(null);
                setRenameError(null);
              }}
              size="sm"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button
              disabled={!renameTitle.trim()}
              loading={renaming}
              onPress={submitRename}
              size="sm"
            >
              Rename
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
      <ChatImportDrawer
        onOpenChange={setImportDrawerOpen}
        open={importDrawerOpen}
      />
      <ExportChatDrawer
        conversationId={exportConversationId}
        onOpenChange={(open) => {
          if (!open) {
            setExportConversationId(null);
          }
        }}
        open={exportConversationId !== null}
      />
    </>
  );
}

const ConversationRow = memo(function ConversationRow({
  active,
  conversation,
  onDelete,
  onExport,
  onRename,
  onSelect,
  onTogglePin,
  pinnedCount,
  runStatus,
}: {
  active: boolean;
  conversation: Conversation;
  onDelete: (id: string) => void;
  onExport: (id: string) => void;
  onRename: (conversation: Conversation) => void;
  onSelect: (id: string) => void;
  onTogglePin: (id: string, pinned: boolean) => void;
  pinnedCount: number;
  runStatus: string | null | undefined;
}) {
  const theme = useTheme();
  const pinned = Boolean(conversation.pinnedAt);
  return (
    <SidebarMenuItem>
      <SidebarClose asChild>
        <SidebarMenuButton
          isActive={active}
          onPress={() => onSelect(conversation.id)}
        >
          <View
            className={cn(
              "min-w-0 flex-1 flex-row items-center gap-2 rounded-xl border px-2 py-1.5",
              active
                ? "border-foreground bg-foreground dark:border-foreground-dark dark:bg-foreground-dark"
                : "border-border/60 bg-background/50 dark:border-white/10 dark:bg-white/5",
            )}
          >
            <View className="min-w-0 flex-1">
              <Text
                className={cn(
                  "font-sans text-xs font-semibold leading-tight",
                  active
                    ? "text-background dark:text-background-dark"
                    : "text-foreground dark:text-foreground-dark",
                )}
                numberOfLines={1}
              >
                {conversation.title}
              </Text>
              <Text
                className={cn(
                  "font-mono text-[9px] leading-tight",
                  active
                    ? "text-background/75 dark:text-background-dark/75"
                    : "text-muted-foreground dark:text-muted-foreground-dark",
                )}
                numberOfLines={1}
              >
                {pinned ? "Pinned" : runStatus ? runStatus : "Chat"}
              </Text>
            </View>
            <View className="shrink-0 flex-row items-center justify-center gap-1">
              {runStatus === "running" ||
              runStatus === "queued" ||
              runStatus === "resumable" ? (
                <ActivityIndicator
                  color={active ? theme.background : theme.textSecondary}
                  size="small"
                />
              ) : runStatus === "waiting_for_approval" ||
                runStatus === "waiting_for_question" ? (
                <Pause
                  color={active ? theme.background : theme.textSecondary}
                  size={13}
                />
              ) : null}
              <ChatOptions
                color={active ? theme.background : theme.textSecondary}
                onDelete={() => onDelete(conversation.id)}
                onExport={() => onExport(conversation.id)}
                onRename={() => onRename(conversation)}
                onTogglePin={() => onTogglePin(conversation.id, pinned)}
                pinned={pinned}
                pinnedCount={pinnedCount}
              />
            </View>
          </View>
        </SidebarMenuButton>
      </SidebarClose>
    </SidebarMenuItem>
  );
});

function ChatOptions({
  color,
  onDelete,
  onExport,
  onRename,
  onTogglePin,
  pinned,
  pinnedCount,
}: {
  color: string;
  onDelete: () => void;
  onExport: () => void;
  onRename: () => void;
  onTogglePin: () => void;
  pinned: boolean;
  pinnedCount: number;
}) {
  const theme = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <Pressable
          accessibilityLabel="Chat options"
          accessibilityRole="button"
          hitSlop={8}
          onPress={(event) => event.stopPropagation()}
        >
          <EllipsisVertical color={color} size={20} />
        </Pressable>
      </DropdownMenuTrigger>

      <DropdownMenuContent width={190}>
        <DropdownMenuItem onPress={onRename}>
          <View className="flex-row items-center gap-sp-2">
            <Pencil color={theme.text} size={16} />
            <Text className="font-sans text-base text-foreground dark:text-foreground-dark">
              Rename
            </Text>
          </View>
        </DropdownMenuItem>
        <DropdownMenuItem onPress={onExport}>
          <View className="flex-row items-center gap-sp-2">
            <Download color={theme.text} size={16} />
            <Text className="font-sans text-base text-foreground dark:text-foreground-dark">
              Export chat
            </Text>
          </View>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!pinned && pinnedCount >= 3}
          onPress={onTogglePin}
        >
          <View className="flex-row items-center gap-sp-2">
            {pinned ? (
              <PinOff color={theme.text} size={16} />
            ) : (
              <Pin color={theme.text} size={16} />
            )}
            <Text className="font-sans text-base text-foreground dark:text-foreground-dark">
              {pinned
                ? "Unpin"
                : pinnedCount >= 3
                  ? "Pin limit reached"
                  : "Pin"}
            </Text>
          </View>
        </DropdownMenuItem>
        <DropdownMenuItem onPress={onDelete}>
          <View className="flex-row items-center gap-sp-2">
            <Trash2 color={theme.destructive} size={16} />
            <Text className="font-sans text-base text-destructive dark:text-destructive-dark">
              Delete
            </Text>
          </View>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
