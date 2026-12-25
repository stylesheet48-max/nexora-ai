# 04 — On-Device PRoot Binary, Codex MCP Config & Local Runtime Enhancements

- **Status:** Completed (2026-12-25)
- **Priority:** P2

## Problem

1. `modules/local-linux-runtime/android/.../LocalLinuxRuntimeModule.kt` supports running commands via `libproot.so` in `nativeLibraryDir`, but `libproot.so` is not yet bundled in `jniLibs/arm64-v8a/` (so users without Termux cannot execute the extracted Arch/Ubuntu rootfs natively yet).
2. Codex CLI (`@openai/codex`) in `local-cli-catalog.ts` does not yet have an interactive/one-tap MCP wiring helper to attach NEXORA's Phone Bridge (`browser_*` + workspace tools).

## Target Files

- `modules/local-linux-runtime/android/src/main/jniLibs/arm64-v8a/` (or Gradle download/packaging task for `libproot.so` + loader)
- `modules/local-linux-runtime/android/src/main/java/expo/modules/locallinuxruntime/LocalLinuxRuntimeModule.kt`
- `src/modules/runtime/local-cli-catalog.ts`
- `src/app/(root)/settings/local-runtime.tsx`

## Implementation Plan

1. **PRoot Native Packaging:**
   - Package verified ARM64 `libproot.so` (and `libproot-loader.so` if required) into `modules/local-linux-runtime/android/src/main/jniLibs/arm64-v8a/`, or provide an automated setup step during EAS Android build so `hasProotBinary` is `true` out of the box.
2. **Codex + OpenCode + Antigravity MCP Sync:**
   - Add one-tap commands in `local-cli-catalog.ts` and `local-runtime.tsx` to register NEXORA's Phone MCP Bridge URL + Bearer token into OpenCode, Antigravity, Claude, and Codex (`~/.codex/config.toml`).
3. **Process Lifecycle & Port Status:**
   - Track spawned local server processes cleanly and provide Stop/Restart controls in `local-runtime.tsx`.

## Verification

- Verify `getEnvironmentInfo().hasProotBinary === true` on ARM64 APK builds and test `uname -a && node -v` inside Arch Linux rootfs.
- Run Vitest checks for `local-cli-catalog.test.ts` and MCP config generation helpers.
