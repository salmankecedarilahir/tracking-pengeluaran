import type {
  CategoryWithSubcategories,
  ExpenseSummary,
  MonthlyRecommendationResult,
} from "@/types/expense";
import { formatPercentage, formatRupiah } from "@/lib/currency";
import {
  formatIndonesianFullDate,
  formatIndonesianMonthYear,
  formatWibTime,
} from "@/lib/datetime";
import type { InlineKeyboardMarkup, ReplyKeyboardMarkup } from "./types";

export const BTN_INPUT_PENGELUARAN = "➕ Input Pengeluaran";
export const BTN_HARI_INI = "📊 Hari Ini";
export const BTN_BULAN_INI = "🗓️ Bulan Ini";
export const BTN_BATAL = "❌ Batal";

export function buildPersistentReplyKeyboard(): ReplyKeyboardMarkup {
  return {
    keyboard: [
      [{ text: BTN_INPUT_PENGELUARAN }],
      [{ text: BTN_HARI_INI }, { text: BTN_BULAN_INI }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

export function buildWelcomeInlineKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{ text: BTN_INPUT_PENGELUARAN, callback_data: "action:input" }],
      [
        { text: "📊 Rangkuman Hari Ini", callback_data: "action:today" },
        { text: "🗓️ Rangkuman Bulan Ini", callback_data: "action:month" },
      ],
      [{ text: "❓ Bantuan", callback_data: "action:help" }],
    ],
  };
}

export function buildMorningInlineKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{ text: BTN_INPUT_PENGELUARAN, callback_data: "action:input" }],
    ],
  };
}

export function buildAfterSaveInlineKeyboard(): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [{ text: "➕ Input Lagi", callback_data: "action:input" }],
      [{ text: "📊 Rangkuman Hari Ini", callback_data: "action:today" }],
    ],
  };
}

export function buildCategoryKeyboard(
  catalog: readonly CategoryWithSubcategories[]
): InlineKeyboardMarkup {
  const rows = catalog.map((cat) => [
    {
      text: `${cat.emoji} ${cat.name}`,
      callback_data: `cat:${cat.id}`,
    },
  ]);
  rows.push([{ text: "❌ Batal", callback_data: "action:cancel" }]);
  return { inline_keyboard: rows };
}

export function buildSubcategoryKeyboard(
  category: CategoryWithSubcategories
): InlineKeyboardMarkup {
  const rows = category.subcategories.map((sub) => [
    {
      text: sub.name,
      callback_data: `sub:${sub.id}`,
    },
  ]);
  rows.push([
    { text: "⬅️ Kembali", callback_data: "action:back_categories" },
    { text: "❌ Batal", callback_data: "action:cancel" },
  ]);
  return { inline_keyboard: rows };
}

export function formatWelcomeMessage(): string {
  return [
    "Halo! 👋",
    "Saya siap membantu kamu mencatat dan memantau pengeluaran sehari-hari.",
    "",
    "Tekan tombol Input Pengeluaran atau ketik /input untuk mulai mencatat.",
    "",
    "Perintah cepat lainnya:",
    "• /hari — Rangkuman hari ini",
    "• /kemarin — Total final sehari penuh kemarin",
    "• /bulan — Rangkuman bulan ini",
    "• /batal — Batalkan proses input",
    "• /bantuan — Petunjuk lengkap",
  ].join("\n");
}

export function formatHelpMessage(): string {
  return [
    "📘 PANDUAN BOT PENGELUARAN",
    "",
    "Cara mencatat pengeluaran:",
    "1. Tekan tombol \"➕ Input Pengeluaran\", atau ketik /input atau input.",
    "2. Pilih kategori utama (Primer, Sekunder, atau Tersier).",
    "3. Pilih subkategori.",
    "4. Ketik nominal bulat dalam Rupiah (contoh: 25000 atau 25.000).",
    "",
    "Daftar perintah:",
    "• /start — Menampilkan sambutan dan menu",
    "• /input — Mulai mencatat pengeluaran",
    "• /hari — Rangkuman hari ini (atau /hari YYYY-MM-DD untuk tanggal tertentu)",
    "• /kemarin — Total final sehari penuh untuk tanggal kemarin",
    "• /bulan — Rangkuman bulan ini (atau /bulan YYYY-MM untuk bulan tertentu)",
    "• /batal — Membatalkan proses input yang sedang berjalan",
    "• /bantuan — Menampilkan panduan ini",
    "",
    "Semua waktu dan tanggal menggunakan zona waktu WIB (Asia/Jakarta).",
  ].join("\n");
}

