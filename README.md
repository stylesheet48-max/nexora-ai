<div align="center">

<img src="https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/docs/assets/brand-mark.svg" width="92" alt="NEXORA AI mark" />

# NEXORA AI

### Intelligence, without the leash.

**A mobile-first AI agent built to bring capable, connected, and on-device intelligence to your Android phone.**

<p>
  <a href="https://github.com/stylesheet48-max/nexora-ai/releases"><img src="https://img.shields.io/github/v/release/stylesheet48-max/nexora-ai?style=for-the-badge&label=LATEST%20RELEASE&color=8B7CFF" alt="Latest release" /></a>
  <a href="https://github.com/stylesheet48-max/nexora-ai/blob/main/LICENSE"><img src="https://img.shields.io/github/license/stylesheet48-max/nexora-ai?style=for-the-badge&color=42D6C5" alt="MIT License" /></a>
  <a href="https://github.com/stylesheet48-max/nexora-ai"><img src="https://img.shields.io/github/stars/stylesheet48-max/nexora-ai?style=for-the-badge&color=9B8CFF" alt="GitHub stars" /></a>
  <a href="https://github.com/stylesheet48-max/nexora-ai"><img src="https://img.shields.io/badge/platform-Android-42D6C5?style=for-the-badge" alt="Android" /></a>
</p>

[Explore the project](#-what-is-nexora) · [Features](#-capabilities) · [Get started](#-get-started) · [Connect tools](#-connect-your-ai-harnesses)

<br />

<a href="https://github.com/stylesheet48-max/nexora-ai/releases">
  <img src="https://img.shields.io/badge/GET_NEXORA_AI-Download_latest_APK-8B7CFF?style=for-the-badge&logo=android&logoColor=white" alt="Download latest APK" />
</a>

</div>

---

## ◈ What is NEXORA?

NEXORA AI is an open-source AI agent designed specifically for mobile devices. It brings AI conversations, tools, skills, and device-aware workflows together in one Android experience—with support for on-device models that can operate offline.

The project is built around a simple idea:

> **Your phone should be more than a screen for AI. It should be a capable AI workspace.**

<div align="center">
  <a href="https://github.com/stylesheet48-max/nexora-ai">
    <img src="https://github-readme-stats.vercel.app/api/pin/?username=stylesheet48-max&repo=nexora-ai&theme=transparent&hide_border=true&title_color=9B8CFF&icon_color=42D6C5&text_color=AAB4CC&bg_color=0B1020" alt="NEXORA AI repository card" />
  </a>
</div>

## ✦ Capabilities

<table>
<tr>
<td width="50%" valign="top">

### ◉ AI harness connections
Connect with supported host-side tools including Antigravity, Claude, and OpenCode.

### ◈ On-device intelligence
Use on-device models, including models that can run completely offline.

### ⌘ MCP support
Connect tools and services through the Model Context Protocol.

### ✧ Skills system
Extend agent workflows with a skills-based system.

</td>
<td width="50%" valign="top">

### ◌ Multimodal support
Work with more than text through multimodal capabilities.

### ▣ Device-aware access
Access phone storage through Android permission-based controls.

### ◎ Persistent memory
Keep useful context available across conversations.

### ◍ Voice input
Use voice-to-text support for hands-free input.

</td>
</tr>
</table>

Additional project capability: generate and edit videos without requiring a dedicated video-generation model.

## ⬡ How the pieces connect

```mermaid
flowchart TD
    U([You]) --> A[NEXORA AI · Android]
    A --> C[AI conversation]
    A --> M[MCP tools]
    A --> S[Skills system]
    A --> D[Android device access]
    A --> L[On-device models]
    A <--> H[Host-side AI harnesses]
    H --> AG[Antigravity]
    H --> CL[Claude]
    H --> OC[OpenCode]
    L --> O[Offline-capable workflows]
```

## ◫ Get started

1. Open the [NEXORA AI Releases](https://github.com/stylesheet48-max/nexora-ai/releases) page.
2. Download the latest available APK.
3. Install the APK on your Android device.
4. Grant only the Android permissions needed for the features you use.
5. Open NEXORA AI and explore its capabilities.

<blockquote>
  <strong>Tip:</strong> Release availability and installation requirements can change between versions. Check the release notes for the build you download.
</blockquote>

## ⌘ Connect your AI harnesses

Antigravity and Claude run as host-side ACP harnesses. On a computer that already has `agy` and/or `claude-agent-acp` installed, run the bridge installer:

```bash
curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/install.sh | sh
mabridge
```

The installer adds a portable Node.js runtime when needed. The bridge starts the available harnesses on your LAN and prints a time-limited pairing QR code.

In NEXORA AI:

1. Open **Settings → Harnesses**.
2. Scan the pairing QR code.
3. Complete the pairing flow.

Use `mabridge --no-pair` to print the connection URLs and token instead.

For manual setup and security details, see:
- [Antigravity bridge guide](tools/antigravity-bridge/README.md)
- [Claude bridge guide](tools/claude-bridge/README.md)

## ◇ Project documentation

| Resource | Description |
| --- | --- |
| [Source code](src/) | Application source |
| [Tools](tools/) | Bridge and helper tools |
| [Plugins](plugins/) | Plugin-related project files |
| [Skills](skills/) | Skills system resources |
| [Releases](https://github.com/stylesheet48-max/nexora-ai/releases) | Published builds |
| [Issues](https://github.com/stylesheet48-max/nexora-ai/issues) | Bugs and feature requests |

## ⌁ Contributing

Contributions, thoughtful feedback, bug reports, and feature ideas are welcome.

1. Explore the existing code and documentation.
2. Open an issue to discuss a significant change.
3. Submit a pull request with a clear description and testing notes.

Please keep changes focused and include the context needed to review them.

## ⛨ Security

Do not publish API keys, bridge tokens, private credentials, or personal data in issues or pull requests. Review the bridge documentation before exposing any service to a network.

## License

NEXORA AI is released under the [MIT License](LICENSE).

---

<div align="center">

### Built for the curious. Designed for the capable.

**NEXORA AI** · Open source · Android

[Back to top ↑](#nexora-ai)

</div>
