import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/auth";
import { getWibDateString } from "@/lib/datetime";
import { getTelegramEnv } from "@/lib/env";
import {
  deleteScheduledJobRun,
  hasScheduledJobRun,
  recordScheduledJobRun,
  sanitizeDbErrorMessage,
} from "@/lib/db";
import { sendTelegramMessage } from "@/lib/telegram/client";
import {
  buildMorningInlineKeyboard,
  formatMorningMessage,
} from "@/lib/telegram/formatters";

export const dynamic = "force-dynamic";

async function handleMorningCron(request: Request) {
  if (!(await isAuthorizedCronRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized cron request." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { searchParams } = new URL(request.url);
  const force = searchParams.get("force") === "true";
  const now = new Date();
  const todayWib = getWibDateString(now);
  const jobKey = `morning:${todayWib}`;

  try {
    const { allowedUserId } = getTelegramEnv();

    if (!force && (await hasScheduledJobRun(jobKey))) {
      return NextResponse.json(
        { ok: true, skipped: true, reason: "already_sent_today", dateWib: todayWib },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!force) {
      const reserved = await recordScheduledJobRun({
        jobKey,
        jobType: "morning",
        targetDate: todayWib,
      });
      if (!reserved) {
        return NextResponse.json(
          { ok: true, skipped: true, reason: "already_sent_today", dateWib: todayWib },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    try {
      await sendTelegramMessage({
        chatId: allowedUserId,
        text: formatMorningMessage(),
        replyMarkup: buildMorningInlineKeyboard(),
      });
    } catch (sendError) {
      if (!force) {
        await deleteScheduledJobRun(jobKey).catch(() => undefined);
      }
      throw sendError;
    }

    return NextResponse.json(
      { ok: true, sent: true, jobKey, dateWib: todayWib },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api/cron/morning] Error:", sanitizeDbErrorMessage(error));
    return NextResponse.json(
      { ok: false, error: "Gagal mengirim pesan pagi terjadwal." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  return handleMorningCron(request);
}

export async function GET(request: Request) {
  return handleMorningCron(request);
}
