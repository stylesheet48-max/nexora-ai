# 05 — Optimize In-App & CLI Download Speeds

- **Status:** Completed (2026-12-25)
- **Priority:** P1 (User-reported slow downloads)

## Problem

1. `modules/persistent-model-download/.../ModelDownloadWorker.kt` downloads large models using an 8 KB `DEFAULT_BUFFER_SIZE` on a single unbuffered stream.
2. `modules/local-linux-runtime/.../LocalLinuxRuntimeModule.kt` uses small 16–32 KB unbuffered loops for rootfs download and `.tar.gz` extraction.
3. `src/modules/runtime/local-cli-catalog.ts` uses the slow primary `os.archlinuxarm.org` HTTP redirector, single-stream `pacman`, and verbose `npm install` without `--no-audit --no-fund`.

## Target Files

- `modules/persistent-model-download/android/src/main/java/expo/modules/persistentmodeldownload/ModelDownloadWorker.kt`
- `modules/local-linux-runtime/android/src/main/java/expo/modules/locallinuxruntime/LocalLinuxRuntimeModule.kt`
- `src/modules/runtime/local-cli-catalog.ts`
- `src/modules/runtime/__tests__/local-cli-catalog.test.ts`

## Implementation Plan

1. **Buffered + Multi-Connection Downloads (`ModelDownloadWorker.kt`):**
   - Increase stream buffers to 256 KB (`BufferedInputStream` / `BufferedOutputStream`).
   - Probe `HEAD` for `Accept-Ranges: bytes` when starting a fresh download (`>= 8 MB`) and download up to 4 parallel byte ranges into the partial file via `RandomAccessFile`, merging progress smoothly while keeping SHA-256 verification and single-stream resume intact.
2. **Buffered Rootfs Download & Extraction (`LocalLinuxRuntimeModule.kt`):**
   - Use 256 KB buffered streams for download and `.tar.gz` extraction.
   - Support parallel range download for large rootfs archives when `Accept-Ranges: bytes` is advertised.
3. **Faster Mirrors & CLI Flags (`local-cli-catalog.ts`):**
   - Use fast HTTPS Arch Linux ARM mirror (`https://fl.us.mirror.archlinuxarm.org/os/ArchLinuxARM-aarch64-latest.tar.gz`).
   - Enable `ParallelDownloads = 10` in `/etc/pacman.conf` during Arch bootstrap.
   - Add `--no-audit --no-fund` to all `npm install -g` commands and `aria2`/`axel` optional speedup in Termux script.

## Verification

- Verify `local-cli-catalog.test.ts` assertions pass under Node.
- Verify Kotlin syntax/imports and SHA-256/resume invariants in `ModelDownloadWorker.kt` and `LocalLinuxRuntimeModule.kt`.
