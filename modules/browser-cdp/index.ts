import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type BrowserCdpServerStatus = {
  running: boolean;
  port: number | null;
  httpUrl: string | null;
  wsUrl: string | null;
  targetCount: number;
};

export type BrowserCdpNativeModule = {
  startServer(port?: number): Promise<BrowserCdpServerStatus>;
  stopServer(): Promise<boolean>;
  getStatus(): Promise<BrowserCdpServerStatus>;
  setWebDebuggingEnabled(enabled: boolean): Promise<boolean>;
  getErudaBundle(): Promise<string>;
  clearSiteData(): Promise<boolean>;
};

const BrowserCdp =
  Platform.OS === "android"
    ? requireOptionalNativeModule<BrowserCdpNativeModule>("BrowserCdp")
    : null;

export function getBrowserCdpModule(): BrowserCdpNativeModule | null {
  return BrowserCdp;
}
