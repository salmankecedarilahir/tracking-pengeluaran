"use client";

import { ArrowDownRight, ArrowUpRight, Lightbulb, Minus } from "lucide-react";
import type { MonthlyRecommendationResult } from "@/types/expense";
import { formatPercentage, formatRupiah } from "@/lib/currency";

interface RecommendationsCardProps {
  insights: MonthlyRecommendationResult;
  monthLabel: string;
}

export function RecommendationsCard({
  insights,
  monthLabel,
}: RecommendationsCardProps) {
  const { recommendations, comparison, hasSufficientData } = insights;

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <Lightbulb className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Rekomendasi &amp; Evaluasi {monthLabel}
            </h2>
            <p className="text-xs text-slate-500">
              Disusun otomatis dari data transaksi nyata (sama dengan rangkuman
              Telegram).
            </p>
          </div>
        </div>

        {comparison && (
          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${
              comparison.direction === "up"
                ? "bg-rose-50 text-rose-700"
                : comparison.direction === "down"
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-700"
            }`}
          >
            {comparison.direction === "up" ? (
              <ArrowUpRight className="h-3.5 w-3.5" />
            ) : comparison.direction === "down" ? (
              <ArrowDownRight className="h-3.5 w-3.5" />
            ) : (
              <Minus className="h-3.5 w-3.5" />
            )}
            <span>
              {comparison.direction === "up"
                ? `Naik ${formatPercentage(comparison.percentageChange)}`
                : comparison.direction === "down"
                  ? `Turun ${formatPercentage(comparison.percentageChange)}`
                  : "Sama"}
              {" vs "}
              {comparison.previousMonthLabel}
            </span>
          </div>
        )}
      </div>

      {comparison && (
        <div className="mb-4 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600 tabular-nums">
          Total {comparison.previousMonthLabel}:{" "}
          <span className="font-semibold text-slate-900">
            {formatRupiah(comparison.previousTotalAmount)}
          </span>{" "}
          ({comparison.previousTransactionCount} transaksi) • Selisih:{" "}
          <span className="font-semibold text-slate-900">
            {comparison.differenceAmount > 0 ? "+" : ""}
            {formatRupiah(comparison.differenceAmount)}
          </span>
        </div>
      )}

      <ul className="space-y-2.5">
        {recommendations.map((item, idx) => (
          <li
            key={idx}
            className="flex items-start gap-2.5 rounded-xl bg-slate-50/60 px-3.5 py-2.5 text-sm leading-relaxed text-slate-700"
          >
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
            <span>{item}</span>
          </li>
        ))}
      </ul>

      {!hasSufficientData && (
        <p className="mt-3 text-xs text-slate-400">
          Catatan: Sistem tidak membuat angka atau perbandingan jika datanya
          belum tersedia.
        </p>
      )}
    </section>
  );
}
