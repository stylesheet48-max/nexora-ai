# 01 — Fix CI Failure in Bridge Browser Capability Test

- **Status:** Completed (2026-12-25)
- **Priority:** P0 (Blocks green CI on `main`)

## Problem

GitHub Actions `CI #18` (`696491e`) failed with `1 failed | 195 passed (196)`:
- `FAIL src/modules/bridge/capabilities.test.ts > phone bridge workspace tools > exposes the built-in browser tool over MCP when explicitly granted`
- Error: `RolldownError: Parse failure: Flow is not supported` at `react-native/index.js` when `createPhoneBridgeCapabilities` dynamically imports `@/modules/tools/built-in/browser`.

## Target Files

- `src/modules/bridge/capabilities.test.ts`

## Implementation Plan

1. Add a `vi.mock("@/modules/tools/built-in/browser", ...)` mock in `src/modules/bridge/capabilities.test.ts` (matching the existing `workspace-tools` and `external-folder-tools` mock pattern) returning a valid AI SDK `tool` named `browser`.
2. Ensure both tests pass in Node Vitest:
   - Default workspace/skills grant keeps `browser` excluded.
   - Explicit `browser: true` grant exposes `browser` over the MCP bridge.

## Verification

- Run `pnpm test src/modules/bridge/capabilities.test.ts` (or full `pnpm test` in CI).
- Confirm `CI` workflow passes `196 / 196` test files without Flow/React Native parse errors.
