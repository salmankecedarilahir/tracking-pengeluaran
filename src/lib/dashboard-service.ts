import type { DashboardPayload } from "@/types/expense";
import {
  formatIndonesianFullDate,
  formatIndonesianMonthYear,
  getWibDateString,
  getWibDayBounds,
  getWibMonthBounds,
  getWibMonthKey,
  getWibParts,
  parseMonthKey,
  shiftMonthKey,
} from "./datetime";
import { generateMonthlyRecommendations } from "./recommendations";
import {
  buildDailySeries,
  buildExpenseSummary,
  enrichExpensesWithLabels,
} from "./summary";
import { fetchCategoryCatalog, fetchExpensesInRange } from "./db";

/**
 * Memuat seluruh data terintegrasi untuk dashboard website pada bulan tertentu (WIB).
 * Menggunakan sumber database Neon PostgreSQL yang sama persis dengan Telegram bot.
 */
export async function getDashboardData(
  requestedMonthKey?: string,
  now: Date = new Date()
): Promise<DashboardPayload> {
  const todayDateWib = getWibDateString(now);
  const currentMonthKey = getWibMonthKey(now);
  const monthKey =
    requestedMonthKey && parseMonthKey(requestedMonthKey)
      ? requestedMonthKey
      : currentMonthKey;

  const monthBounds = getWibMonthBounds(monthKey);
  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const prevMonthBounds = getWibMonthBounds(prevMonthKey);
  const todayBounds = getWibDayBounds(todayDateWib);

  const [fullCatalog, monthExpenses, prevMonthExpenses, todayExpenses] =
    await Promise.all([
      fetchCategoryCatalog(true),
      fetchExpensesInRange(monthBounds.startIso, monthBounds.endExclusiveIso),
      fetchExpensesInRange(
        prevMonthBounds.startIso,
        prevMonthBounds.endExclusiveIso
      ),
      fetchExpensesInRange(todayBounds.startIso, todayBounds.endExclusiveIso),
    ]);

  // Katalog aktif khusus dropdown input/edit
  const activeCatalog = fullCatalog
    .filter((cat) => cat.is_active)
    .map((cat) => ({
      ...cat,
      subcategories: cat.subcategories.filter((sub) => sub.is_active),
    }));

  const rawMonthlySummary = buildExpenseSummary(monthExpenses, fullCatalog);
  const activeCategoryIds = new Set(activeCatalog.map((c) => c.id));
  const activeSubcategoryIds = new Set(
    activeCatalog.flatMap((c) => c.subcategories.map((s) => s.id))
  );

  // Pertahankan subkategori non-aktif di rangkuman HANYA jika memiliki transaksi historis bulan ini
  const monthlySummary = {
    ...rawMonthlySummary,
    categories: rawMonthlySummary.categories
      .filter(
        (cat) => activeCategoryIds.has(cat.categoryId) || cat.totalAmount > 0
      )
      .map((cat) => ({
        ...cat,
        subcategories: cat.subcategories.filter(
          (sub) =>
            activeSubcategoryIds.has(sub.subcategoryId) || sub.totalAmount > 0
        ),
      })),
  };

  const prevMonthSummary = buildExpenseSummary(prevMonthExpenses, fullCatalog);
  const todaySummary = buildExpenseSummary(todayExpenses, fullCatalog);
  const dailySeries = buildDailySeries(monthExpenses, monthKey);

  const activeDaysCount = dailySeries.filter((d) => d.transactionCount > 0).length;

  const insights = generateMonthlyRecommendations({
    currentSummary: monthlySummary,
    previousMonthKey: prevMonthKey,
    previousSummary: prevMonthSummary,
    activeDaysCount,
  });

  // Hitung jumlah hari yang sudah berjalan untuk rata-rata harian yang akurat
  const wibNow = getWibParts(now);
  let elapsedDaysInMonth = monthBounds.daysInMonth;
  if (monthKey === currentMonthKey) {
    elapsedDaysInMonth = Math.max(1, wibNow.day);
  } else if (monthKey > currentMonthKey) {
    elapsedDaysInMonth = 0;
  }

  const dailyAverage =
    elapsedDaysInMonth > 0
      ? Math.round(monthlySummary.totalAmount / elapsedDaysInMonth)
      : 0;

  const enrichedExpenses = enrichExpensesWithLabels(monthExpenses, fullCatalog);

  return {
    monthKey,
    monthLabel: formatIndonesianMonthYear(monthKey),
    todayDateWib,
    todayLabel: formatIndonesianFullDate(todayDateWib),
    daysInMonth: monthBounds.daysInMonth,
    elapsedDaysInMonth,
    dailyAverage,
    categoriesCatalog: activeCatalog,
    todaySummary,
    monthlySummary,
    dailySeries,
    insights,
    expenses: enrichedExpenses,
  };
}
