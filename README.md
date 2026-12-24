<div align="center">

<a href="https://github.com/stylesheet48-max/nexora-ai">
  <img src="https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/assets/images/icon.png" width="112" alt="NEXORA AI app icon" />
</a>

# NEXORA AI

### Intelligence, without the leash.

**A local-first, Android-native AI workspace.**  
Models, tools, memory, voice, media, documents and coding agents — connected from your phone.

<p>
  <a href="https://github.com/stylesheet48-max/nexora-ai/releases"><img src="https://img.shields.io/github/v/release/stylesheet48-max/nexora-ai?style=for-the-badge&label=LATEST%20RELEASE&color=8B7CFF" alt="Latest release" /></a>
  <a href="https://github.com/stylesheet48-max/nexora-ai/blob/main/LICENSE"><img src="https://img.shields.io/github/license/stylesheet48-max/nexora-ai?style=for-the-badge&color=42D6C5" alt="MIT License" /></a>
  <a href="https://github.com/stylesheet48-max/nexora-ai"><img src="https://img.shields.io/github/stars/stylesheet48-max/nexora-ai?style=for-the-badge&color=9B8CFF" alt="GitHub stars" /></a>
  <img src="https://img.shields.io/badge/Android-first-75E7FF?style=for-the-badge&logo=android&logoColor=black" alt="Android first" />
  <img src="https://img.shields.io/badge/TypeScript-React_Native-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript and React Native" />
</p>

