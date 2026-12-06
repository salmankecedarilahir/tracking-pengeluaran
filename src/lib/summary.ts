import type {
  CategoryBreakdown,
  CategoryWithSubcategories,
  DailyPoint,
  ExpenseRecord,
  ExpenseSummary,
  ExpenseWithLabels,
  SubcategoryBreakdown,
} from "@/types/expense";
import { getDaysInMonth, getWibDateString, parseMonthKey } from "./datetime";

/**
 * Menghitung rangkuman pengeluaran berdasarkan daftar transaksi dan katalog kategori.
 * Setiap subkategori diagregasi berdasarkan `subcategory_id` unik sehingga
 * "Nongkrong" (Sekunder) dan "Nongkrong sama teman" (Tersier) tidak pernah tercampur.
 */
export function buildExpenseSummary(
  expenses: readonly ExpenseRecord[],
  catalog: readonly CategoryWithSubcategories[]
): ExpenseSummary {
  const totalAmount = expenses.reduce((sum, item) => sum + Number(item.amount), 0);
  const transactionCount = expenses.length;

  const categoryTotals = new Map<string, { amount: number; count: number }>();
  const subcategoryTotals = new Map<string, { amount: number; count: number }>();

  for (const expense of expenses) {
    const amt = Number(expense.amount);

    const existingCat = categoryTotals.get(expense.category_id) ?? {
      amount: 0,
      count: 0,
    };
    existingCat.amount += amt;
    existingCat.count += 1;
    categoryTotals.set(expense.category_id, existingCat);

    const existingSub = subcategoryTotals.get(expense.subcategory_id) ?? {
      amount: 0,
      count: 0,
    };
    existingSub.amount += amt;
    existingSub.count += 1;
    subcategoryTotals.set(expense.subcategory_id, existingSub);
  }

  const categories: CategoryBreakdown[] = catalog.map((cat) => {
    const catStats = categoryTotals.get(cat.id) ?? { amount: 0, count: 0 };
    const subcategories: SubcategoryBreakdown[] = cat.subcategories.map((sub) => {
      const subStats = subcategoryTotals.get(sub.id) ?? { amount: 0, count: 0 };
      return {
        subcategoryId: sub.id,
        subcategoryName: sub.name,
        categoryId: cat.id,
        categoryName: cat.name,
        totalAmount: subStats.amount,
        transactionCount: subStats.count,
        percentageOfCategory:
          catStats.amount > 0 ? (subStats.amount / catStats.amount) * 100 : 0,
        percentageOfTotal:
          totalAmount > 0 ? (subStats.amount / totalAmount) * 100 : 0,
      };
    });

    return {
      categoryId: cat.id,
      categoryName: cat.name,
      emoji: cat.emoji,
      color: cat.color,
      totalAmount: catStats.amount,
      transactionCount: catStats.count,
      percentage: totalAmount > 0 ? (catStats.amount / totalAmount) * 100 : 0,
      subcategories,
    };
  });

  const nonEmptyCategories = categories.filter((c) => c.totalAmount > 0);
  const topCategory =
    nonEmptyCategories.length > 0
      ? [...nonEmptyCategories].sort((a, b) => b.totalAmount - a.totalAmount)[0]
      : null;

  const nonEmptySubcategories = categories
    .flatMap((c) => c.subcategories)
    .filter((s) => s.totalAmount > 0);
  const topSubcategory =
    nonEmptySubcategories.length > 0
      ? [...nonEmptySubcategories].sort((a, b) => b.totalAmount - a.totalAmount)[0]
      : null;

  return {
    totalAmount,
    transactionCount,
    categories,
    topCategory,
    topSubcategory,
  };
}

/**
 * Membangun deret harian lengkap (hari 1 sampai hari terakhir bulan tersebut)
 * dalam zona waktu Asia/Jakarta untuk grafik bulanan.
 */
export function buildDailySeries(
  expenses: readonly ExpenseRecord[],
  monthKey: string
): DailyPoint[] {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) {
    throw new Error(`Format bulan tidak valid: ${monthKey}`);
  }
  const daysInMonth = getDaysInMonth(parsed.year, parsed.month);
  const byDate = new Map<string, { totalAmount: number; transactionCount: number }>();

  for (const expense of expenses) {
    const dateWib = getWibDateString(new Date(expense.occurred_at));
    if (!dateWib.startsWith(`${monthKey}-`)) continue;
    const prev = byDate.get(dateWib) ?? { totalAmount: 0, transactionCount: 0 };
    prev.totalAmount += Number(expense.amount);
    prev.transactionCount += 1;
    byDate.set(dateWib, prev);
  }

  const series: DailyPoint[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${monthKey}-${String(day).padStart(2, "0")}`;
    const agg = byDate.get(dateStr) ?? { totalAmount: 0, transactionCount: 0 };
    series.push({
      date: dateStr,
      day,
      totalAmount: agg.totalAmount,
      transactionCount: agg.transactionCount,
    });
  }

  return series;
}

/**
 * Melampirkan label kategori & subkategori pada daftar transaksi.
 */
export function enrichExpensesWithLabels(
  expenses: readonly ExpenseRecord[],
  catalog: readonly CategoryWithSubcategories[]
): ExpenseWithLabels[] {
  const categoryMap = new Map(catalog.map((c) => [c.id, c]));
  const subcategoryMap = new Map(
    catalog.flatMap((c) => c.subcategories.map((s) => [s.id, s]))
  );

  return expenses.map((expense) => {
    const cat = categoryMap.get(expense.category_id);
    const sub = subcategoryMap.get(expense.subcategory_id);
    return {
      ...expense,
      amount: Number(expense.amount),
      category_name: cat?.name ?? expense.category_id,
      category_emoji: cat?.emoji ?? "•",
      category_color: cat?.color ?? "#64748b",
      subcategory_name: sub?.name ?? expense.subcategory_id,
    };
  });
}
