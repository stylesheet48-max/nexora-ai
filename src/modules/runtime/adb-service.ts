function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function isValidHostPort(value: string): boolean {
  const clean = value.trim();
  return /^[a-zA-Z0-9.-]+:\d{2,5}$/.test(clean);
}

export function buildAdbInstallCommand(distroId: "ubuntu-arm64" | "arch-arm64"): string {
  if (distroId === "arch-arm64") {
    return "pacman -S --noconfirm android-tools && adb version";
  }
  return "export DEBIAN_FRONTEND=noninteractive && apt-get update -o Acquire::Retries=3 && apt-get install -y --no-install-recommends android-tools-adb && adb version";
}

export function buildAdbPairCommand(hostPort: string, pairingCode: string): string {
  const addr = hostPort.trim();
  const code = pairingCode.trim();
  if (!isValidHostPort(addr)) {
    throw new Error("Enter IP:PORT for ADB pairing (e.g., 127.0.0.1:37123).");
  }
  if (!/^\d{6}$/.test(code)) {
    throw new Error("Enter the 6-digit Wireless Debugging pairing code.");
  }
  return `adb pair ${shellSingleQuote(addr)} ${shellSingleQuote(code)}`;
}

export function buildAdbConnectCommand(hostPort: string): string {
  const addr = hostPort.trim();
  if (!isValidHostPort(addr)) {
    throw new Error("Enter IP:PORT for ADB connect (e.g., 127.0.0.1:41235).");
  }
  return `adb connect ${shellSingleQuote(addr)} && adb devices -l`;
}

export function buildX11DesktopInstallCommand(
  distroId: "ubuntu-arm64" | "arch-arm64",
): string {
  if (distroId === "arch-arm64") {
    return "pacman -S --noconfirm fluxbox xterm tigervnc novnc python-websockify && mkdir -p ~/.vnc";
  }
  return "export DEBIAN_FRONTEND=noninteractive && apt-get update -o Acquire::Retries=3 && apt-get install -y --no-install-recommends fluxbox xterm tigervnc-standalone-server novnc websockify && mkdir -p ~/.vnc";
}

export function buildX11DesktopLaunchCommand(port = 6080): string {
  return [
    "export DISPLAY=:1",
    "mkdir -p ~/.vnc",
    "printf '#!/bin/sh\\nunset SESSION_MANAGER\\nunset DBUS_SESSION_BUS_ADDRESS\\nexec fluxbox &\\n' > ~/.vnc/xstartup",
    "chmod +x ~/.vnc/xstartup",
    "vncserver -kill :1 >/dev/null 2>&1 || true",
    "vncserver :1 -geometry 1280x720 -SecurityTypes None --I-KNOW-THIS-IS-INSECURE",
    `websockify --web=/usr/share/novnc/ ${port} 127.0.0.1:5901`,
  ].join(" && ");
}
