# 06 — Fix Ubuntu 24.04 Rootfs HTTP 404 & Add Dynamic Mirror Resolution

- **Status:** Completed (2026-12-25)
- **Priority:** P1

## Problem

Downloading **Ubuntu 24.04** in **Settings → Local Linux & CLIs** failed with:
`java.lang.IllegalStateException: Download failed with HTTP 404.`
because upstream `cdimage.ubuntu.com` retired `ubuntu-base-24.04.2-base-arm64.tar.gz` in favor of newer point releases (`24.04.5`).

## Target Files

- `src/modules/runtime/local-cli-catalog.ts`
- `src/modules/runtime/__tests__/local-cli-catalog.test.ts`
- `src/app/(root)/settings/local-runtime.tsx`

## Changes Implemented

1. Updated `ubuntu-arm64` default URL to `ubuntu-base-24.04.5-base-arm64.tar.gz` with fallback point releases (`24.04.4`, `24.04.3`) and added Arch Linux ARM64 fallback mirrors.
2. Added `parseUbuntuArm64FilesFromSha256Sums` and `resolveDistroDownloadUrls` to query `https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/SHA256SUMS` dynamically so future Ubuntu point-release bumps never 404.
3. Updated `handleDownloadDistro` in `src/app/(root)/settings/local-runtime.tsx` to iterate through resolved candidate/fallback URLs automatically if a mirror fails.

## Verification

- Verified live `SHA256SUMS` resolution against `cdimage.ubuntu.com` and HTTP `200 OK` on `ubuntu-base-24.04.5-base-arm64.tar.gz`.
