import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/auth";
import {
  getWibDateString,
  getWibMonthKey,
  isLastDayOfMonthWib,
} from "@/lib/datetime";
import { getTelegramEnv } from "@/lib/env";
import {
  deleteScheduledJobRun,
  hasScheduledJobRun,
  recordScheduledJobRun,
  sanitizeDbErrorMessage,
} from "@/lib/db";
import { sendMonthlySummaryToChat } from "@/lib/telegram/handler";

export const dynamic = "force-dynamic";

/**
 * Endpoint mandiri untuk rangkuman bulanan (opsional, karena /api/cron/daily-summary
 * juga sudah otomatis mengirim rangkuman bulanan pada tanggal terakhir setiap bulan).
 * Menggunakan kunci idempotensi yang sama (`monthly_summary:YYYY-MM`) sehingga aman
 * dan tidak pernah mengirim dobel walau kedua cron aktif bersamaan.
 */
async function handleMonthlySummaryCron(request: Request) {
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
  const monthKey = getWibMonthKey(now);
  const isMonthEnd = isLastDayOfMonthWib(now);
  const jobKey = `monthly_summary:${monthKey}`;

  if (!force && !isMonthEnd) {
    return NextResponse.json(
      {
        ok: true,
        skipped: true,
        reason: "not_last_day_of_month",
        dateWib: todayWib,
        monthKey,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { allowedUserId } = getTelegramEnv();

    if (!force && (await hasScheduledJobRun(jobKey))) {
      return NextResponse.json(
        { ok: true, skipped: true, reason: "already_sent_this_month", monthKey },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!force) {
      const reserved = await recordScheduledJobRun({
        jobKey,
        jobType: "monthly_summary",
        targetDate: todayWib,
        metadata: { monthKey, triggeredBy: "monthly_summary_endpoint" },
      });
      if (!reserved) {
        return NextResponse.json(
          { ok: true, skipped: true, reason: "already_sent_this_month", monthKey },
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    try {
      await sendMonthlySummaryToChat(allowedUserId, monthKey, true);
    } catch (err) {
      if (!force) {
        await deleteScheduledJobRun(jobKey).catch(() => undefined);
      }
      throw err;
    }

    return NextResponse.json(
      { ok: true, sent: true, jobKey, monthKey, dateWib: todayWib },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(
      "[api/cron/monthly-summary] Error:",
      sanitizeDbErrorMessage(error)
    );
    return NextResponse.json(
      { ok: false, error: "Gagal mengirim rangkuman bulanan terjadwal." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  return handleMonthlySummaryCron(request);
}

export async function GET(request: Request) {
  return handleMonthlySummaryCron(request);
}
