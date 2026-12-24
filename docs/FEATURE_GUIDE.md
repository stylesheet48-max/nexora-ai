# NEXORA AI — Complete Feature Guide

> Repository-backed feature reference. This guide describes capabilities found in the current source tree and catalogs; it does not imply every feature is enabled by default or works without permissions, compatible hardware, or external services.

## Repository scan snapshot

- **879 tracked files** across **154 directories** in the recursive Git tree scanned.
- **692 files under `src/`**.
- **11 custom Android native modules** under `modules/`.
- **8 Expo config plugins** under `plugins/`.
- **24 core capability groups** in the feature inventory.
- Catalog snapshot: **14 on-device model entries**, **43 MCP server presets**, **24 skill entries**, and **3 Whisper voice model entries**.
- **3 GitHub Actions workflows**: Android release, CI, and guarded EAS OTA publishing.
- Local database: **20 SQLite tables** and **28 schema migrations** documented by the repository audit.

Counts describe the scanned `main` branch snapshot and may change as the repository evolves.

## 1. AI model and execution layer

### 1. Multi-provider AI
The provider registry includes Google Gemini, OpenAI API and OAuth-backed OpenAI/Codex/ChatGPT routes, Anthropic Claude, xAI, OpenRouter, Ollama, on-device inference, and configurable OpenAI-compatible endpoints. A shared runtime handles streaming responses and tool calls across provider adapters.

**Useful when:** choosing different models for reasoning, coding, multimodal input, speed, or local execution.

### 2. OAuth sign-in
The provider layer includes PKCE-based OAuth flows for supported OpenAI account routes and OpenRouter. This is separate from manually entering API keys. Account availability and provider terms are controlled by the provider.

### 3. On-device LLMs
The app integrates LiteRT-LM through an Expo AI Kit integration and maintains a curated `catalog/on-device-models.json`. The current catalog contains 14 model entries with platform, RAM, context-window, quantization, licence, file-size and SHA-256 metadata.

**Offline boundary:** an installed compatible local model can generate locally. Downloading a model, refreshing catalogs, or using cloud providers still needs network access.

### 4. Context compaction and token budgeting
Sliding-window management, token estimation, pruning and summary-based compaction reduce context pressure during long conversations. This helps the runtime stay within model context limits.

### 5. Long-term memory
Memory records are stored in the local SQLite database and can be incorporated into later prompts. Memory is distinct from the current conversation transcript.

## 2. Tools and extensibility

### 6. MCP client
The Model Context Protocol client supports HTTP and SSE transports, authentication modes, headers, OAuth handling and connected-server management. The current bundled catalog lists 43 MCP server presets.

### 7. Phone Tools MCP server
NEXORA can expose approved phone-side capabilities to connected agents through a local MCP bridge. Available tool exposure is permission- and approval-aware; it is not unrestricted remote control of the phone.

### 8. Skills system
Skills are Markdown `SKILL.md` resources. The app can discover, import, enable and use skills with matching, tool allow-lists and supporting files. The current remote catalog lists 24 skill entries.

### 9. JavaScript plugin runtime
Plugins are imported as single JavaScript files with a NEXORA plugin manifest. They can contribute tools, manually invoked actions, prompt instructions and lifecycle events. The runtime includes timeouts, sandboxing and secret access through the app API.

**Security note:** plugins are executable trusted code. Install only plugins from sources you trust. The bundled plugin catalog is currently empty; the plugin engine itself is implemented.

### 10. Tool discovery and approval
The tool runtime separates core, media and document tool families. Hidden optional tools can be discovered and enabled when a task needs them. Mutating operations can use user approval gates.

## 3. Autonomous execution and Android integration

### 11. Background agent service
A custom Android foreground service supports long-running agent tasks with an ongoing notification and partial wake lock. Android notification and battery-optimization settings may need user approval.

### 12. Cron scheduler and exact alarms
The scheduler computes recurring runs and uses Android exact-alarm integration. A boot receiver restores eligible scheduled alarms after a device restart. Android exact-alarm and battery rules still apply.

### 13. Speech-to-text
Voice input supports Android speech recognition and local Whisper inference. The voice catalog currently includes Tiny, Base and Small Whisper model entries. Local Whisper requires downloading the selected model first.

### 14. Text-to-speech
The app includes a native Android TTS module for spoken responses and task announcements. Actual voice availability and language depend on installed Android TTS engines and voice data.

### 15. Antigravity bridge
A host-side bridge connects NEXORA to a compatible Antigravity ACP/CLI process over the local network. The phone acts as a mobile client; the host machine runs the harness.

### 16. Claude Code ACP bridge
A separate LAN bridge connects to a compatible Claude Code ACP process on a host machine. Pairing uses a token-based QR flow.

### 17. OpenCode integration
The app includes a direct OpenCode client integration for connecting to OpenCode server sessions and managing session lifecycle.

### 18. Termux stream bridge
The native Termux stream module connects to the Termux service and streams task stdout, stderr, completion and error events into the app's terminal experience. Termux itself must be installed and configured.

### 19. Android Storage Access Framework
The SAF module works with user-selected folders and supports creating, moving and saving entries without requesting unrestricted all-files access.

## 4. Media, documents and sharing

### 20. HTML / Canvas to MP4 export
The native video export module captures rendered frames and encodes H.264 MP4 output. It includes audio track support and clip transcoding helpers. This is a rendering/export pipeline, not a promise of unlimited cloud video generation.