export function formatMorningMessage(): string {
  return [
    "Selamat pagi! ☀️",
    "",
    "Semoga harimu berjalan lancar. Jangan lupa catat setiap pengeluaranmu hari ini, ya.",
    "",
    "Tekan tombol di bawah untuk mulai mencatat.",
  ].join("\n");
}

export function formatAskAmountMessage(
  categoryName: string,
  subcategoryName: string
): string {
  return [
    `Kategori: ${categoryName}`,
    `Subkategori: ${subcategoryName}`,
    "",
    "Masukkan nominal pengeluaran dalam Rupiah (angka bulat).",
    "Contoh: 25000 atau 25.000",
    "",
    "Ketik /batal untuk membatalkan.",
  ].join("\n");
}

export function formatExpenseSavedMessage(params: {
  categoryName: string;
  subcategoryName: string;
  amount: number;
  occurredAt: Date | string;
}): string {
  return [
    "✅ Pengeluaran berhasil dicatat!",
    "",
    `Kategori: ${params.categoryName}`,
    `Subkategori: ${params.subcategoryName}`,
    `Nominal: ${formatRupiah(params.amount)}`,
    `Waktu: ${formatWibTime(params.occurredAt)}`,
  ].join("\n");
}

export function formatDailySummaryMessage(params: {
  dateStr: string;
  summary: ExpenseSummary;
  mode: "scheduled_cutoff" | "live_today" | "final_past_day";
  generatedAt?: Date;
}): string {
  const { dateStr, summary, mode, generatedAt = new Date() } = params;
  const fullDateLabel = formatIndonesianFullDate(dateStr);
  const generatedTimeWib = formatWibTime(generatedAt);

  const title =
    mode === "final_past_day"
      ? "📊 RANGKUMAN FINAL PENGELUARAN HARIAN"
      : "📊 RANGKUMAN PENGELUARAN HARI INI";

  if (summary.transactionCount === 0) {
    const lines = [
      title,
      fullDateLabel,
      "",
      "Total: Rp0",
      "Total transaksi: 0",
      "",
      mode === "final_past_day"
        ? "Tidak ada pengeluaran yang tercatat sepanjang tanggal tersebut."
        : "Belum ada pengeluaran yang tercatat hari ini.",
    ];

    if (mode === "scheduled_cutoff") {
      lines.push(
        "",
        `ℹ️ Rangkuman ini mencakup transaksi yang tercatat hingga ${generatedTimeWib}. Jika ada transaksi setelahnya hingga pukul 00.00 WIB, transaksi tetap tercatat pada tanggal ${fullDateLabel}. Gunakan /kemarin besok atau /hari ${dateStr} untuk melihat total final sehari penuh.`
      );
    } else if (mode === "live_today") {
      lines.push("", `🕒 Data per ${generatedTimeWib}.`);
    }

    return lines.join("\n");
  }

  const lines: string[] = [
    title,
    fullDateLabel,
    "",
    `Total: ${formatRupiah(summary.totalAmount)}`,
    "",
  ];

  for (const cat of summary.categories) {
    if (cat.totalAmount <= 0) continue;
    lines.push(`${cat.emoji} ${cat.categoryName}: ${formatRupiah(cat.totalAmount)}`);
    for (const sub of cat.subcategories) {
      if (sub.totalAmount <= 0) continue;
      lines.push(`• ${sub.subcategoryName}: ${formatRupiah(sub.totalAmount)}`);
    }
    lines.push("");
  }

  lines.push(`Total transaksi: ${summary.transactionCount}`);

  if (mode === "scheduled_cutoff") {
    lines.push(
      "",
      `ℹ️ Rangkuman ini mencakup transaksi yang tercatat sampai ${generatedTimeWib}. Transaksi setelah pesan ini tetap masuk pada tanggal ${fullDateLabel} dan tampil lengkap di dashboard. Untuk total final sehari penuh, gunakan /kemarin besok atau /hari ${dateStr}.`,
      "",
      "Terima kasih sudah rajin mencatat hari ini. Selamat beristirahat! 🌙"
    );
  } else if (mode === "live_today") {
    lines.push("", `🕒 Data per ${generatedTimeWib}.`);
  } else {
    lines.push("", "✅ Total final sehari penuh (00.00–23.59 WIB).");
  }

  return lines.join("\n");
}

