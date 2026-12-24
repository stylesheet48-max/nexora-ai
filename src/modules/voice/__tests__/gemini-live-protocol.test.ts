import { describe, expect, it } from "vitest";
import {
  buildGeminiLiveAudioChunkMessage,
  buildGeminiLiveSetupMessage,
  buildGeminiLiveToolResponseMessage,
  bytesToBase64,
  encodeMicFloatChunkToGeminiLivePcm,
  int16ToBase64,
  parseGeminiLiveServerMessage,
} from "../gemini-live-protocol";

describe("gemini-live-protocol", () => {
  it("encodes bytes and PCM16 buffers to Base64", () => {
    expect(bytesToBase64(new Uint8Array([72, 105]))).toBe("SGk=");
    const pcm = new Int16Array([0, 32767, -32768]);
    const expected = Buffer.from(
      pcm.buffer,
      pcm.byteOffset,
      pcm.byteLength,
    ).toString("base64");
    expect(int16ToBase64(pcm)).toBe(expected);
  });

  it("resamples and encodes mic float chunks", () => {
    const samples = new Float32Array(320);
    samples[0] = 0.5;
    samples[1] = -0.5;
    const encoded = encodeMicFloatChunkToGeminiLivePcm(samples, 16000, 1);
    expect(encoded.base64.length).toBeGreaterThan(0);
    expect(encoded.level).toBeGreaterThan(0);
    expect(encoded.level).toBeLessThanOrEqual(1);
  });

  it("builds valid setup, audio chunk, and tool response messages", () => {
    const setupMsg = buildGeminiLiveSetupMessage({
      model: "gemini-2.5-flash-native-audio-preview-12-2025",
      voiceName: "Aoede",
    });
    expect(setupMsg.setup.model).toBe(
      "models/gemini-2.5-flash-native-audio-preview-12-2025",
    );
    expect(setupMsg.setup.tools).toBeDefined();

    const chunkMsg = buildGeminiLiveAudioChunkMessage("AAAA");
    expect(chunkMsg.realtimeInput.mediaChunks[0]).toEqual({
      mimeType: "audio/pcm;rate=16000",
      data: "AAAA",
    });

    const toolMsg = buildGeminiLiveToolResponseMessage([
      {
        id: "call-1",
        name: "dispatch_to_agent",
        response: { ok: true },
      },
    ]);
    expect(toolMsg.toolResponse.functionResponses[0]).toEqual({
      id: "call-1",
      name: "dispatch_to_agent",
      response: { ok: true },
    });
  });

  it("parses setupComplete, audio chunks, transcriptions, interruption, and toolCalls", () => {
    expect(
      parseGeminiLiveServerMessage(JSON.stringify({ setupComplete: {} })),
    ).toMatchObject({ setupComplete: true });

    const serverJson = JSON.stringify({
      serverContent: {
        interrupted: true,
        turnComplete: true,
        inputTranscription: { text: "ಹಲೋ" },
        outputTranscription: { text: "ನಮಸ್ಕಾರ" },
        modelTurn: {
          parts: [
            {
              inlineData: {
                mimeType: "audio/pcm;rate=24000",
                data: "AQID",
              },
            },
          ],
        },
      },
      toolCall: {
        functionCalls: [
          {
            id: "fc-1",
            name: "dispatch_to_agent",
            args: { prompt: "Check repo" },
          },
        ],
      },
    });

    const bytes = new TextEncoder().encode(serverJson).buffer;
    const parsed = parseGeminiLiveServerMessage(bytes);
    expect(parsed).toEqual({
      setupComplete: false,
      audioChunks: ["AQID"],
      inputTranscript: "ಹಲೋ",
      outputTranscript: "ನಮಸ್ಕಾರ",
      interrupted: true,
      turnComplete: true,
      toolCalls: [
        {
          id: "fc-1",
          name: "dispatch_to_agent",
          args: { prompt: "Check repo" },
        },
      ],
      errorMessage: null,
    });
  });
});
