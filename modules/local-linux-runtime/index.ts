import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type LocalLinuxEnvironmentInfo = {
  abi: string;
  hasProotBinary: boolean;
  prootPath: string | null;
  hasTermuxApp: boolean;
  installedDistros: string[];
  runningServices?: string[];
  rootfsBaseDir: string;
};

export type LocalRuntimeCommandResult = {
  exitCode: number;
  output: string;
};

export type LocalLinuxRuntimeNativeModule = {
  getEnvironmentInfo(): Promise<LocalLinuxEnvironmentInfo>;
  downloadAndExtractRootfs(distroId: string, url: string): Promise<string>;
  deleteRootfs(distroId: string): Promise<void>;
  execCommand(
    distroId: string,
    command: string,
  ): Promise<LocalRuntimeCommandResult>;
  startBackgroundProcess(
    distroId: string,
    serviceId: string,
    command: string,
  ): Promise<boolean>;
  stopBackgroundProcess(serviceId: string): Promise<boolean>;
  listRunningProcesses(): Promise<string[]>;
  runInTermux(
    command: string,
    workdir?: string | null,
    background?: boolean,
  ): Promise<boolean>;
  checkPort(host: string, port: number): Promise<boolean>;
  addListener?(
    eventName: "onRuntimeOutput" | "onRuntimeProgress",
    listener: (event: Record<string, unknown>) => void,
  ): { remove: () => void };
};

const LocalLinuxRuntime =
  Platform.OS === "android"
    ? requireOptionalNativeModule<LocalLinuxRuntimeNativeModule>(
        "LocalLinuxRuntime",
      )
    : null;

export function getLocalLinuxRuntimeModule(): LocalLinuxRuntimeNativeModule | null {
  return LocalLinuxRuntime;
}
