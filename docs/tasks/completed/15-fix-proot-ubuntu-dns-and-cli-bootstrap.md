# 15 — Fix PRoot Ubuntu DNS Resolution, APT Sandbox, Tar Hardlinks & CLI Bootstrap

- **Status:** Completed (2026-12-25)
- **Target Version:** `3.4.0`
- **Priority:** P0

## Root Causes Diagnosed

1. **Ubuntu `apt-get update` DNS failure (`Temporary failure resolving 'ports.ubuntu.com'`):**
   - `ubuntu-base-24.04` runs `apt-get` HTTP download methods sandboxed as user `_apt`, which fails under unprivileged Android PRoot (`-0`) unless `APT::Sandbox::User "root";` is configured.
   - `/etc/resolv.conf` inside extracted rootfs could remain a broken symlink or lack active carrier/Wi-Fi DNS servers (`ConnectivityManager` `LinkProperties.dnsServers`), and raw UDP port 53 lookups from PRoot can be blocked on Android Private DNS / mobile networks.
   - `extractTarGz` did not extract tar hardlinks (`typeFlag == '1'`) or GNU/PAX long paths/links (`'L'`, `'K'`, `'x'`), leaving hardlinked binaries/configs incomplete and missing `chmod 1777` on `/tmp` and `/var/tmp`.
2. **Node.js & `mabridge` PATH / Bootstrap Failures:**
   - Ubuntu `apt` installs Node 18, whereas `mabridge` (`tools/install.sh`) requires Node 22+ and installs into `/root/.local/bin/mabridge`, which was missing from PRoot `PATH`.
   - When bootstrap failed, clicking CLI Install/Run had no guard or one-tap repair action on already-extracted rootfs.

## Changes Implemented

- `modules/local-linux-runtime/android/src/main/AndroidManifest.xml`: declared `android.permission.ACCESS_NETWORK_STATE`.
- `modules/local-linux-runtime/android/src/main/java/expo/modules/locallinuxruntime/LocalLinuxRuntimeModule.kt`:
  - Upgraded `extractTarGz` to support TAR hardlinks (`'1'`), GNU LongName/LongLink (`'L'`/`'K'`), PAX `'x'` path/linkpath headers, and file/dir permissions.
  - Updated `ensureMinimalRootfsConfig` to always remove dangling symlinks, set `chmod 1777` on `/tmp` and `/var/tmp`, write `/etc/apt/apt.conf.d/01-nexora-proot` (`APT::Sandbox::User "root";`, retries/timeouts), write `/etc/nsswitch.conf`, populate `/etc/resolv.conf` from Android `ConnectivityManager` + `1.1.1.1`/`8.8.8.8` (`options timeout:2 attempts:2`), and pre-resolve critical Ubuntu/Arch/npm/GitHub/Node mirrors into `/etc/hosts` via Android `InetAddress.getAllByName` (`netd`).
  - Added `--kill-on-exit` and `/root/.local/bin:/root/.npm-global/bin:/root/.nexora-ai/bin` to PRoot `PATH` in `buildProotProcessBuilder`, plus `repairRootfsConfig` async method.
- `modules/local-linux-runtime/index.ts`: typed `repairRootfsConfig(distroId)`.
- `src/modules/runtime/local-cli-catalog.ts` & `src/modules/runtime/__tests__/local-cli-catalog.test.ts`:
  - Updated Ubuntu bootstrap to ensure `01-nexora-proot`, install `curl git ca-certificates xz-utils`, install Node 22 LTS `linux-arm64` binary directly into `/usr/local` (with `apt` fallback), and install `pnpm`.
  - Added `NPM_BOOTSTRAP_GUARD`, fixed `antigravity` & `claude` `launchCommand` flags (`--harness ... --host 127.0.0.1 --port ... --no-pair`), and installed `mabridge` + `@agentclientprotocol/claude-agent-acp` for Claude.
- `src/app/(root)/settings/local-runtime.tsx`: surfaced non-zero bootstrap errors clearly and added **Repair & Bootstrap** button for installed rootfs.
