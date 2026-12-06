"use client";

import { useState } from "react";
import type { DailyPoint } from "@/types/expense";
import { formatRupiah } from "@/lib/currency";
import { formatIndonesianFullDate } from "@/lib/datetime";

interface DailySpendingChartProps {
  dailySeries: DailyPoint[];
  todayDateWib: string;
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
}

export function DailySpendingChart({
  dailySeries,
  todayDateWib,
  selectedDate,
  onSelectDate,
}: DailySpendingChartProps) {
  const [hoveredDay, setHoveredDay] = useState<DailyPoint | null>(null);

  const maxAmount = dailySeries.reduce(
    (max, item) => (item.totalAmount > max ? item.totalAmount : max),
    0
  );

  const activePoint =
    hoveredDay ??
    (selectedDate
      ? dailySeries.find((d) => d.date === selectedDate) ?? null
      : null);

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Pengeluaran Harian
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Klik batang tanggal untuk memfilter daftar transaksi di bawah.
          </p>
        </div>

        <div className="min-h-[38px] text-right">
          {activePoint ? (
            <div>
              <p className="text-xs font-medium text-slate-500">
                {formatIndonesianFullDate(activePoint.date)}
              </p>
              <p className="tabular-nums text-sm font-bold text-slate-900">
                {formatRupiah(activePoint.totalAmount)}{" "}
                <span className="font-normal text-slate-500">
                  ({activePoint.transactionCount} transaksi)
                </span>
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Arahkan kursor atau sentuh grafik
            </p>
          )}
        </div>
      </div>

      {maxAmount === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center">
          <p className="text-sm font-medium text-slate-600">
            Belum ada pengeluaran di bulan ini
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Catat lewat tombol &ldquo;+ Catat Pengeluaran&rdquo; atau melalui
            Telegram bot Anda.
          </p>
        </div>
      ) : (
        <div className="pt-2">
          <div
            className="flex h-48 items-end gap-1 sm:gap-1.5"
            role="list"
            aria-label="Grafik pengeluaran harian per tanggal"
          >
            {dailySeries.map((point) => {
              const ratio = maxAmount > 0 ? point.totalAmount / maxAmount : 0;
              const barHeightPct =
                point.totalAmount > 0 ? Math.max(8, Math.round(ratio * 100)) : 0;
              const isToday = point.date === todayDateWib;
              const isSelected = point.date === selectedDate;
              const isHovered = hoveredDay?.date === point.date;

              return (
                <button
                  key={point.date}
                  type="button"
                  onMouseEnter={() => setHoveredDay(point)}
                  onMouseLeave={() => setHoveredDay(null)}
                  onFocus={() => setHoveredDay(point)}
                  onBlur={() => setHoveredDay(null)}
                  onClick={() =>
                    onSelectDate(isSelected ? null : point.date)
                  }
                  aria-label={`${formatIndonesianFullDate(point.date)}: ${formatRupiah(point.totalAmount)} (${point.transactionCount} transaksi)`}
                  aria-pressed={isSelected}
                  className="group flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                >
                  <div className="relative flex h-full w-full items-end justify-center">
                    <div
                      style={{
                        height:
                          point.totalAmount > 0 ? `${barHeightPct}%` : "4px",
                      }}
                      className={`w-full max-w-[18px] rounded-t-md transition-all duration-150 ${
                        point.totalAmount === 0
                          ? isSelected
                            ? "bg-slate-400"
                            : "bg-slate-100 group-hover:bg-slate-200"
                          : isSelected
                            ? "bg-slate-900 ring-2 ring-slate-900/25"
                            : isToday
                              ? "bg-emerald-600 group-hover:bg-emerald-700"
                              : isHovered
                                ? "bg-slate-700"
                                : "bg-slate-300 group-hover:bg-slate-600"
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Label sumbu X */}
          <div className="mt-2 flex items-center justify-between text-[10px] font-medium text-slate-400 tabular-nums">
            <span>1</span>
            <span>5</span>
            <span>10</span>
            <span>15</span>
            <span>20</span>
            <span>25</span>
            <span>{dailySeries.length}</span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                Hari ini (WIB)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-300" />
                Tanggal lain
              </span>
            </div>
            {selectedDate && (
              <button
                type="button"
                onClick={() => onSelectDate(null)}
                className="font-medium text-slate-700 underline underline-offset-2 hover:text-slate-950"
              >
                Tampilkan semua tanggal
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