### 21. Scene preview and audio analysis
The app includes scene/storyboard preview components, video preview hosts, timeline and mix-preview tooling, and audio-analysis components for reviewing generated media before export.

### 22. Document processing
Document modules cover PDF, DOCX, XLSX and PPTX extraction and generation workflows, including section handling, snapshots, split/merge operations, updates and diff-oriented review. Supported operations depend on file structure and format.

### 23. Android text-selection integration
The Android `ACTION_PROCESS_TEXT` integration can send selected text from another app into NEXORA for follow-up work.

### 24. Android share-sheet integration
The Android `ACTION_SEND` target can receive shared text, links, images and files from other apps and stage them in the app workflow.

## 5. App experience and data layer

Beyond the 24 audited capability groups, the source tree includes:

- Chat history, message streaming, Markdown rendering, code blocks and tool traces.
- Attachments and previews for supported files, images, audio and video.
- Workspace library with searchable file records and thumbnails.
- Agent profiles, saved prompts, settings and model presets.
- Browser screen with URL navigation and Browser MCP integration entry point.
- Terminal screen for the Termux stream integration.
- Theme tokens, NativeWind styling and Reanimated-based native UI motion.
- SQLite persistence through Expo SQLite and Drizzle ORM.
- Encrypted credential storage through Expo SecureStore backed by Android Keystore.
- GitHub Release APK update checks and a separate Expo EAS OTA update flow.

## 6. Architecture and technology

| Layer | Implementation |
|---|---|
| Mobile app | Expo SDK 57, React Native 0.86, React 19 |
| Language | TypeScript |
| Navigation | Expo Router |
| Styling | NativeWind 4, Tailwind CSS |
| Animation | React Native Reanimated 4 |
| AI runtime | Vercel AI SDK and provider adapters |
| MCP | Model Context Protocol SDK |
| Local inference | LiteRT-LM integration |
| Voice | Whisper RN, Android speech recognition, native TTS |
| Database | SQLite + Drizzle ORM |
| Secrets | Expo SecureStore / Android Keystore |
| Native Android | Kotlin Expo modules |
| Testing | Vitest |
| Package manager | pnpm |

## 7. Data, privacy and security boundaries

- The audited architecture is local-first and does not include a proprietary application backend server.
- Conversations, schedules, memory and workspace metadata are stored in the local SQLite database.
- API keys, OAuth tokens and bridge credentials are stored through SecureStore, not as ordinary database fields.
- Cloud AI prompts and attachments sent to a cloud provider leave the device and are subject to that provider's terms and privacy policies.
- On-device model inference can remain local after model installation.
- The app uses Android SAF for user-selected file access rather than broad unrestricted storage access.
- Host bridges use pairing tokens; review the bridge setup before exposing a host service beyond a trusted local network.
- Plugins execute trusted JavaScript. Review their source before installing.
- The repository audit found no analytics SDKs in the inspected dependency/application tree; re-check this as dependencies change.

## 8. Build, release and update system

- `pnpm android`: local Expo/Gradle Android development build.
- `./scripts/eas-build-local.sh production-local`: local EAS build helper.
- `android.yml`: release workflow that builds and publishes an APK when the configured version trigger is met.
- `ci.yml`: CI checks.
- `eas-update.yml`: OTA publishing with a guard that blocks OTA when native-impacting files change.
- In-app GitHub release updater checks for APK assets and supports download progress and Android package installer handoff.
- Expo EAS OTA is a separate JavaScript update channel and requires compatible native runtime configuration.

## 9. Important limitations to understand

1. **Cloud providers are not free by default.** Provider API charges, quotas and account access are external to NEXORA.
2. **Local AI is hardware-dependent.** RAM, storage, chipset, supported model format and model size affect usability.
3. **Background reliability varies.** Android battery management and device-vendor restrictions can delay or stop work.
4. **Desktop harnesses require a host.** Antigravity and Claude bridges do not turn the phone into a desktop computer; compatible host processes must be running.
5. **MCP integrations need configuration.** Some servers require OAuth or a user-provided token.
6. **Plugin catalogue is empty in the scanned snapshot.** The plugin runtime and import path exist, but no bundled public plugin entries were listed.
7. **The browser is a WebView-based in-app browser.** The inspected screen includes URL navigation, back/forward/reload and a Browser MCP settings entry; do not describe it as full remote cursor/CDP control.
8. **No build was run as part of this documentation scan.** The repository tree and source/docs were inspected; runtime/device acceptance still requires a real build and device tests.

## Source-of-truth files

- `docs/audit/FEATURE_INVENTORY.md`
- `docs/audit/MASTER_AUDIT_REPORT.md`
- `docs/audit/REPOSITORY_ARCHITECTURE.md`
- `docs/audit/ANDROID_NATIVE_AUDIT.md`
- `docs/audit/API_AND_EXTERNAL_SERVICES.md`
- `docs/audit/BACKEND_DATABASE_AUDIT.md`
- `docs/audit/SECURITY_AND_PRIVACY_AUDIT.md`
- `docs/audit/BUILD_RELEASE_AND_UPDATE_PLAN.md`
- `docs/audit/TESTING_AND_QA_PLAN.md`
- `catalog/README.md`
- `catalog/plugins/README.md`
