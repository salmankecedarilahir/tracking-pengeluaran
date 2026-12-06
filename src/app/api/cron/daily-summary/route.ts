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
import {
  sendDailySummaryToChat,
  sendMonthlySummaryToChat,
} from "@/lib/telegram/handler";

export const dynamic = "force-dynamic";

/**
 * Endpoint terjadwal pukul 23.59 WIB (16.59 UTC).
 * 1. Mengirim rangkuman harian untuk tanggal WIB hari ini (dengan keterangan cutoff 23.59 WIB).
 * 2. Jika hari ini adalah tanggal terakhir bulan berjalan (memperhitungkan bulan
 *    30/31 hari dan aturan tahun kabisat Gregorian untuk Februari 28/29), langsung
 *    mengirim rangkuman bulanan tepat setelah rangkuman harian dengan urutan yang jelas.
 */
async function handleDailySummaryCron(request: Request) {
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
  const dailyJobKey = `daily_summary:${todayWib}`;
  const monthlyJobKey = `monthly_summary:${monthKey}`;

  let dailySent = false;
  let dailySkipped = false;
  let monthlySent = false;
  let monthlySkipped = false;

  try {
    const { allowedUserId } = getTelegramEnv();
    // 1. Kirim Rangkuman Harian
    if (!force && (await hasScheduledJobRun(dailyJobKey))) {
      dailySkipped = true;
    } else {
      const reserved = force
        ? true
        : await recordScheduledJobRun({
            jobKey: dailyJobKey,
            jobType: "daily_summary",
            targetDate: todayWib,
          });

      if (!reserved) {
        dailySkipped = true;
      } else {
        try {
          await sendDailySummaryToChat(
            allowedUserId,
            todayWib,
            "scheduled_cutoff"
          );
          dailySent = true;
        } catch (err) {
          if (!force) {
            await deleteScheduledJobRun(dailyJobKey).catch(() => undefined);
          }
          throw err;
        }
      }
    }

    // 2. Kirim Rangkuman Bulanan otomatis bila hari ini tanggal terakhir bulan tersebut
    if (isMonthEnd) {
      if (!force && (await hasScheduledJobRun(monthlyJobKey))) {
        monthlySkipped = true;
      } else {
        const reserved = force
          ? true
          : await recordScheduledJobRun({
              jobKey: monthlyJobKey,
              jobType: "monthly_summary",
              targetDate: todayWib,
              metadata: { monthKey, triggeredBy: "daily_summary_month_end" },
            });

        if (!reserved) {
          monthlySkipped = true;
        } else {
          try {
            await sendMonthlySummaryToChat(allowedUserId, monthKey, true);
            monthlySent = true;
          } catch (err) {
            if (!force) {
              await deleteScheduledJobRun(monthlyJobKey).catch(() => undefined);
            }
            throw err;
          }
        }
      }
    }

    return NextResponse.json(
      {
        ok: true,
        dateWib: todayWib,
        monthKey,
        isLastDayOfMonth: isMonthEnd,
        daily: { sent: dailySent, skipped: dailySkipped },
        monthly: { sent: monthlySent, skipped: monthlySkipped },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(
      "[api/cron/daily-summary] Error:",
      sanitizeDbErrorMessage(error)
    );
    return NextResponse.json(
      { ok: false, error: "Gagal mengirim rangkuman harian/bulanan terjadwal." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  return handleDailySummaryCron(request);
}

export async function GET(request: Request) {
  return handleDailySummaryCron(request);
}
