import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORY_CATALOG } from "@/lib/categories";
import { generateMonthlyRecommendations } from "@/lib/recommendations";
import { buildExpenseSummary } from "@/lib/summary";
import { sanitizeTelegramErrorMessage } from "@/lib/telegram/client";
import {
  formatDailySummaryMessage,
  formatExpenseSavedMessage,
  formatMonthlySummaryMessage,
  formatMorningMessage,
  formatWelcomeMessage,
} from "@/lib/telegram/formatters";
import type { ExpenseRecord } from "@/types/expense";

describe("Telegram message formatters", () => {
  it("memformat pesan konfirmasi simpan pengeluaran dengan waktu WIB", () => {
    const msg = formatExpenseSavedMessage({
      categoryName: "Primer",
      subcategoryName: "Makanan",
      amount: 25000,
      occurredAt: "2026-12-07T05:30:00.000Z", // 12.30 WIB
    });

    expect(msg).toContain("✅ Pengeluaran berhasil dicatat!");
    expect(msg).toContain("Kategori: Primer");
    expect(msg).toContain("Subkategori: Makanan");
    expect(msg).toContain("Nominal: Rp25.000");
    expect(msg).toContain("Waktu: 12.30 WIB");
  });

  it("memformat rangkuman harian pukul 23.59 WIB lengkap dengan rincian & keterangan cutoff", () => {
    const expenses: ExpenseRecord[] = [
      {
        id: "1",
        category_id: "primer",
        subcategory_id: "primer_makanan",
        amount: 35000,
        note: null,
        source: "telegram",
        occurred_at: "2026-12-07T05:00:00.000Z",
        created_at: "2026-12-07T05:00:00.000Z",
        updated_at: "2026-12-07T05:00:00.000Z",
      },
      {
        id: "2",
        category_id: "primer",
        subcategory_id: "primer_minuman",
        amount: 15000,
        note: null,
        source: "telegram",
        occurred_at: "2026-12-07T06:00:00.000Z",
        created_at: "2026-12-07T06:00:00.000Z",
        updated_at: "2026-12-07T06:00:00.000Z",
      },
      {
        id: "3",
        category_id: "sekunder",
        subcategory_id: "sekunder_jalan_sama_pacar",
        amount: 30000,
        note: null,
        source: "web",
        occurred_at: "2026-12-07T11:00:00.000Z",
        created_at: "2026-12-07T11:00:00.000Z",
        updated_at: "2026-12-07T11:00:00.000Z",
      },
      {
        id: "4",
        category_id: "tersier",
        subcategory_id: "tersier_rokok",
        amount: 20000,
        note: null,
        source: "telegram",
        occurred_at: "2026-12-07T13:00:00.000Z",
        created_at: "2026-12-07T13:00:00.000Z",
        updated_at: "2026-12-07T13:00:00.000Z",
      },
    ];

    const summary = buildExpenseSummary(expenses, DEFAULT_CATEGORY_CATALOG);
    const msg = formatDailySummaryMessage({
      dateStr: "2026-12-07",
      summary,
      mode: "scheduled_cutoff",
      generatedAt: new Date("2026-12-07T16:59:00.000Z"), // 23.59 WIB
    });

    expect(msg).toContain("Senin, 7 Desember 2026");
    expect(msg).toContain("Total: Rp100.000");
    expect(msg).toContain("🟢 Primer: Rp50.000");
    expect(msg).toContain("• Makanan: Rp35.000");
    expect(msg).toContain("• Minuman: Rp15.000");
    expect(msg).toContain("🟡 Sekunder: Rp30.000");
    expect(msg).toContain("• Jalan sama pacar: Rp30.000");
    expect(msg).toContain("🔵 Tersier: Rp20.000");
    expect(msg).toContain("• Rokok: Rp20.000");
    expect(msg).toContain("Total transaksi: 4");
    expect(msg).toContain("23.59 WIB");
    expect(msg).toContain("/kemarin");
    expect(msg).toContain("/hari 2026-12-07");
  });

  it("memformat hari kosong tanpa mengarang angka", () => {
    const empty = buildExpenseSummary([], DEFAULT_CATEGORY_CATALOG);
    const msg = formatDailySummaryMessage({
      dateStr: "2026-12-07",
      summary: empty,
      mode: "scheduled_cutoff",
      generatedAt: new Date("2026-12-07T16:59:00.000Z"),
    });

    expect(msg).toContain("Total: Rp0");
    expect(msg).toContain("Total transaksi: 0");
    expect(msg).toContain("Belum ada pengeluaran yang tercatat hari ini.");
  });

  it("memformat pesan sambutan, pagi, dan rangkuman bulanan dalam bahasa Indonesia", () => {
    expect(formatWelcomeMessage()).toContain("Input Pengeluaran");
    expect(formatMorningMessage()).toContain("Selamat pagi!");

    const empty = buildExpenseSummary([], DEFAULT_CATEGORY_CATALOG);
    const insights = generateMonthlyRecommendations({
      currentSummary: empty,
      previousMonthKey: "2026-11",
      previousSummary: null,
      activeDaysCount: 0,
    });
    const monthlyMsg = formatMonthlySummaryMessage({
      monthKey: "2026-12",
      summary: empty,
      insights,
      isScheduledEndOfMonth: true,
      generatedAt: new Date("2026-12-31T16:59:00.000Z"),
    });

    expect(monthlyMsg).toContain("Desember 2026");
    expect(monthlyMsg).toContain("💡 Rekomendasi:");
    expect(monthlyMsg).toContain("/bulan 2026-12");
  });

  it("menyensor bot token Telegram pada pesan error jaringan", () => {
    const err = new Error(
      "request to https://api.telegram.org/bot123456789:ABCDEF_secret_token/sendMessage failed"
    );
    const clean = sanitizeTelegramErrorMessage(err);
    expect(clean).toContain("/bot[REDACTED_TOKEN]/sendMessage");
    expect(clean).not.toContain("ABCDEF_secret_token");
  });
});
