"use client";

import { useState } from "react";
import type { ExpenseSummary } from "@/types/expense";
import { formatPercentage, formatRupiah } from "@/lib/currency";

interface CategoryBreakdownCardProps {
  summary: ExpenseSummary;
  selectedCategoryId: string;
  onSelectCategory: (categoryId: string) => void;
}

export function CategoryBreakdownCard({
  summary,
  selectedCategoryId,
  onSelectCategory,
}: CategoryBreakdownCardProps) {
  const [hoveredCategoryId, setHoveredCategoryId] = useState<string | null>(null);

  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  // Hitung offset segmen donut SVG tanpa mutasi langsung di JSX
  const segments = summary.categories.reduce<
    Array<{
      categoryId: string;
      categoryName: string;
      color: string;
      totalAmount: number;
      percentage: number;
      dashLength: number;
      dashOffset: number;
    }>
  >((acc, cat) => {
    const prevUsed = acc.reduce((sum, item) => sum + item.dashLength, 0);
    const ratio = summary.totalAmount > 0 ? cat.totalAmount / summary.totalAmount : 0;
    const dashLength = ratio * circumference;
    acc.push({
      categoryId: cat.categoryId,
      categoryName: cat.categoryName,
      color: cat.color,
      totalAmount: cat.totalAmount,
      percentage: cat.percentage,
      dashLength,
      dashOffset: -prevUsed,
    });
    return acc;
  }, []);

  const focusedCategory = hoveredCategoryId
    ? summary.categories.find((c) => c.categoryId === hoveredCategoryId) ?? null
    : null;

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Komposisi Kategori &amp; Subkategori
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Primer, Sekunder, dan Tersier ditampilkan terpisah.
          </p>
        </div>
        {selectedCategoryId !== "all" && (
          <button
            type="button"
            onClick={() => onSelectCategory("all")}
            className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900"
          >
            Reset filter
          </button>
        )}
      </div>

      {/* Donut + Ringkasan 3 Kategori */}
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <div className="relative h-40 w-40 shrink-0">
          <svg
            viewBox="0 0 148 148"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label="Diagram donat komposisi kategori pengeluaran"
          >
            <circle
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke="#f1f5f9"
              strokeWidth="16"
            />
            {summary.totalAmount > 0 &&
              segments.map((seg) =>
                seg.dashLength > 0 ? (
                  <circle
                    key={seg.categoryId}
                    cx="74"
                    cy="74"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={
                      hoveredCategoryId === seg.categoryId ||
                      selectedCategoryId === seg.categoryId
                        ? 20
                        : 16
                    }
                    strokeDasharray={`${seg.dashLength} ${circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => setHoveredCategoryId(seg.categoryId)}
                    onMouseLeave={() => setHoveredCategoryId(null)}
                    onClick={() =>
                      onSelectCategory(
                        selectedCategoryId === seg.categoryId
                          ? "all"
                          : seg.categoryId
                      )
                    }
                  />
                ) : null
              )}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
            <span className="text-[11px] font-medium text-slate-500">
              {focusedCategory ? focusedCategory.categoryName : "Total Bulan"}
            </span>
            <span className="tabular-nums mt-0.5 text-sm font-bold text-slate-900">
              {formatRupiah(
                focusedCategory
                  ? focusedCategory.totalAmount
                  : summary.totalAmount
              )}
            </span>
            {focusedCategory && (
              <span className="tabular-nums text-[11px] font-semibold text-slate-500">
                {formatPercentage(focusedCategory.percentage)}
              </span>
            )}
          </div>
        </div>

        <div className="w-full flex-1 space-y-3">
          {summary.categories.map((cat) => {
            const isSelected = selectedCategoryId === cat.categoryId;
            return (
              <button
                key={cat.categoryId}
                type="button"
                onMouseEnter={() => setHoveredCategoryId(cat.categoryId)}
                onMouseLeave={() => setHoveredCategoryId(null)}
                onClick={() =>
                  onSelectCategory(isSelected ? "all" : cat.categoryId)
                }
                className={`w-full rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? "border-slate-900 bg-slate-50/90"
                    : "border-slate-100 bg-slate-50/40 hover:border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="text-sm font-semibold text-slate-900">
                      {cat.categoryName}
                    </span>
                    <span className="text-xs text-slate-400">
                      ({cat.transactionCount}x)
                    </span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="text-sm font-bold text-slate-900">
                      {formatRupiah(cat.totalAmount)}
                    </span>
                    <span className="ml-1.5 text-xs font-medium text-slate-500">
                      {formatPercentage(cat.percentage)}
                    </span>
                  </div>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round(cat.percentage))}%`,
                      backgroundColor: cat.color,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Rincian Subkategori per Kategori */}
      <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-3">
        {summary.categories.map((cat) => (
          <div
            key={cat.categoryId}
            className="rounded-xl border border-slate-100 bg-slate-50/50 p-3.5"
          >
            <div className="mb-2.5 flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: cat.color }}
              />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                {cat.categoryName}
              </h3>
            </div>
            <ul className="space-y-2">
              {cat.subcategories.map((sub) => (
                <li
                  key={sub.subcategoryId}
                  className="flex items-start justify-between gap-2 text-xs"
                >
                  <span
                    className={
                      sub.totalAmount > 0
                        ? "font-medium text-slate-700"
                        : "text-slate-400"
                    }
                  >
                    {sub.subcategoryName}
                  </span>
                  <span
                    className={`shrink-0 tabular-nums ${
                      sub.totalAmount > 0
                        ? "font-semibold text-slate-900"
                        : "text-slate-400"
                    }`}
                  >
                    {formatRupiah(sub.totalAmount)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
