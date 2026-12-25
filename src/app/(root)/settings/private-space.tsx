import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { ChevronLeft, Copy, KeyRound, Lock, Plus, Shield, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, Text, View } from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import {
  createVaultEntryRecord,
  generateTotpCode,
  type VaultEntry,
} from "@/modules/security/private-space-vault";

const VAULT_DATA_KEY = "nexora_private_vault_v1";
const VAULT_PIN_KEY = "nexora_private_vault_pin_v1";

export default function PrivateSpaceSettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [savedPin, setSavedPin] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [entries, setEntries] = useState<VaultEntry[]>([]);
  const [title, setTitle] = useState("");
  const [secret, setSecret] = useState("");
  const [totpSecret, setTotpSecret] = useState("");
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    void SecureStore.getItemAsync(VAULT_PIN_KEY).then((pin) => {
      setSavedPin(pin);
      if (!pin) setUnlocked(true);
    });
    void SecureStore.getItemAsync(VAULT_DATA_KEY).then((raw) => {
      if (!raw) return;
      try {
        setEntries(JSON.parse(raw) as VaultEntry[]);
      } catch {
        setEntries([]);
      }
    });
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [unlocked]);

  const persistEntries = async (next: VaultEntry[]) => {
    setEntries(next);
    await SecureStore.setItemAsync(VAULT_DATA_KEY, JSON.stringify(next));
  };

  const handleSetOrUnlockPin = async () => {
    const clean = pinInput.trim();
    if (!clean) return;
    if (!savedPin) {
      await SecureStore.setItemAsync(VAULT_PIN_KEY, clean);
      setSavedPin(clean);
      setPinInput("");
      setUnlocked(true);
      return;
    }
    if (clean === savedPin) {
      setUnlocked(true);
      setPinInput("");
    } else {
      Alert.alert("Wrong PIN", "Passcode did not match.");
    }
  };

  const handleAddEntry = async () => {
    if (!title.trim() || !secret.trim()) return;
    const item = createVaultEntryRecord({
      title,
      category: totpSecret.trim() ? "2fa" : "password",
      secret,
      totpSecret,
    });
    setTitle("");
    setSecret("");
    setTotpSecret("");
    await persistEntries([item, ...entries]);
  };

  return (
    <Container
      scroll
      contentClassName="gap-sp-4 py-sp-4"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center gap-2">
        <Button
          leftIcon={<ChevronLeft color={theme.text} size={16} />}
          onPress={() => router.back()}
          size="icon-xs"
          variant="ghost"
        />
        <Shield color={theme.accent} size={18} />
        <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
          Private Space Vault
        </Text>
      </View>

      <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
        Encrypted via Android Keystore (`SecureStore`). Never shared with AI agents, MCP bridges, or workspace backups.
      </Text>

      {!unlocked ? (
        <Card className="gap-sp-3 p-sp-4">
          <View className="flex-row items-center gap-2">
            <Lock color={theme.accent} size={16} />
            <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
              Unlock Private Space
            </Text>
          </View>
          <Input
            keyboardType="number-pad"
            onChangeText={setPinInput}
            placeholder="Enter Vault PIN..."
            secureTextEntry
            value={pinInput}
          />
          <Button onPress={() => void handleSetOrUnlockPin()} size="sm">
            Unlock
          </Button>
        </Card>
      ) : (
        <>
          {!savedPin ? (
            <Card className="gap-sp-2 p-sp-3">
              <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                Set a Vault PIN to lock this screen:
              </Text>
              <View className="flex-row gap-2">
                <Input
                  className="h-10 flex-1"
                  keyboardType="number-pad"
                  onChangeText={setPinInput}
                  placeholder="New 4+ digit PIN"
                  secureTextEntry
                  value={pinInput}
                />
                <Button onPress={() => void handleSetOrUnlockPin()} size="sm">
                  Set PIN
                </Button>
              </View>
            </Card>
          ) : (
            <Button
              leftIcon={<Lock color={theme.text} size={14} />}
              onPress={() => setUnlocked(false)}
              size="sm"
              variant="outline"
            >
              Lock Vault Now
            </Button>
          )}

          <Card className="gap-sp-2 p-sp-3">
            <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
              Add Secret / 2FA TOTP
            </Text>
            <Input onChangeText={setTitle} placeholder="Label (e.g. Server SSH)" value={title} />
            <Input
              onChangeText={setSecret}
              placeholder="Secret / Password / API Key"
              secureTextEntry
              value={secret}
            />
            <Input
              autoCapitalize="characters"
              onChangeText={setTotpSecret}
              placeholder="Optional 2FA Base32 Secret"
              value={totpSecret}
            />
            <Button
              leftIcon={<Plus color={theme.background} size={14} />}
              onPress={() => void handleAddEntry()}
              size="sm"
            >
              Save Encrypted
            </Button>
          </Card>

          {entries.map((item) => {
            let totp: { code: string; remainingSeconds: number } | null = null;
            if (item.totpSecret) {
              try {
                totp = generateTotpCode(item.totpSecret, nowTick);
              } catch {
                totp = null;
              }
            }
            return (
              <Card key={item.id} className="gap-1 p-sp-3">
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2">
                    <KeyRound color={theme.accent} size={14} />
                    <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
                      {item.title}
                    </Text>
                  </View>
                  <Button
                    leftIcon={<Trash2 color={theme.destructive} size={14} />}
                    onPress={() =>
                      void persistEntries(entries.filter((e) => e.id !== item.id))
                    }
                    size="icon-xs"
                    variant="ghost"
                  />
                </View>
                {totp ? (
                  <Text className="font-mono text-base font-bold text-primary dark:text-primary-dark">
                    2FA: {totp.code} ({totp.remainingSeconds}s)
                  </Text>
                ) : null}
                <View className="flex-row gap-2 pt-1">
                  <Button
                    leftIcon={<Copy color={theme.text} size={12} />}
                    onPress={() => void Clipboard.setStringAsync(item.secret)}
                    size="sm"
                    variant="outline"
                  >
                    Copy Secret
                  </Button>
                  {totp ? (
                    <Button
                      leftIcon={<Copy color={theme.text} size={12} />}
                      onPress={() => void Clipboard.setStringAsync(totp!.code)}
                      size="sm"
                      variant="outline"
                    >
                      Copy 2FA
                    </Button>
                  ) : null}
                </View>
              </Card>
            );
          })}
        </>
      )}
    </Container>
  );
}
