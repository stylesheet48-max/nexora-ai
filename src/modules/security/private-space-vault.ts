import * as Crypto from "expo-crypto";

export type VaultCategory = "password" | "api_key" | "ssh" | "2fa" | "note";

export type VaultEntry = {
  id: string;
  title: string;
  category: VaultCategory;
  username?: string;
  secret: string;
  totpSecret?: string;
  updatedAt: string;
};

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Pure JS SHA-1 (used for standard RFC 6238 TOTP without relying on Node-only crypto). */
function sha1(bytes: Uint8Array): Uint8Array {
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    words[i >> 2] = (words[i >> 2] ?? 0) | (bytes[i] << (24 - (i % 4) * 8));
  }
  const bitLen = bytes.length * 8;
  words[bitLen >> 5] = (words[bitLen >> 5] ?? 0) | (0x80 << (24 - (bitLen % 32)));
  words[((bitLen + 64) >> 9 << 4) + 15] = bitLen;

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Int32Array(80);

  for (let i = 0; i < words.length; i += 16) {
    for (let t = 0; t < 16; t += 1) w[t] = words[i + t] ?? 0;
    for (let t = 16; t < 80; t += 1) {
      const n = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16];
      w[t] = (n << 1) | (n >>> 31);
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let t = 0; t < 80; t += 1) {
      let f: number;
      let k: number;
      if (t < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (t < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (t < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]) | 0;
      e = d;
      d = c;
      c = (b << 30) | (b >>> 2);
      b = a;
      a = temp;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  const out = new Uint8Array(20);
  const hs = [h0, h1, h2, h3, h4];
  for (let i = 0; i < 5; i += 1) {
    out[i * 4] = (hs[i] >>> 24) & 0xff;
    out[i * 4 + 1] = (hs[i] >>> 16) & 0xff;
    out[i * 4 + 2] = (hs[i] >>> 8) & 0xff;
    out[i * 4 + 3] = hs[i] & 0xff;
  }
  return out;
}

function hmacSha1(key: Uint8Array, message: Uint8Array): Uint8Array {
  const blockSize = 64;
  const k = key.length > blockSize ? sha1(key) : key;
  const oPad = new Uint8Array(blockSize);
  const iPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i += 1) {
    const b = i < k.length ? k[i] : 0;
    oPad[i] = b ^ 0x5c;
    iPad[i] = b ^ 0x36;
  }
  const inner = new Uint8Array(blockSize + message.length);
  inner.set(iPad, 0);
  inner.set(message, blockSize);
  const innerHash = sha1(inner);

  const outer = new Uint8Array(blockSize + innerHash.length);
  outer.set(oPad, 0);
  outer.set(innerHash, blockSize);
  return sha1(outer);
}

export function decodeBase32(input: string): Uint8Array {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** Generates a standard 6-digit RFC 6238 TOTP code for a Base32 secret. */
export function generateTotpCode(
  base32Secret: string,
  timestampMs = Date.now(),
  stepSeconds = 30,
): { code: string; remainingSeconds: number } {
  const key = decodeBase32(base32Secret);
  if (key.length === 0) {
    throw new Error("Invalid Base32 2FA secret.");
  }
  const totalSeconds = Math.floor(timestampMs / 1000);
  const counter = Math.floor(totalSeconds / stepSeconds);
  const remainingSeconds = stepSeconds - (totalSeconds % stepSeconds);

  const counterBytes = new Uint8Array(8);
  let val = counter;
  for (let i = 7; i >= 0; i -= 1) {
    counterBytes[i] = val & 0xff;
    val = Math.floor(val / 256);
  }
  const digest = hmacSha1(key, counterBytes);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  const code = String(binary % 1_000_000).padStart(6, "0");
  return { code, remainingSeconds };
}

export function createVaultEntryRecord(input: {
  title: string;
  category: VaultCategory;
  username?: string;
  secret: string;
  totpSecret?: string;
}): VaultEntry {
  return {
    id: `vault-${Crypto.randomUUID().slice(0, 8)}`,
    title: input.title.trim() || "Secret",
    category: input.category,
    username: input.username?.trim() || undefined,
    secret: input.secret,
    totpSecret: input.totpSecret?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  };
}
