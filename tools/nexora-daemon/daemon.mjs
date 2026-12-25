#!/usr/bin/env node
/**
 * Lightweight On-Device Backend Daemon for NEXORA AI (modeled on AntiGem `agy_ide_bridge`).
 *
 * Keeps heavy project search, git status/diff, workspace tree scans, and command runners
 * out-of-process from the React Native UI thread while keeping the APK slim.
 * Zero external npm dependencies (Node.js 20+ / 22+ built-ins only).
 */

import { spawnSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { createConnection } from "node:net";

const VERSION = "1.0.0";
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = Number(process.env.NEXORA_DAEMON_PORT || 7810);
const WORKSPACE_ROOT = resolve(process.env.NEXORA_WORKSPACE_DIR || "/workspace");
const SKIP_DIRS = new Set([".git", "node_modules", ".expo", "antigem", "dist"]);
const START_TIME = Date.now();

function resolveToken() {
  if (process.env.NEXORA_DAEMON_TOKEN) return process.env.NEXORA_DAEMON_TOKEN;
  const tokenFile = join(
    process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
    "nexora-ai",
    "daemon-token",
  );
  if (existsSync(tokenFile)) {
    const val = readFileSync(tokenFile, "utf8").trim();
    if (val) return val;
  }
  mkdirSync(dirname(tokenFile), { recursive: true, mode: 0o700 });
  const generated = randomBytes(24).toString("hex");
  writeFileSync(tokenFile, `${generated}\n`, { mode: 0o600 });
  return generated;
}

const TOKEN = resolveToken();

function safeWorkspacePath(rawSubpath) {
  const target = resolve(WORKSPACE_ROOT, String(rawSubpath || "").replace(/^\/+/, ""));
  if (target !== WORKSPACE_ROOT && !target.startsWith(`${WORKSPACE_ROOT}/`)) {
    throw new Error("Path escapes workspace root.");
  }
  return target;
}

function listTree(dir, depth = 0, out = []) {
  if (depth > 4 || out.length >= 600 || !existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    const rel = relative(WORKSPACE_ROOT, full);
    if (st.isDirectory()) {
      out.push({ path: rel, type: "dir", size: 0 });
      listTree(full, depth + 1, out);
    } else if (st.isFile()) {
      out.push({ path: rel, type: "file", size: st.size });
    }
    if (out.length >= 600) break;
  }
  return out;
}

function searchWorkspace(dir, query, hits = [], depth = 0) {
  if (!query || depth > 4 || hits.length >= 80 || !existsSync(dir)) return hits;
  const needle = query.toLowerCase();
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      searchWorkspace(full, query, hits, depth + 1);
    } else if (st.isFile() && st.size <= 256 * 1024) {
      try {
        const text = readFileSync(full, "utf8");
        const lines = text.split("\n");
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(needle)) {
            hits.push({
              path: relative(WORKSPACE_ROOT, full),
              line: i + 1,
              preview: lines[i].trim().slice(0, 140),
            });
            if (hits.length >= 80) return hits;
          }
        }
      } catch {
        // Ignore unreadable/binary files.
      }
    }
  }
  return hits;
}

function probePort(port) {
  return new Promise((resolveProbe) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    const done = (open) => {
      socket.destroy();
      resolveProbe(open);
    };
    socket.setTimeout(500, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > 1024 * 1024) {
        rejectBody(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        resolveBody(raw ? JSON.parse(raw) : {});
      } catch (err) {
        rejectBody(err);
      }
    });
    req.on("error", rejectBody);
  });
}

function json(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

const server = createServer(async (req, res) => {
  const reqUrl = new URL(req.url || "/", `http://${DEFAULT_HOST}:${DEFAULT_PORT}`);
  if (reqUrl.pathname === "/health") {
    return json(res, 200, {
      ok: true,
      version: VERSION,
      pid: process.pid,
      workspace: WORKSPACE_ROOT,
      uptimeSec: Math.round((Date.now() - START_TIME) / 1000),
    });
  }

  const auth = req.headers.authorization || "";
  if (auth !== `Bearer ${TOKEN}`) {
    return json(res, 401, { error: "Unauthorized" });
  }

  try {
    if (req.method === "GET" && reqUrl.pathname === "/fs/tree") {
      const target = safeWorkspacePath(reqUrl.searchParams.get("path") || "");
      return json(res, 200, { root: target, entries: listTree(target) });
    }

    if (req.method === "GET" && reqUrl.pathname === "/fs/search") {
      const target = safeWorkspacePath(reqUrl.searchParams.get("path") || "");
      const q = (reqUrl.searchParams.get("q") || "").trim();
      return json(res, 200, { query: q, hits: searchWorkspace(target, q) });
    }

    if (req.method === "GET" && reqUrl.pathname === "/git/status") {
      const target = safeWorkspacePath(reqUrl.searchParams.get("path") || "");
      const st = spawnSync("git", ["status", "--short", "-b"], {
        cwd: target,
        encoding: "utf8",
      });
      return json(res, 200, {
        ok: st.status === 0,
        output: (st.stdout || st.stderr || "").trim(),
      });
    }

    if (req.method === "GET" && reqUrl.pathname === "/git/diff") {
      const target = safeWorkspacePath(reqUrl.searchParams.get("path") || "");
      const df = spawnSync("git", ["diff"], {
        cwd: target,
        encoding: "utf8",
        maxBuffer: 2 * 1024 * 1024,
      });
      return json(res, 200, {
        ok: df.status === 0,
        diff: df.stdout || df.stderr || "",
      });
    }

    if (req.method === "GET" && reqUrl.pathname === "/ports") {
      const ports = [4096, 7801, 7802, 7803, 7810, 9222];
      const checks = await Promise.all(ports.map((p) => probePort(p)));
      return json(
        res,
        200,
        Object.fromEntries(ports.map((p, idx) => [String(p), checks[idx]])),
      );
    }

    if (req.method === "POST" && reqUrl.pathname === "/exec") {
      const body = await readJsonBody(req);
      const command = String(body.command || "").trim();
      if (!command) return json(res, 400, { error: "command required" });
      const target = safeWorkspacePath(body.cwd || "");
      const child = spawn("sh", ["-lc", command], { cwd: target });
      let output = "";
      child.stdout.on("data", (d) => {
        output += d.toString("utf8");
      });
      child.stderr.on("data", (d) => {
        output += d.toString("utf8");
      });
      const code = await new Promise((resolveExit) => {
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          resolveExit(124);
        }, 60_000);
        child.on("close", (c) => {
          clearTimeout(timer);
          resolveExit(c ?? 0);
        });
      });
      return json(res, 200, { exitCode: code, output });
    }

    return json(res, 404, { error: "Not found" });
  } catch (err) {
    return json(res, 500, {
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

server.listen(DEFAULT_PORT, DEFAULT_HOST, () => {
  console.log(
    `nexora-daemon v${VERSION} listening on http://${DEFAULT_HOST}:${DEFAULT_PORT} (workspace: ${WORKSPACE_ROOT})`,
  );
});
