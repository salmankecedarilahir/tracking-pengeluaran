import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORY_CATALOG } from "@/lib/categories";
import { generateMonthlyRecommendations } from "@/lib/recommendations";
import { buildDailySeries, buildExpenseSummary } from "@/lib/summary";
import type { ExpenseRecord } from "@/types/expense";

function makeExpense(
  overrides: Partial<ExpenseRecord> & {
    id: string;
    category_id: string;
    subcategory_id: string;
    amount: number;
    occurred_at: string;
  }
): ExpenseRecord {
  return {
    note: null,
    source: "telegram",
    created_at: overrides.occurred_at,
    updated_at: overrides.occurred_at,
    ...overrides,
  };
}

describe("buildExpenseSummary & pemisahan subkategori", () => {
  it('memisahkan "Nongkrong" (Sekunder) dan "Nongkrong sama teman" (Tersier) secara ketat', () => {
    const expenses: ExpenseRecord[] = [
      makeExpense({
        id: "1",
        category_id: "sekunder",
        subcategory_id: "sekunder_nongkrong",
        amount: 40000,
        occurred_at: "2026-12-07T05:00:00.000Z",
      }),
      makeExpense({
        id: "2",
        category_id: "tersier",
        subcategory_id: "tersier_nongkrong_sama_teman",
        amount: 60000,
        occurred_at: "2026-12-07T08:00:00.000Z",
      }),
    ];

    const summary = buildExpenseSummary(expenses, DEFAULT_CATEGORY_CATALOG);

    expect(summary.totalAmount).toBe(100000);
    expect(summary.transactionCount).toBe(2);

    const sekunder = summary.categories.find((c) => c.categoryId === "sekunder");
    const tersier = summary.categories.find((c) => c.categoryId === "tersier");

    expect(sekunder?.totalAmount).toBe(40000);
    expect(
      sekunder?.subcategories.find(
        (s) => s.subcategoryId === "sekunder_nongkrong"
      )?.totalAmount
    ).toBe(40000);

    expect(tersier?.totalAmount).toBe(60000);
    expect(
      tersier?.subcategories.find(
        (s) => s.subcategoryId === "tersier_nongkrong_sama_teman"
      )?.totalAmount
    ).toBe(60000);
  });

  it("membangun deret harian bulan sesuai jumlah hari kalender WIB", () => {
    const expenses: ExpenseRecord[] = [
      makeExpense({
        id: "1",
        category_id: "primer",
        subcategory_id: "primer_makanan",
        amount: 25000,
        // 2028-02-29 23:30 WIB -> 2028-02-29T16:30:00Z
        occurred_at: "2028-02-29T16:30:00.000Z",
      }),
    ];

    const series = buildDailySeries(expenses, "2028-02");
    expect(series).toHaveLength(29);
    expect(series[28]).toEqual({
      date: "2028-02-29",
      day: 29,
      totalAmount: 25000,
      transactionCount: 1,
    });
  });
});

describe("generateMonthlyRecommendations", () => {
  it("jujur menyatakan data belum cukup ketika bulan kosong tanpa mengarang angka", () => {
    const emptySummary = buildExpenseSummary([], DEFAULT_CATEGORY_CATALOG);
    const result = generateMonthlyRecommendations({
      currentSummary: emptySummary,
      previousMonthKey: "2026-11",
      previousSummary: null,
      activeDaysCount: 0,
    });

    expect(result.hasSufficientData).toBe(false);
    expect(result.comparison).toBeNull();
    expect(result.recommendations[0]).toContain("Belum ada transaksi");
  });

  it("tidak membuat perbandingan bulan lalu bila data bulan sebelumnya kosong", () => {
    const current = buildExpenseSummary(
      [
        makeExpense({
          id: "1",
          category_id: "primer",
          subcategory_id: "primer_makanan",
          amount: 35000,
          occurred_at: "2026-12-01T05:00:00.000Z",
        }),
        makeExpense({
          id: "2",
          category_id: "tersier",
          subcategory_id: "tersier_rokok",
          amount: 50000,
          occurred_at: "2026-12-02T05:00:00.000Z",
        }),
        makeExpense({
          id: "3",
          category_id: "tersier",
          subcategory_id: "tersier_rokok",
          amount: 50000,
          occurred_at: "2026-12-03T05:00:00.000Z",
        }),
      ],
      DEFAULT_CATEGORY_CATALOG
    );

    const prevEmpty = buildExpenseSummary([], DEFAULT_CATEGORY_CATALOG);
    const result = generateMonthlyRecommendations({
      currentSummary: current,
      previousMonthKey: "2026-11",
      previousSummary: prevEmpty,
      activeDaysCount: 3,
    });

    expect(result.hasSufficientData).toBe(true);
    expect(result.comparison).toBeNull();
    expect(
      result.recommendations.some((r) => r.includes("belum dapat dihitung"))
    ).toBe(true);
    expect(result.recommendations.some((r) => r.includes("Rokok"))).toBe(true);
  });

  it("menghitung perbandingan bulan lalu secara akurat saat data bulan sebelumnya tersedia", () => {
    const current = buildExpenseSummary(
      [
        makeExpense({
          id: "1",
          category_id: "primer",
          subcategory_id: "primer_makanan",
          amount: 60000,
          occurred_at: "2026-12-01T05:00:00.000Z",
        }),
        makeExpense({
          id: "2",
          category_id: "primer",
          subcategory_id: "primer_minuman",
          amount: 40000,
          occurred_at: "2026-12-02T05:00:00.000Z",
        }),
        makeExpense({
          id: "3",
          category_id: "sekunder",
          subcategory_id: "sekunder_jalan_sama_pacar",
          amount: 50000,
          occurred_at: "2026-12-03T05:00:00.000Z",
        }),
      ],
      DEFAULT_CATEGORY_CATALOG
    );

    const previous = buildExpenseSummary(
      [
        makeExpense({
          id: "p1",
          category_id: "primer",
          subcategory_id: "primer_makanan",
          amount: 100000,
          occurred_at: "2026-11-10T05:00:00.000Z",
        }),
      ],
      DEFAULT_CATEGORY_CATALOG
    );

    const result = generateMonthlyRecommendations({
      currentSummary: current,
      previousMonthKey: "2026-11",
      previousSummary: previous,
      activeDaysCount: 3,
    });

    expect(result.comparison).not.toBeNull();
    expect(result.comparison?.direction).toBe("up");
    expect(result.comparison?.differenceAmount).toBe(50000);
    expect(result.comparison?.percentageChange).toBe(50);
    expect(result.recommendations.some((r) => r.includes("naik Rp50.000"))).toBe(
      true
    );
  });
});
