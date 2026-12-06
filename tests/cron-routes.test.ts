import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const recordedJobs = new Set<string>();
const mockSendTelegramMessage = vi.fn();
const mockSendDailySummary = vi.fn();
const mockSendMonthlySummary = vi.fn();

vi.mock("@/lib/db", () => ({
  hasScheduledJobRun: vi.fn(async (jobKey: string) => recordedJobs.has(jobKey)),
  recordScheduledJobRun: vi.fn(async ({ jobKey }: { jobKey: string }) => {
    if (recordedJobs.has(jobKey)) return false;
    recordedJobs.add(jobKey);
    return true;
  }),
  deleteScheduledJobRun: vi.fn(async (jobKey: string) => {
    recordedJobs.delete(jobKey);
  }),
  sanitizeDbErrorMessage: (err: unknown) =>
    err instanceof Error ? err.message : String(err),
}));

vi.mock("@/lib/telegram/client", () => ({
  sendTelegramMessage: (...args: unknown[]) => mockSendTelegramMessage(...args),
}));

vi.mock("@/lib/telegram/handler", () => ({
  sendDailySummaryToChat: (...args: unknown[]) => mockSendDailySummary(...args),
  sendMonthlySummaryToChat: (...args: unknown[]) =>
    mockSendMonthlySummary(...args),
}));

import { GET as morningGet, POST as morningPost } from "@/app/api/cron/morning/route";
import { POST as dailySummaryPost } from "@/app/api/cron/daily-summary/route";
import { POST as monthlySummaryPost } from "@/app/api/cron/monthly-summary/route";

