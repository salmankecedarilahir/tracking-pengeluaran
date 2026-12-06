"use client";

import { useState } from "react";
import {
  Globe,
  Pencil,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type {
  CategoryWithSubcategories,
  ExpenseWithLabels,
} from "@/types/expense";
import { formatRupiah } from "@/lib/currency";
import {
  formatIndonesianDateTimeShort,
  formatIndonesianFullDate,
  getWibDateString,
} from "@/lib/datetime";

interface TransactionListProps {
  expenses: ExpenseWithLabels[];
  catalog: CategoryWithSubcategories[];
  selectedCategoryId: string;
  onSelectCategoryId: (categoryId: string) => void;
  selectedDate: string | null;
  onClearSelectedDate: () => void;
  onEdit: (expense: ExpenseWithLabels) => void;
  onDelete: (expense: ExpenseWithLabels) => Promise<void>;
}

export function TransactionList({
  expenses,
  catalog,
  selectedCategoryId,
  onSelectCategoryId,
  selectedDate,
  onClearSelectedDate,
  onEdit,
  onDelete,
}: TransactionListProps) {
  const [sourceFilter, setSourceFilter] = useState<"all" | "telegram" | "web">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredExpenses = expenses.filter((item) => {
    if (selectedCategoryId !== "all" && item.category_id !== selectedCategoryId) {
      return false;
    }
    if (sourceFilter !== "all" && item.source !== sourceFilter) {
      return false;
    }
    if (selectedDate) {
      const itemDateWib = getWibDateString(new Date(item.occurred_at));
      if (itemDateWib !== selectedDate) return false;
    }
    if (normalizedQuery) {
      const haystack = `${item.category_name} ${item.subcategory_name} ${item.note ?? ""}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  });

  const filteredTotal = filteredExpenses.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  async function handleConfirmDelete(expense: ExpenseWithLabels) {
    setDeletingId(expense.id);
    try {
      await onDelete(expense);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
      <div className="border-b border-slate-100 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Riwayat Transaksi
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              Menampilkan {filteredExpenses.length} dari {expenses.length}{" "}
              transaksi • Subtotal: {formatRupiah(filteredTotal)}
            </p>
          </div>

          {selectedDate && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs font-medium text-white">
              <span>{formatIndonesianFullDate(selectedDate)}</span>
              <button
                type="button"
                onClick={onClearSelectedDate}
                aria-label="Hapus filter tanggal"
                className="rounded-full p-0.5 hover:bg-white/20"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
        </div>

        {/* Kontrol Filter */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectCategoryId("all")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                selectedCategoryId === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Semua
            </button>
            {catalog.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategoryId(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedCategoryId === cat.id
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor:
                      selectedCategoryId === cat.id ? "#ffffff" : cat.color,
                  }}
                />
                {cat.name}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter sumber transaksi"
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as "all" | "telegram" | "web")
              }
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-slate-900 focus:bg-white"
            >
              <option value="all">Semua sumber</option>
              <option value="telegram">Telegram</option>
              <option value="web">Website</option>
            </select>

            <div className="relative flex-1 sm:w-52 sm:flex-initial">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari subkategori / catatan..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-1.5 pr-3 pl-8 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:border-slate-900 focus:bg-white"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Daftar Transaksi */}
      {filteredExpenses.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-600">
            {expenses.length === 0
              ? "Belum ada transaksi tercatat pada bulan ini."
              : "Tidak ada transaksi yang cocok dengan filter saat ini."}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {expenses.length === 0
              ? "Mulai catat pengeluaran dari tombol di atas atau lewat Telegram Bot."
              : "Coba ubah filter kategori, tanggal, atau kata pencarian."}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {filteredExpenses.map((expense) => {
            const isConfirmingDelete = confirmDeleteId === expense.id;
            const isDeleting = deletingId === expense.id;

            return (
              <li
                key={expense.id}
                className="flex flex-col gap-3 px-5 py-4 transition hover:bg-slate-50/60 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className="mt-1.5 h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: expense.category_color }}
                    title={expense.category_name}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {expense.subcategory_name}
                      </span>
                      <span
                        className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: `${expense.category_color}14`,
                          color: expense.category_color,
                        }}
                      >
                        {expense.category_name}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">
                        {expense.source === "telegram" ? (
                          <>
                            <Send className="h-2.5 w-2.5" />
                            Telegram
                          </>
                        ) : (
                          <>
                            <Globe className="h-2.5 w-2.5" />
                            Web
                          </>
                        )}
                      </span>
                    </div>

                    {expense.note && (
                      <p className="mt-0.5 truncate text-xs text-slate-600">
                        {expense.note}
                      </p>
                    )}

                    <p className="mt-1 text-xs text-slate-400">
                      {formatIndonesianDateTimeShort(expense.occurred_at)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pl-6 sm:justify-end sm:pl-0">
                  <span className="tabular-nums text-sm font-bold text-slate-900 sm:text-base">
                    {formatRupiah(expense.amount)}
                  </span>

                  {isConfirmingDelete ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleConfirmDelete(expense)}
                        className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
                      >
                        {isDeleting ? "Menghapus..." : "Hapus"}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(expense)}
                        aria-label={`Edit transaksi ${expense.subcategory_name}`}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(expense.id)}
                        aria-label={`Hapus transaksi ${expense.subcategory_name}`}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