export function formatMonthlySummaryMessage(params: {
  monthKey: string;
  summary: ExpenseSummary;
  insights: MonthlyRecommendationResult;
  isScheduledEndOfMonth: boolean;
  generatedAt?: Date;
}): string {
  const {
    monthKey,
    summary,
    insights,
    isScheduledEndOfMonth,
    generatedAt = new Date(),
  } = params;
  const monthLabel = formatIndonesianMonthYear(monthKey);
  const generatedTimeWib = formatWibTime(generatedAt);

  if (summary.transactionCount === 0) {
    const lines = [
      "🗓️ RANGKUMAN PENGELUARAN BULANAN",
      monthLabel,
      "",
      "Total: Rp0",
      "Total transaksi: 0",
      "",
      "Belum ada pengeluaran yang tercatat pada bulan ini.",
      "",
      "💡 Rekomendasi:",
      ...insights.recommendations.map((rec) => `• ${rec}`),
    ];
    if (isScheduledEndOfMonth) {
      lines.push(
        "",
        `ℹ️ Rangkuman ini disusun pada ${generatedTimeWib}. Transaksi setelah waktu tersebut hingga pergantian bulan tetap dicatat sesuai tanggal aslinya dan dapat dicek ulang lewat /bulan ${monthKey}.`
      );
    }
    return lines.join("\n");
  }

  const lines: string[] = [
    "🗓️ RANGKUMAN PENGELUARAN BULANAN",
    monthLabel,
    "",
    `Total: ${formatRupiah(summary.totalAmount)}`,
    `Total transaksi: ${summary.transactionCount}`,
    "",
  ];

  for (const cat of summary.categories) {
    lines.push(
      `${cat.emoji} ${cat.categoryName}: ${formatRupiah(cat.totalAmount)} (${formatPercentage(cat.percentage)})`
    );
    const activeSubs = cat.subcategories.filter((s) => s.totalAmount > 0);
    if (activeSubs.length === 0) {
      lines.push("• Belum ada pengeluaran");
    } else {
      for (const sub of activeSubs) {
        lines.push(
          `• ${sub.subcategoryName}: ${formatRupiah(sub.totalAmount)} (${sub.transactionCount}x)`
        );
      }
    }
    lines.push("");
  }

  if (summary.topCategory || summary.topSubcategory) {
    lines.push("📌 Sorotan Utama:");
    if (summary.topCategory) {
      lines.push(
        `• Kategori terbesar: ${summary.topCategory.categoryName} (${formatRupiah(summary.topCategory.totalAmount)} / ${formatPercentage(summary.topCategory.percentage)})`
      );
    }
    if (summary.topSubcategory) {
      lines.push(
        `• Subkategori terbesar: ${summary.topSubcategory.subcategoryName} (${summary.topSubcategory.categoryName}) — ${formatRupiah(summary.topSubcategory.totalAmount)}`
      );
    }
    lines.push("");
  }

  lines.push("💡 Rekomendasi:");
  for (const rec of insights.recommendations) {
    lines.push(`• ${rec}`);
  }

  if (isScheduledEndOfMonth) {
    lines.push(
      "",
      `ℹ️ Rangkuman akhir bulan ini mencakup transaksi yang tercatat sampai ${generatedTimeWib}. Untuk memeriksa total final bulan ${monthLabel} kapan saja, ketik /bulan ${monthKey}.`
    );
  }

  return lines.join("\n");
}
