import { describe, expect, it } from "vitest";
import {
  constantTimeCompareSecret,
  createSessionToken,
  getCookieFromRequest,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/auth";

describe("auth & session token security", () => {
  const secret = "test-session-secret-with-at-least-32-characters-1234";

  it("membuat dan memverifikasi token sesi yang valid", async () => {
    const nowMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const token = await createSessionToken(secret, nowMs, 3600);

    expect(await verifySessionToken(token, secret, nowMs + 1000)).toBe(true);
  });

  it("menolak token yang kedaluwarsa, dimodifikasi, atau memakai secret salah", async () => {
    const nowMs = Date.UTC(2026, 11, 7, 10, 0, 0);
    const token = await createSessionToken(secret, nowMs, 60);

    // Kedaluwarsa
    expect(await verifySessionToken(token, secret, nowMs + 61_000)).toBe(false);

    // Secret berbeda
    expect(await verifySessionToken(token, "wrong-secret", nowMs + 1000)).toBe(
      false
    );

    // Payload atau tanda tangan dimodifikasi
    const [payload, sig] = token.split(".");
    expect(
      await verifySessionToken(`${payload}x.${sig}`, secret, nowMs + 1000)
    ).toBe(false);
    expect(
      await verifySessionToken(`${payload}.${sig}x`, secret, nowMs + 1000)
    ).toBe(false);
    expect(await verifySessionToken("invalid-token", secret, nowMs)).toBe(false);
  });

  it("membandingkan secret secara akurat dan membaca cookie request", async () => {
    expect(await constantTimeCompareSecret("rahasia123", "rahasia123")).toBe(
      true
    );
    expect(await constantTimeCompareSecret("rahasia123", "rahasia124")).toBe(
      false
    );
    expect(await constantTimeCompareSecret("pendek", "lebihpanjang")).toBe(
      false
    );

    const req = new Request("http://localhost:3000/api/dashboard", {
      headers: {
        cookie: `foo=bar; ${SESSION_COOKIE_NAME}=abc.def; theme=light`,
      },
    });
    expect(getCookieFromRequest(req, SESSION_COOKIE_NAME)).toBe("abc.def");

    // Cookie dengan percent-encoding rusak tidak boleh melempar URIError
    const badCookieReq = new Request("http://localhost:3000/api/dashboard", {
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=%E0%A4%A`,
      },
    });
    expect(getCookieFromRequest(badCookieReq, SESSION_COOKIE_NAME)).toBeUndefined();
  });
});