describe("Cron routes idempotency & security", () => {
  const originalCronSecret = process.env.CRON_SECRET;
  const originalBotToken = process.env.TELEGRAM_BOT_TOKEN;
  const originalWebhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const originalAllowedUserId = process.env.TELEGRAM_ALLOWED_USER_ID;

  beforeEach(() => {
    vi.clearAllMocks();
    recordedJobs.clear();
    process.env.CRON_SECRET = "cron-secret-test-value-123456";
    process.env.TELEGRAM_BOT_TOKEN = "dummy-bot-token";
    process.env.TELEGRAM_WEBHOOK_SECRET = "dummy-webhook-secret";
    process.env.TELEGRAM_ALLOWED_USER_ID = "999001";
    mockSendTelegramMessage.mockResolvedValue(undefined);
    mockSendDailySummary.mockResolvedValue({
      totalAmount: 50000,
      transactionCount: 2,
      dateStr: "2026-12-07",
    });
    mockSendMonthlySummary.mockResolvedValue({
      totalAmount: 150000,
      transactionCount: 5,
      monthKey: "2026-12",
    });
  });

  afterEach(() => {
    process.env.CRON_SECRET = originalCronSecret;
    process.env.TELEGRAM_BOT_TOKEN = originalBotToken;
    process.env.TELEGRAM_WEBHOOK_SECRET = originalWebhookSecret;
    process.env.TELEGRAM_ALLOWED_USER_ID = originalAllowedUserId;
    vi.useRealTimers();
  });

  it("menolak request cron tanpa header secret yang valid (401)", async () => {
    const req = new Request("http://localhost:3000/api/cron/morning", {
      method: "POST",
    });
    const res = await morningPost(req);
    expect(res.status).toBe(401);
    expect(mockSendTelegramMessage).not.toHaveBeenCalled();
  });

  it("mengirim pesan pagi hanya sekali per tanggal WIB (panggilan kedua di-skip)", async () => {
    const makeReq = () =>
      new Request("http://localhost:3000/api/cron/morning", {
        method: "POST",
        headers: { "x-cron-secret": "cron-secret-test-value-123456" },
      });

    const firstRes = await morningPost(makeReq());
    const firstBody = (await firstRes.json()) as { sent?: boolean; skipped?: boolean };
    expect(firstRes.status).toBe(200);
    expect(firstBody.sent).toBe(true);
    expect(mockSendTelegramMessage).toHaveBeenCalledTimes(1);

    const secondRes = await morningPost(makeReq());
    const secondBody = (await secondRes.json()) as {
      sent?: boolean;
      skipped?: boolean;
      reason?: string;
    };
    expect(secondRes.status).toBe(200);
    expect(secondBody.skipped).toBe(true);
    expect(secondBody.reason).toBe("already_sent_today");
    expect(mockSendTelegramMessage).toHaveBeenCalledTimes(1);
  });

  it("mengirim rangkuman harian + bulanan pada tanggal terakhir Februari kabisat tanpa duplikasi", async () => {
    vi.useFakeTimers();
    // 2028-02-29 23:59 WIB = 2028-02-29T16:59:00.000Z
    vi.setSystemTime(new Date("2028-02-29T16:59:00.000Z"));

    const makeReq = () =>
      new Request("http://localhost:3000/api/cron/daily-summary", {
        method: "POST",
        headers: { Authorization: "Bearer cron-secret-test-value-123456" },
      });

    const firstRes = await dailySummaryPost(makeReq());
    const firstBody = (await firstRes.json()) as {
      isLastDayOfMonth: boolean;
      daily: { sent: boolean; skipped: boolean };
      monthly: { sent: boolean; skipped: boolean };
    };

    expect(firstRes.status).toBe(200);
    expect(firstBody.isLastDayOfMonth).toBe(true);
    expect(firstBody.daily.sent).toBe(true);
    expect(firstBody.monthly.sent).toBe(true);
    expect(mockSendDailySummary).toHaveBeenCalledTimes(1);
    expect(mockSendMonthlySummary).toHaveBeenCalledTimes(1);

    // Panggilan ulang oleh scheduler tidak boleh mengirim dobel
    const secondRes = await dailySummaryPost(makeReq());
    const secondBody = (await secondRes.json()) as {
      daily: { sent: boolean; skipped: boolean };
      monthly: { sent: boolean; skipped: boolean };
    };
    expect(secondRes.status).toBe(200);
    expect(secondBody.daily.skipped).toBe(true);
    expect(secondBody.monthly.skipped).toBe(true);
    expect(mockSendDailySummary).toHaveBeenCalledTimes(1);
    expect(mockSendMonthlySummary).toHaveBeenCalledTimes(1);

    // Panggilan ke endpoint mandiri /api/cron/monthly-summary pada bulan yang sama juga harus di-skip
    const standaloneRes = await monthlySummaryPost(
      new Request("http://localhost:3000/api/cron/monthly-summary", {
        method: "POST",
        headers: { "x-cron-secret": "cron-secret-test-value-123456" },
      })
    );
    const standaloneBody = (await standaloneRes.json()) as {
      skipped?: boolean;
      reason?: string;
    };
    expect(standaloneRes.status).toBe(200);
    expect(standaloneBody.skipped).toBe(true);
    expect(standaloneBody.reason).toBe("already_sent_this_month");
    expect(mockSendMonthlySummary).toHaveBeenCalledTimes(1);
  });

  it("hanya mengirim rangkuman harian (tanpa bulanan) pada 28 Feb di tahun kabisat 2028 dan mengirim keduanya pada 28 Feb tahun biasa 2026 serta 30 April", async () => {
    vi.useFakeTimers();

    // 28 Feb 2028 (tahun kabisat -> BUKAN hari terakhir!)
    vi.setSystemTime(new Date("2028-02-28T16:59:00.000Z"));
    const feb28Leap = await dailySummaryPost(
      new Request("http://localhost:3000/api/cron/daily-summary", {
        method: "POST",
        headers: { "x-cron-secret": "cron-secret-test-value-123456" },
      })
    );
    const bodyLeap = (await feb28Leap.json()) as {
      isLastDayOfMonth: boolean;
      daily: { sent: boolean };
      monthly: { sent: boolean };
    };
    expect(bodyLeap.isLastDayOfMonth).toBe(false);
    expect(bodyLeap.daily.sent).toBe(true);
    expect(bodyLeap.monthly.sent).toBe(false);

    // 28 Feb 2026 (tahun biasa -> hari terakhir!)
    vi.setSystemTime(new Date("2026-02-28T16:59:00.000Z"));
    const feb28Regular = await dailySummaryPost(
      new Request("http://localhost:3000/api/cron/daily-summary", {
        method: "POST",
        headers: { "x-cron-secret": "cron-secret-test-value-123456" },
      })
    );
    const bodyRegular = (await feb28Regular.json()) as {
      isLastDayOfMonth: boolean;
      monthly: { sent: boolean };
    };
    expect(bodyRegular.isLastDayOfMonth).toBe(true);
    expect(bodyRegular.monthly.sent).toBe(true);

    // 30 April 2026 (bulan 30 hari -> hari terakhir!)
    vi.setSystemTime(new Date("2026-04-30T16:59:00.000Z"));
    const apr30 = await dailySummaryPost(
      new Request("http://localhost:3000/api/cron/daily-summary", {
        method: "POST",
        headers: { "x-cron-secret": "cron-secret-test-value-123456" },
      })
    );
    const bodyApr30 = (await apr30.json()) as {
      isLastDayOfMonth: boolean;
      monthly: { sent: boolean };
    };
    expect(bodyApr30.isLastDayOfMonth).toBe(true);
    expect(bodyApr30.monthly.sent).toBe(true);
  });

  it("tidak mengunci scheduled_job_runs bila env Telegram bermasalah atau pengiriman gagal (mendukung retry)", async () => {
    delete process.env.TELEGRAM_ALLOWED_USER_ID;

    const failedEnvRes = await morningGet(
      new Request("http://localhost:3000/api/cron/morning", {
        method: "GET",
        headers: { "x-cron-secret": "cron-secret-test-value-123456" },
      })
    );
    expect(failedEnvRes.status).toBe(500);
    expect(recordedJobs.size).toBe(0);

    // Setelah env diperbaiki, jika kirim Telegram sempat gagal lalu dicoba lagi -> tetap bisa terkirim
    process.env.TELEGRAM_ALLOWED_USER_ID = "999001";
    mockSendTelegramMessage.mockRejectedValueOnce(new Error("Temporary network error"));
    const failedSendRes = await morningPost(
      new Request("http://localhost:3000/api/cron/morning", {
        method: "POST",
        headers: { "x-cron-secret": "cron-secret-test-value-123456" },
      })
    );
    expect(failedSendRes.status).toBe(500);
    expect(recordedJobs.size).toBe(0);

    const retryRes = await morningPost(
      new Request("http://localhost:3000/api/cron/morning", {
        method: "POST",
        headers: { "x-cron-secret": "cron-secret-test-value-123456" },
      })
    );
    const retryBody = (await retryRes.json()) as { sent?: boolean };
    expect(retryRes.status).toBe(200);
    expect(retryBody.sent).toBe(true);
  });
});
