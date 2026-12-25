import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type FloatingBubbleNativeModule = {
  hasOverlayPermission(): Promise<boolean>;
  requestOverlayPermission(): Promise<boolean>;
  showBubble(label: string): Promise<boolean>;
  updateBubble(label: string): Promise<boolean>;
  hideBubble(): Promise<boolean>;
  isShowing(): Promise<boolean>;
};

const FloatingBubble =
  Platform.OS === "android"
    ? requireOptionalNativeModule<FloatingBubbleNativeModule>("FloatingBubble")
    : null;

export function getFloatingBubbleModule(): FloatingBubbleNativeModule | null {
  return FloatingBubble;
}
