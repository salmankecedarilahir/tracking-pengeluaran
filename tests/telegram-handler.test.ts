import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CATEGORY_CATALOG } from "@/lib/categories";
import type { TelegramUpdate } from "@/lib/telegram/types";

const mockSendMessage = vi.fn();
const mockAnswerCallback = vi.fn();
const mockClaimUpdate = vi.fn();
const mockCompleteUpdate = vi.fn();
const mockReleaseUpdate = vi.fn();
const mockFetchCatalog = vi.fn();
const mockGetSession = vi.fn();
const mockUpsertSession = vi.fn();
const mockSaveTelegramExpense = vi.fn();
const mockFetchExpensesInRange = vi.fn();

vi.mock("@/lib/telegram/client", () => ({
  sendTelegramMessage: (...args: unknown[]) => mockSendMessage(...args),
  answerTelegramCallbackQuery: (...args: unknown[]) =>
    mockAnswerCallback(...args),
  sanitizeTelegramErrorMessage: (err: unknown) =>
    (err instanceof Error ? err.message : String(err)).replace(
      /\/bot[^/\s]+/gi,
      "/bot[REDACTED_TOKEN]"
    ),
}));

vi.mock("@/lib/db", () => ({
  claimTelegramUpdate: (...args: unknown[]) => mockClaimUpdate(...args),
  completeTelegramUpdate: (...args: unknown[]) => mockCompleteUpdate(...args),
  releaseTelegramUpdate: (...args: unknown[]) => mockReleaseUpdate(...args),
  fetchCategoryCatalog: (...args: unknown[]) => mockFetchCatalog(...args),
  getTelegramSession: (...args: unknown[]) => mockGetSession(...args),
  upsertTelegramSession: (...args: unknown[]) => mockUpsertSession(...args),
  saveTelegramExpenseAndResetSession: (...args: unknown[]) =>
    mockSaveTelegramExpense(...args),
  fetchExpensesInRange: (...args: unknown[]) =>
    mockFetchExpensesInRange(...args),
  sanitizeDbErrorMessage: (err: unknown) =>
    err instanceof Error ? err.message : String(err),
}));

import { handleTelegramUpdate } from "@/lib/telegram/handler";

