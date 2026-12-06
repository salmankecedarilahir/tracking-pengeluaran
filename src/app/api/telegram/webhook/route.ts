import { NextResponse } from "next/server";
import { isAuthorizedTelegramWebhook } from "@/lib/auth";
import { sanitizeDbErrorMessage } from "@/lib/db";
import { sanitizeTelegramErrorMessage } from "@/lib/telegram/client";
import { handleTelegramUpdate } from "@/lib/telegram/handler";
import type { TelegramUpdate } from "@/lib/telegram/types";

export async function POST(request: Request) {
  const authorized = await isAuthorizedTelegramWebhook(request);
  if (!authorized) {
    return NextResponse.json(
      { error: "Unauthorized webhook request." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!update || typeof update.update_id !== "number") {
    return NextResponse.json(
      { error: "Struktur update Telegram tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const result = await handleTelegramUpdate(update);
    return NextResponse.json(
      { ok: true, ...result },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(
      "[api/telegram/webhook] Unhandled error:",
      sanitizeTelegramErrorMessage(sanitizeDbErrorMessage(error))
    );
    return NextResponse.json(
      { ok: false, error: "Internal server error" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
