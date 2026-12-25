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
  repairRootfsConfig(distroId: string): Promise<boolean>;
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
  startTerminalSession(
    sessionId: string,
    distroId: string,
    cwd?: string | null,
    initialCommand?: string | null,
  ): Promise<boolean>;
  writeTerminalInput(sessionId: string, data: string): Promise<boolean>;
  closeTerminalSession(sessionId: string): Promise<boolean>;
  listTerminalSessions(): Promise<string[]>;
  listWorkspaceFolders(): Promise<string[]>;
  runInTermux(
    command: string,
    workdir?: string | null,
    background?: boolean,
  ): Promise<boolean>;
  checkPort(host: string, port: number): Promise<boolean>;
  exportWorkspaceBackup(): Promise<string>;
  importWorkspaceBackup(archivePath: string): Promise<number>;
  addListener?(
    eventName: "onRuntimeOutput" | "onRuntimeProgress" | "onTerminalData",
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