describe("handleTelegramUpdate (keamanan, alur input, idempotensi, error handling)", () => {
  const originalAllowedId = process.env.TELEGRAM_ALLOWED_USER_ID;
  const originalBotToken = process.env.TELEGRAM_BOT_TOKEN;
  const originalWebhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TELEGRAM_ALLOWED_USER_ID = "999001";
    process.env.TELEGRAM_BOT_TOKEN = "dummy-token";
    process.env.TELEGRAM_WEBHOOK_SECRET = "dummy-secret";

    mockClaimUpdate.mockResolvedValue(true);
    mockCompleteUpdate.mockResolvedValue(undefined);
    mockReleaseUpdate.mockResolvedValue(undefined);
    mockFetchCatalog.mockResolvedValue(DEFAULT_CATEGORY_CATALOG);
    mockUpsertSession.mockResolvedValue(undefined);
    mockSendMessage.mockResolvedValue(undefined);
    mockAnswerCallback.mockResolvedValue(undefined);
  });

  afterEach(() => {
    process.env.TELEGRAM_ALLOWED_USER_ID = originalAllowedId;
    process.env.TELEGRAM_BOT_TOKEN = originalBotToken;
    process.env.TELEGRAM_WEBHOOK_SECRET = originalWebhookSecret;
  });

  it("menolak pengguna Telegram yang bukan pemilik dan tidak menyentuh database", async () => {
    const update: TelegramUpdate = {
      update_id: 1001,
      message: {
        message_id: 1,
        from: { id: 123456, username: "penyusup" },
        chat: { id: 123456, type: "private" },
        date: 1700000000,
        text: "/hari",
      },
    };

    const result = await handleTelegramUpdate(update);
    expect(result.status).toBe("unauthorized_user");
    expect(mockClaimUpdate).not.toHaveBeenCalled();
    expect(mockFetchExpensesInRange).not.toHaveBeenCalled();
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        chatId: 123456,
        text: expect.stringContaining("pribadi"),
      })
    );
  });

  it("mengabaikan update_id duplikat agar transaksi tidak tersimpan dua kali", async () => {
    mockClaimUpdate.mockResolvedValueOnce(false);

    const update: TelegramUpdate = {
      update_id: 1002,
      message: {
        message_id: 2,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "25000",
      },
    };

    const result = await handleTelegramUpdate(update);
    expect(result.status).toBe("duplicate_ignored");
    expect(mockSaveTelegramExpense).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("memvalidasi nominal tidak valid dan mempertahankan sesi di langkah awaiting_amount", async () => {
    mockGetSession.mockResolvedValueOnce({
      telegram_user_id: 999001,
      chat_id: 999001,
      step: "awaiting_amount",
      selected_category_id: "primer",
      selected_subcategory_id: "primer_makanan",
      updated_at: new Date().toISOString(),
    });

    const update: TelegramUpdate = {
      update_id: 1003,
      message: {
        message_id: 3,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "25.5",
      },
    };

    const result = await handleTelegramUpdate(update);
    expect(result.status).toBe("ok");
    expect(mockSaveTelegramExpense).not.toHaveBeenCalled();
    expect(mockUpsertSession).not.toHaveBeenCalled(); // Tetap awaiting_amount
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("Format nominal tidak valid"),
      })
    );
  });

  it("menyimpan transaksi secara atomik dan mengirim konfirmasi lengkap saat nominal valid", async () => {
    mockGetSession.mockResolvedValueOnce({
      telegram_user_id: 999001,
      chat_id: 999001,
      step: "awaiting_amount",
      selected_category_id: "primer",
      selected_subcategory_id: "primer_makanan",
      updated_at: new Date().toISOString(),
    });
    mockSaveTelegramExpense.mockResolvedValueOnce({
      expense: {
        id: "exp-1",
        category_id: "primer",
        subcategory_id: "primer_makanan",
        amount: 25000,
        note: null,
        source: "telegram",
        occurred_at: "2026-12-07T05:30:00.000Z",
        created_at: "2026-12-07T05:30:00.000Z",
        updated_at: "2026-12-07T05:30:00.000Z",
      },
      duplicate: false,
    });

    const update: TelegramUpdate = {
      update_id: 1004,
      message: {
        message_id: 4,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "25.000",
      },
    };

    const result = await handleTelegramUpdate(update);
    expect(result.status).toBe("ok");
    expect(mockSaveTelegramExpense).toHaveBeenCalledWith(
      expect.objectContaining({
        telegramUserId: 999001,
        chatId: 999001,
        category_id: "primer",
        subcategory_id: "primer_makanan",
        amount: 25000,
        telegram_update_id: 1004,
        telegram_message_id: 4,
      })
    );
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("✅ Pengeluaran berhasil dicatat!"),
      })
    );
  });

  it("TIDAK mengirim konfirmasi sukses bila penyimpanan ke database gagal", async () => {
    mockGetSession.mockResolvedValueOnce({
      telegram_user_id: 999001,
      chat_id: 999001,
      step: "awaiting_amount",
      selected_category_id: "primer",
      selected_subcategory_id: "primer_makanan",
      updated_at: new Date().toISOString(),
    });
    mockSaveTelegramExpense.mockRejectedValueOnce(
      new Error("Neon connection timeout")
    );

    const update: TelegramUpdate = {
      update_id: 1005,
      message: {
        message_id: 5,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "25000",
      },
    };

    const result = await handleTelegramUpdate(update);
    expect(result.status).toBe("error_notified");
    expect(mockReleaseUpdate).toHaveBeenCalledWith(1005);
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("Transaksi belum tersimpan"),
      })
    );
    expect(mockSendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("✅ Pengeluaran berhasil dicatat!"),
      })
    );
  });

  it("memproses tombol reply keyboard '📊 Hari Ini' dan '🗓️ Bulan Ini' tanpa error format", async () => {
    mockFetchExpensesInRange.mockResolvedValue([]);

    const todayBtnUpdate: TelegramUpdate = {
      update_id: 1006,
      message: {
        message_id: 6,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "📊 Hari Ini",
      },
    };
    const resToday = await handleTelegramUpdate(todayBtnUpdate);
    expect(resToday.status).toBe("ok");
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("RANGKUMAN PENGELUARAN HARI INI"),
      })
    );

    const monthBtnUpdate: TelegramUpdate = {
      update_id: 1007,
      message: {
        message_id: 7,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "🗓️ Bulan Ini",
      },
    };
    const resMonth = await handleTelegramUpdate(monthBtnUpdate);
    expect(resMonth.status).toBe("ok");
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("RANGKUMAN PENGELUARAN BULANAN"),
      })
    );
  });

  it("menjalankan alur penuh /start -> input -> pilih kategori -> subkategori -> /batal dan /kemarin + /bantuan", async () => {
    mockFetchExpensesInRange.mockResolvedValue([]);

    // 1. /start
    const startRes = await handleTelegramUpdate({
      update_id: 2001,
      message: {
        message_id: 10,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "/start",
      },
    });
    expect(startRes.status).toBe("ok");
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining("Halo!") })
    );

    // 2. ketik `input` -> tampilkan 3 kategori
    const inputRes = await handleTelegramUpdate({
      update_id: 2002,
      message: {
        message_id: 11,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "input",
      },
    });
    expect(inputRes.status).toBe("ok");
    expect(mockUpsertSession).toHaveBeenCalledWith(
      expect.objectContaining({ step: "awaiting_category" })
    );

    // 3. callback pilih kategori Sekunder
    const catRes = await handleTelegramUpdate({
      update_id: 2003,
      callback_query: {
        id: "cb-1",
        from: { id: 999001 },
        message: {
          message_id: 12,
          chat: { id: 999001, type: "private" },
          date: 1700000000,
        },
        data: "cat:sekunder",
      },
    });
    expect(catRes.status).toBe("ok");
    expect(mockUpsertSession).toHaveBeenCalledWith(
      expect.objectContaining({
        step: "awaiting_subcategory",
        selectedCategoryId: "sekunder",
      })
    );

    // 4. callback pilih subkategori Nongkrong (Sekunder)
    const subRes = await handleTelegramUpdate({
      update_id: 2004,
      callback_query: {
        id: "cb-2",
        from: { id: 999001 },
        message: {
          message_id: 13,
          chat: { id: 999001, type: "private" },
          date: 1700000000,
        },
        data: "sub:sekunder_nongkrong",
      },
    });
    expect(subRes.status).toBe("ok");
    expect(mockUpsertSession).toHaveBeenCalledWith(
      expect.objectContaining({
        step: "awaiting_amount",
        selectedCategoryId: "sekunder",
        selectedSubcategoryId: "sekunder_nongkrong",
      })
    );

    // 5. /batal -> reset ke idle
    const cancelRes = await handleTelegramUpdate({
      update_id: 2005,
      message: {
        message_id: 14,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "/batal",
      },
    });
    expect(cancelRes.status).toBe("ok");
    expect(mockUpsertSession).toHaveBeenCalledWith(
      expect.objectContaining({ step: "idle" })
    );

    // 6. /kemarin & /bantuan
    const yesterdayRes = await handleTelegramUpdate({
      update_id: 2006,
      message: {
        message_id: 15,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "/kemarin",
      },
    });
    expect(yesterdayRes.status).toBe("ok");
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("RANGKUMAN FINAL PENGELUARAN HARIAN"),
      })
    );

    const helpRes = await handleTelegramUpdate({
      update_id: 2007,
      message: {
        message_id: 16,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "/bantuan",
      },
    });
    expect(helpRes.status).toBe("ok");
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("PANDUAN BOT PENGELUARAN"),
      })
    );
  });

  it("TIDAK mengirim pesan menyesatkan 'Transaksi belum tersimpan' bila DB sukses tetapi kirim konfirmasi Telegram gagal", async () => {
    mockGetSession.mockResolvedValueOnce({
      telegram_user_id: 999001,
      chat_id: 999001,
      step: "awaiting_amount",
      selected_category_id: "primer",
      selected_subcategory_id: "primer_makanan",
      updated_at: new Date().toISOString(),
    });
    mockSaveTelegramExpense.mockResolvedValueOnce({
      expense: {
        id: "exp-2",
        category_id: "primer",
        subcategory_id: "primer_makanan",
        amount: 25000,
        note: null,
        source: "telegram",
        occurred_at: "2026-12-07T05:30:00.000Z",
        created_at: "2026-12-07T05:30:00.000Z",
        updated_at: "2026-12-07T05:30:00.000Z",
      },
      duplicate: false,
    });
    mockSendMessage.mockRejectedValueOnce(
      new Error("Telegram API sendMessage gagal: network timeout")
    );

    const result = await handleTelegramUpdate({
      update_id: 2008,
      message: {
        message_id: 17,
        from: { id: 999001 },
        chat: { id: 999001, type: "private" },
        date: 1700000000,
        text: "25000",
      },
    });

    expect(result.status).toBe("ok");
    expect(mockReleaseUpdate).not.toHaveBeenCalled();
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
    expect(mockSendMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining("Transaksi belum tersimpan"),
      })
    );
  });
});
