import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { proxy } from "@/proxy";

describe("src/proxy.ts (proteksi halaman dashboard)", () => {
  const originalSecret = process.env.SESSION_SECRET;
  const secret = "proxy-test-session-secret-at-least-32-characters";

  beforeEach(() => {
    process.env.SESSION_SECRET = secret;
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = originalSecret;
    }
  });

  it("mengarahkan request tanpa cookie di '/' ke '/login'", async () => {
    const req = new NextRequest("http://localhost:3000/");
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("mengizinkan akses ke '/login' tanpa sesi", async () => {
    const req = new NextRequest("http://localhost:3000/login");
    const res = await proxy(req);
    expect(res.status).toBe(200);
  });

  it("mengizinkan akses ke '/' dengan cookie sesi valid dan menolak cookie palsu", async () => {
    const validToken = await createSessionToken(secret);
    const validReq = new NextRequest("http://localhost:3000/", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${validToken}` },
    });
    const validRes = await proxy(validReq);
    expect(validRes.status).toBe(200);

    const forgedReq = new NextRequest("http://localhost:3000/", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=forged.signature` },
    });
    const forgedRes = await proxy(forgedReq);
    expect(forgedRes.status).toBe(307);
    expect(forgedRes.headers.get("location")).toBe("http://localhost:3000/login");
  });
});
