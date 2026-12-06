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
}));

vi.mock("@/lib/telegram/client", () => ({
  sendTelegramMessage: (...args: unknown[]) => mockSendTelegramMessage(...args),
}));

vi.mock("@/lib/telegram/handler", () => ({
  sendDailySummaryToChat: (...args: unknown[]) => mockSendDailySummary(...args),
  sendMonthlySummaryToChat: (...args: unknown[]) =>
    mockSendMonthlySummary(...args),
}));

import { POST as morningPost } from "@/app/api/cron/morning/route";
import { POST as dailySummaryPost } from "@/app/api/cron/daily-summary/route";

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
  });
});
