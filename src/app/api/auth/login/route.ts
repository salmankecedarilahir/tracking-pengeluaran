import { NextResponse } from "next/server";
import {
  constantTimeCompareSecret,
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
} from "@/lib/auth";
import { getAuthEnv } from "@/lib/env";

// Pembatasan percobaan login sederhana per instans untuk memperlambat brute-force
const failedAttempts = new Map<string, { count: number; lockedUntil: number }>();
const MAX_ATTEMPTS = 7;
const LOCK_DURATION_MS = 10 * 60 * 1000; // 10 menit

function getClientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return "local";
}

export async function POST(request: Request) {
  try {
    const clientKey = getClientKey(request);
    const now = Date.now();
    const record = failedAttempts.get(clientKey);
    if (record && record.lockedUntil > now) {
      const remainingMinutes = Math.ceil((record.lockedUntil - now) / 60000);
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${remainingMinutes} menit.`,
        },
        { status: 429, headers: { "Cache-Control": "no-store" } }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      password?: unknown;
    } | null;

    const password = typeof body?.password === "string" ? body.password : "";
    if (!password) {
      return NextResponse.json(
        { error: "Masukkan password terlebih dahulu." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { dashboardPassword, sessionSecret } = getAuthEnv();
    const valid = await constantTimeCompareSecret(password, dashboardPassword);

    if (!valid) {
      const nextCount = (record?.count ?? 0) + 1;
      failedAttempts.set(clientKey, {
        count: nextCount,
        lockedUntil: nextCount >= MAX_ATTEMPTS ? now + LOCK_DURATION_MS : 0,
      });
      return NextResponse.json(
        { error: "Password salah. Silakan periksa kembali." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    failedAttempts.delete(clientKey);
    const token = await createSessionToken(sessionSecret, now);

    const response = NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });

    return response;
  } catch (error) {
    console.error("[auth/login] Error:", error);
    return NextResponse.json(
      {
        error:
          "Konfigurasi autentikasi server belum lengkap. Periksa environment variables DASHBOARD_PASSWORD dan SESSION_SECRET.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