[Landing page source](https://github.com/stylesheet48-max/nexora-ai/tree/main/docs) · [Releases](https://github.com/stylesheet48-max/nexora-ai/releases) · [Feature guide](docs/FEATURE_GUIDE.md) · [Source](https://github.com/stylesheet48-max/nexora-ai)

<br/>

<img src="https://media3.giphy.com/media/v1.Y2lkPTZjMDliOTUybGRjMGtwNXp2N3J4dXg3d3hzOTZ6Z3prZ2drNHBuZ3gwZXJqcDBxdiZlcD12MV9naWZzX3NlYXJjaCZjdD1n/gKTNc6zs0ehvjw4mfo/giphy.gif" width="100%" alt="Animated neon AI core loop" />

<br/>

> **Not just an AI chat app. A mobile AI workspace with a real execution layer.**

</div>

---

## ◈ The NEXORA idea

NEXORA AI is an open-source Android AI agent that brings multiple model providers, on-device inference, tool orchestration, persistent memory, voice, document workflows, media rendering and connected coding harnesses into one mobile application.

It is designed around a local-first architecture: core orchestration and app data run on the device, while cloud AI providers and external integrations are optional connections.

**Your phone becomes the control surface. Your chosen models and tools become the engine.**

## ✦ At a glance

| Repository snapshot | Current scan |
|---|---:|
| Tracked files | **879** |
| Directories | **154** |
| Files under `src/` | **692** |
| Custom Android native modules | **11** |
| Expo config plugins | **8** |
| Audited capability groups | **24** |
| On-device model catalog | **14 models** |
| MCP server presets | **43 servers** |
| Skill catalog | **24 skills** |
| Whisper voice models | **3 models** |
| SQLite schema | **20 tables / 28 migrations** |

<sub>Counts are from the recursive `main` branch scan used to prepare this documentation. They can change as the repository evolves.</sub>

## ⬡ Explore the capabilities

### 01 — Multi-model intelligence

- Connect Google Gemini, OpenAI, Anthropic Claude, xAI, OpenRouter, Ollama and OpenAI-compatible endpoints.
- Use supported OAuth-based account connections as well as API-key providers.
- Select on-device LiteRT-LM models for local inference.
- Stream responses and tool calls through a shared runtime.
- Manage context with token budgeting, pruning and automatic compaction.

### 02 — Local memory and agent orchestration

- Persistent memory stored in the local database.
- Custom agent profiles and saved prompts.
- Tool discovery with Core, Media and Documents families.
- Approval-aware execution for mutating actions.
- Background agent service for long-running work.
- Cron schedules and Android exact-alarm integration.

### 03 — MCP, skills and plugins

- MCP client with HTTP and SSE transports.
- 43 bundled MCP server presets in the current catalog.
- Phone Tools MCP bridge for approved phone-side capabilities.
- Markdown-based skills with matching and supporting files.
- JavaScript plugin runtime for tools, actions, prompt extensions and events.
- Encrypted plugin secrets and execution timeouts.

<sub>The bundled plugin catalog is currently empty; the plugin runtime and import workflow are implemented.</sub>

### 04 — Voice and multimodal workflows

- System speech recognition and offline Whisper transcription.
- Native Android text-to-speech.
- Image, audio, video and document attachments.
- Live audio / voice interaction components.
- Video scene preview, audio mix analysis and MP4 export.
- PDF, DOCX, XLSX and PPTX processing.

### 05 — Android-native integration

- Termux stream bridge for command execution and live output.
- Android Storage Access Framework for user-selected folders.
- Share text, images and files into NEXORA from other apps.
- Send selected text from Android's text-selection menu.
- Background foreground-service integration and reboot-aware schedule restoration.
- In-app browser with Browser MCP settings entry point.

### 06 — Desktop coding harnesses

Connect supported host-side coding agents to your phone:

| Harness | Connection |
|---|---|
| Antigravity | ACP / local network bridge |
| Claude Code | ACP / local network bridge |
| OpenCode | OpenCode client / server session |

These integrations require their compatible host process to run on a computer. NEXORA is the mobile control surface, not a replacement for the host runtime.

## ◉ See the architecture

```mermaid
flowchart TB
  USER([User]) --> APP[NEXORA AI · Android]
  APP --> CHAT[Chat & Agent Runtime]
  CHAT --> PROVIDERS[Cloud AI Providers]
  CHAT --> LOCAL[On-device LiteRT Models]
  CHAT --> TOOLS[Built-in Tools]
  CHAT --> MCP[MCP Servers]
  CHAT --> SKILLS[Skills & Plugins]
  CHAT --> MEMORY[Local Memory & Context]
  APP --> NATIVE[Android Native Modules]
  NATIVE --> BG[Background Service & Scheduler]
  NATIVE --> TERMUX[Termux Stream]
  NATIVE --> SAF[Storage Access Framework]
  NATIVE --> MEDIA[MP4 / Audio Pipeline]
  APP <--> HOST[Desktop Harness Bridges]
  HOST --> AGY[Antigravity]
  HOST --> CLAUDE[Claude Code]
  HOST --> OPEN[OpenCode]
  APP --> DB[(SQLite + Drizzle)]
  APP --> VAULT[SecureStore / Android Keystore]
```

## ⌘ Technology stack

| Layer | Technology |
|---|---|
| Mobile framework | Expo SDK 57, React Native 0.86 |
| UI | React 19, Expo Router |
| Language | TypeScript |
| Styling | NativeWind 4, Tailwind CSS |
| Animation | React Native Reanimated 4 |
| AI runtime | Vercel AI SDK + provider adapters |
| Tool protocol | Model Context Protocol SDK |
| Local inference | LiteRT-LM integration |
| Voice | Whisper RN, Android speech recognition, native TTS |
| Database | Expo SQLite + Drizzle ORM |
| Secret storage | Expo SecureStore / Android Keystore |
| Native layer | Kotlin Expo modules |
| Tests | Vitest |
| Package manager | pnpm |

## ◫ Get started

### Download the Android app

1. Visit [GitHub Releases](https://github.com/stylesheet48-max/nexora-ai/releases).
2. Download the latest available APK.
3. Install it on your Android device.
4. Grant only the permissions required by the features you choose to use.
5. Configure a model provider or install a compatible on-device model.

### Build from source

**Requirements:** Node.js compatible with the project, pnpm 10.29.2, JDK / Android SDK for local Android builds.

```bash
git clone https://github.com/stylesheet48-max/nexora-ai.git
cd nexora-ai
corepack enable
pnpm install
pnpm start
```

For a local Android native build:

```bash
pnpm android
```

For the local production EAS helper:

```bash
./scripts/eas-build-local.sh production-local
```

Check the repository's current build and release documentation before starting a production build.

## ⌁ Connect desktop harnesses

On a host computer with compatible harness CLIs installed:

```bash
curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/install.sh | sh
mabridge
```

Then open **Settings → Harnesses** in NEXORA AI and scan the pairing QR code.

- [Antigravity bridge guide](tools/antigravity-bridge/README.md)
- [Claude bridge guide](tools/claude-bridge/README.md)

Pair only with a host you trust. The bridge uses a token-based pairing flow; do not expose it to untrusted networks.

## ⛨ Privacy and security

- Conversation history, schedules, memory and workspace metadata are stored in the local SQLite database.
- Provider keys, OAuth tokens, bridge tokens and plugin secrets are handled through SecureStore rather than ordinary database fields.
- Cloud AI requests are sent to the selected external provider. Their data handling is governed by that provider's privacy policy.
- On-device inference can remain local after the required model is installed.
- File access uses Android's user-selected Storage Access Framework.
- Plugins execute trusted JavaScript. Inspect code before installing.

See [Security & Privacy Audit](docs/audit/SECURITY_AND_PRIVACY_AUDIT.md) for the repository audit.

## ◇ Full documentation

| Document | What you'll find |
|---|---|
| [Complete Feature Guide](docs/FEATURE_GUIDE.md) | Detailed explanation of all 24 audited capability groups |
| [Feature Inventory](docs/audit/FEATURE_INVENTORY.md) | Feature matrix and source-file mapping |
| [Master Audit](docs/audit/MASTER_AUDIT_REPORT.md) | Repository-wide audit summary |
| [Architecture](docs/audit/REPOSITORY_ARCHITECTURE.md) | System layers and technology stack |
| [Android Native Audit](docs/audit/ANDROID_NATIVE_AUDIT.md) | 11 native modules and Android permissions |
| [API & External Services](docs/audit/API_AND_EXTERNAL_SERVICES.md) | Provider, OAuth, model and bridge endpoints |
| [Database Audit](docs/audit/BACKEND_DATABASE_AUDIT.md) | SQLite schema and migration architecture |
| [Security Audit](docs/audit/SECURITY_AND_PRIVACY_AUDIT.md) | Secrets, storage and network boundaries |
| [Build & Release Plan](docs/audit/BUILD_RELEASE_AND_UPDATE_PLAN.md) | APK, CI/CD and OTA update flows |
| [Testing & QA Plan](docs/audit/TESTING_AND_QA_PLAN.md) | Automated and device-level test plan |
| [Remote Catalog Guide](catalog/README.md) | Models, MCP servers, voice and remote catalogs |
| [Plugin Authoring Guide](catalog/plugins/README.md) | Plugin manifest, tools, actions and lifecycle |

## ⚠️ Important boundaries

- Cloud AI provider usage may incur charges; NEXORA does not make third-party APIs free.
- On-device models require compatible hardware, RAM and storage.
- Background work and exact alarms are subject to Android permissions and manufacturer battery policies.
- Desktop harness integrations require a compatible host computer and local bridge process.
- The inspected in-app browser is a WebView with URL navigation, back/forward/reload and Browser MCP settings access; it is not documented as full CDP or remote cursor control.
- No build or device acceptance test was run as part of the documentation redesign.

## 🤝 Contributing

1. Read the feature and architecture docs before changing a subsystem.
2. Open an issue for significant architectural or behaviour changes.
3. Keep changes focused and include test coverage where practical.
4. Run the relevant tests and diagnostics before submitting a pull request.

## License

NEXORA AI is distributed under the [MIT License](LICENSE).

<div align="center">

### Built for the curious. Engineered for the capable.

**NEXORA AI** · Open source · Android-first

[Landing page source](https://github.com/stylesheet48-max/nexora-ai/tree/main/docs) · [GitHub](https://github.com/stylesheet48-max/nexora-ai) · [Back to top ↑](#nexora-ai)

<sub>Animated orb artwork embedded from GIPHY; application icon and product identity assets are from this repository.</sub>

</div>
