# 11 — Advanced CLI & Linux Runtime: Sigsys/DNS/TLS Fixes, DeepSeek Harness (`dsh`), Backups & Diagnostics

- **Status:** Completed (2026-12-25)
- **Priority:** P1
- **AntiGem Reference Sources:**
  - `antigem/scripts/x86_64-glibc/antigem_sigsys.c` (and seccomp `faccessat2 -> faccessat` interception)
  - `antigem/agy_ide_bridge/pkg/androiddns/`, `pkg/androidcerts/`, `pkg/dsh/`
  - `antigem/app/src/main/assets/bootstrap/install.sh` & `zshrc`
  - `antigem/scripts/backup_bootstrap.sh`, `backup_projects.sh`, `backup_chats.sh`, `restore_*.sh`

## Missing Capabilities in NEXORA AI

1. Bundled PRoot still lacks Android seccomp `SIGSYS` protection (`faccessat2`) and automatic Android CA cert / DNS environment shims (`SSL_CERT_FILE`, `/etc/resolv.conf` refresh), which can cause Go/Node/Rust CLIs (`agy`, `codex`, `opencode`) to fail on newer Android kernels.
2. Only `agy`, `opencode`, `codex`, and `claude` are wired — **DeepSeek Harness (`dsh`)** (24+ OpenAI/Anthropic/Gemini compatible endpoints) is missing.
3. No one-tap **Backup & Restore** for Linux rootfs, workspaces, and chat history (or uninstall/data protection warnings).
4. No live **Process & Network Diagnostics HUD** showing active local daemon ports, CPU/memory health, and bridge stream status.

## Target Files in NEXORA AI

- `modules/local-linux-runtime/android/src/main/cpp/antigem_sigsys.c` & `CMakeLists.txt` (build `libnexora-sigsys.so` for `arm64-v8a` and inject `LD_PRELOAD` safely when running glibc binaries in PRoot)
- `modules/local-linux-runtime/android/src/main/java/expo/modules/locallinuxruntime/LocalLinuxRuntimeModule.kt` (CA bundle export, DNS refresh, tar/gzip workspace & rootfs backup/restore helpers)
- `src/modules/runtime/local-cli-catalog.ts` (add DeepSeek Harness `dsh` installer + provider setup)
- `src/modules/harnesses/dsh.ts` & `src/modules/harnesses/catalog.ts` (JSON-RPC/stdio adapter for `dsh`)
- `src/app/(root)/settings/backups.tsx` & `src/components/ui/diagnostics-hud.tsx`

## Implementation Plan

1. **PRoot Seccomp & Cert/DNS Hardening:**
   - Compile `antigem_sigsys.c` into `libnexora-sigsys.so` (`jniLibs/arm64-v8a` via NDK/CMake) and configure `resolv.conf` (`1.1.1.1`, `8.8.8.8`) + `/etc/ssl/certs/ca-certificates.crt` automatically in `ensureMinimalRootfsConfig`.
2. **DeepSeek Harness (`dsh`) Support:**
   - Add `dsh` harness adapter and one-tap installer in Settings → Local Linux & CLIs.
3. **Backup & Restore Center:**
   - Export/import compressed `.tar.gz` archives of chats, settings (excluding plaintext API keys unless user selects encrypted export), workspaces, and installed Linux distros via SAF file picker.
4. **Live Diagnostics HUD:**
   - Toggleable overlay pill showing active bridge servers, running PRoot services, WebSocket streams, and last errors.

## Verification

- Verify `libnexora-sigsys.so` compiles cleanly under Android NDK in EAS Gradle.
- Unit tests for backup archive filtering (verifying secrets/local storage exclusions) and `dsh` catalog commands.
