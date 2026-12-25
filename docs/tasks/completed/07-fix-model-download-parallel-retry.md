# 07 — Fix Parallel Model & Rootfs Download Retry Handling

- **Status:** Completed (2026-12-25)
- **Target Release:** Included in `v3.4.0` baseline fixes (keeping `v3.3.0` APK build untouched on remote)
- **Priority:** P1

## Problem

1. In `modules/persistent-model-download/android/src/main/java/expo/modules/persistentmodeldownload/ModelDownloadWorker.kt`, `downloadParallelRanges()` pre-allocated the `.tmp` partial file to `totalBytes` (`raf.setLength(totalBytes)`) before chunk transfers finished:
   - For entries with blank `sha256` (e.g., voice models), `verifySha256(partial, "")` returned `true`, so a failed parallel attempt that retried could promote an incomplete, zero-padded `.tmp` file to the final model path.
   - For entries with a valid `sha256`, failing SHA-256 left the full-size `.tmp` on disk so subsequent retries sent `Range: bytes=<totalBytes>-` and failed with HTTP `416`.
2. In `modules/local-linux-runtime/android/src/main/java/expo/modules/locallinuxruntime/LocalLinuxRuntimeModule.kt`, failed rootfs downloads/extractions left temporary cache files behind and `User-Agent` / live-audio fallback strings still referenced `3.2.1`.

## Changes Implemented

1. **Staging File for Parallel Model Downloads (`ModelDownloadWorker.kt`):**
   - Write parallel byte-range chunks into `<partial>.parallel`, delete `<partial>.parallel` in `finally` on failure/cancellation, and move to `<partial>` only after `jobs.awaitAll()` completes.
   - Require `sha256.isNotBlank()` before reusing an existing full-size `.tmp` file on retry, and delete stale/mismatched full-size `.tmp` files instead of sending `Range: bytes=<expectedBytes>-`.
2. **Rootfs Staging & Cleanup (`LocalLinuxRuntimeModule.kt`):**
   - Write parallel rootfs chunks to `<dest>.parallel` and clean up `archiveFile` and `.parallel` in `finally`.
   - Updated version-specific strings (`NEXORA-AI-Android` in `LocalLinuxRuntimeModule.kt`, version-agnostic APK message in `src/hooks/use-gemini-live-call.ts`).
