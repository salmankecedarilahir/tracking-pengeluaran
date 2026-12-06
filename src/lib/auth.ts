export const SESSION_COOKIE_NAME = "tp_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 hari

interface SessionPayload {
  sub: "owner";
  iat: number;
  exp: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function base64UrlToBytes(base64Url: string): Uint8Array | null {
  try {
    const normalized = base64Url.replaceAll("-", "+").replaceAll("_", "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

async function hmacSha256(secret: string, message: string): Promise<Uint8Array> {
  const key = await importHmacKey(secret);
  const signature = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    textEncoder.encode(message)
  );
  return new Uint8Array(signature);
}

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Membandingkan dua string rahasia secara constant-time menggunakan HMAC-SHA256
 * sehingga panjang string tidak membocorkan informasi waktu (timing side-channel).
 */
export async function constantTimeCompareSecret(
  provided: string,
  expected: string
): Promise<boolean> {
  if (!provided || !expected) return false;
  const key = "tp-constant-time-compare-v1";
  const [digestA, digestB] = await Promise.all([
    hmacSha256(key, provided),
    hmacSha256(key, expected),
  ]);
  return constantTimeEqualBytes(digestA, digestB);
}

/**
 * Membuat token sesi bertanda tangan HMAC-SHA256 untuk cookie HttpOnly.
 */
export async function createSessionToken(
  secret: string,
  nowMs: number = Date.now(),
  ttlSeconds: number = SESSION_TTL_SECONDS
): Promise<string> {
  const iat = Math.floor(nowMs / 1000);
  const payload: SessionPayload = {
    sub: "owner",
    iat,
    exp: iat + ttlSeconds,
  };
  const encodedPayload = bytesToBase64Url(
    textEncoder.encode(JSON.stringify(payload))
  );
  const signature = await hmacSha256(secret, encodedPayload);
  const encodedSignature = bytesToBase64Url(signature);
  return `${encodedPayload}.${encodedSignature}`;
}

/**
 * Memverifikasi keaslian dan masa berlaku token sesi.
 */
export async function verifySessionToken(
  token: string | undefined | null,
  secret: string | undefined | null,
  nowMs: number = Date.now()
): Promise<boolean> {
  if (!token || !secret) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encodedPayload, encodedSignature] = parts;
  if (!encodedPayload || !encodedSignature) return false;

  const providedSig = base64UrlToBytes(encodedSignature);
  if (!providedSig) return false;

  const expectedSig = await hmacSha256(secret, encodedPayload);
  if (!constantTimeEqualBytes(providedSig, expectedSig)) {
    return false;
  }

  const payloadBytes = base64UrlToBytes(encodedPayload);
  if (!payloadBytes) return false;

  try {
    const parsed = JSON.parse(textDecoder.decode(payloadBytes)) as Partial<SessionPayload>;
    if (parsed.sub !== "owner") return false;
    if (typeof parsed.exp !== "number" || !Number.isFinite(parsed.exp)) {
      return false;
    }
    const nowSec = Math.floor(nowMs / 1000);
    return parsed.exp > nowSec;
  } catch {
    return false;
  }
}

/**
 * Membaca cookie tertentu dari header Cookie request HTTP.
 */
export function getCookieFromRequest(
  request: Request,
  name: string
): string | undefined {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return undefined;

  const cookies = cookieHeader.split(";");
  for (const part of cookies) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      const rawValue = part.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/**
 * Memverifikasi apakah HTTP request memiliki sesi dashboard yang valid.
 */
export async function isAuthenticatedRequest(request: Request): Promise<boolean> {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) return false;
  const token = getCookieFromRequest(request, SESSION_COOKIE_NAME);
  return verifySessionToken(token, secret);
}

/**
 * Memverifikasi header secret untuk endpoint cron (cron-job.org / scheduler).
 * Mendukung header `Authorization: Bearer <CRON_SECRET>` atau `X-Cron-Secret: <CRON_SECRET>`.
 */
export async function isAuthorizedCronRequest(
  request: Request
): Promise<boolean> {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return false;

  const authHeader = request.headers.get("authorization")?.trim();
  const bearerToken =
    authHeader && authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
  const customHeaderToken = request.headers.get("x-cron-secret")?.trim() ?? "";

  const provided = bearerToken || customHeaderToken;
  if (!provided) return false;

  return constantTimeCompareSecret(provided, expected);
}

/**
 * Memverifikasi header resmi webhook Telegram `X-Telegram-Bot-Api-Secret-Token`.
 */
export async function isAuthorizedTelegramWebhook(
  request: Request
): Promise<boolean> {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!expected) return false;

  const provided =
    request.headers.get("x-telegram-bot-api-secret-token")?.trim() ?? "";
  if (!provided) return false;

  return constantTimeCompareSecret(provided, expected);
}
