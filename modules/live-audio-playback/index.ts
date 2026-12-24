import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type LiveAudioPlaybackNativeModule = {
  start(sampleRate: number, speakerOn: boolean): Promise<void>;
  writeBase64(base64: string): void;
  setSpeaker(speakerOn: boolean): Promise<void>;
  flush(): void;
  stop(): Promise<void>;
};

const LiveAudioPlayback =
  Platform.OS === "android"
    ? requireOptionalNativeModule<LiveAudioPlaybackNativeModule>(
        "LiveAudioPlayback",
      )
    : null;

export function getLiveAudioPlaybackModule(): LiveAudioPlaybackNativeModule | null {
  return LiveAudioPlayback;
}
