"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type {
  CategoryWithSubcategories,
  ExpenseWithLabels,
} from "@/types/expense";
import {
  formatRupiah,
  formatThousands,
  parseRupiahAmount,
} from "@/lib/currency";
import { getWibInputDateTime } from "@/lib/datetime";

interface ExpenseFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  catalog: CategoryWithSubcategories[];
  initialExpense?: ExpenseWithLabels | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
}

const QUICK_AMOUNTS = [10_000, 20_000, 25_000, 50_000, 100_000];

export function ExpenseFormModal({
  open,
  mode,
  catalog,
  initialExpense,
  onClose,
  onSaved,
}: ExpenseFormModalProps) {
  const router = useRouter();
  const defaultCategory = catalog[0];
  const defaultSubcategory = defaultCategory?.subcategories[0];
  const isEditing = mode === "edit" && Boolean(initialExpense);
  const initialDateTime =
    isEditing && initialExpense
      ? getWibInputDateTime(initialExpense.occurred_at)
      : getWibInputDateTime(new Date());

  const [categoryId, setCategoryId] = useState(
    isEditing && initialExpense
      ? initialExpense.category_id
      : (defaultCategory?.id ?? "")
  );
  const [subcategoryId, setSubcategoryId] = useState(
    isEditing && initialExpense
      ? initialExpense.subcategory_id
      : (defaultSubcategory?.id ?? "")
  );
  const [amountInput, setAmountInput] = useState(
    isEditing && initialExpense ? formatThousands(initialExpense.amount) : ""
  );
  const [note, setNote] = useState(
    isEditing && initialExpense ? (initialExpense.note ?? "") : ""
  );
  const [dateWib, setDateWib] = useState(initialDateTime.date);
  const [timeWib, setTimeWib] = useState(initialDateTime.time);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const activeCategory = catalog.find((c) => c.id === categoryId) ?? catalog[0];
  const subcategories = activeCategory?.subcategories ?? [];
  const parsedPreview = parseRupiahAmount(amountInput);

  function handleCategoryChange(nextCatId: string) {
    setCategoryId(nextCatId);
    const nextCat = catalog.find((c) => c.id === nextCatId);
    setSubcategoryId(nextCat?.subcategories[0]?.id ?? "");
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!categoryId || !subcategoryId) {
      setError("Pilih kategori dan subkategori terlebih dahulu.");
      return;
    }

    const parsed = parseRupiahAmount(amountInput);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === "edit" && initialExpense
          ? `/api/expenses/${initialExpense.id}`
          : "/api/expenses";
      const method = mode === "edit" ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: categoryId,
          subcategory_id: subcategoryId,
          amount: parsed.amount,
          note: note.trim() || null,
          date_wib: dateWib,
          time_wib: timeWib,
        }),
      });

      if (res.status === 401) {
        router.replace("/login");
        return;
      }

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Gagal menyimpan transaksi.");
        return;
      }

      await onSaved(
        mode === "edit"
          ? "Transaksi berhasil diperbarui."
          : "Pengeluaran baru berhasil dicatat."
      );
      onClose();
    } catch {
      setError("Gagal menghubungi server. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-2">
          <div>
            <h2
              id="expense-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {mode === "edit" ? "Edit Pengeluaran" : "Catat Pengeluaran Baru"}
            </h2>
            <p className="text-xs text-slate-500">
              Data tersimpan ke database yang sama dengan Telegram Bot.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup jendela"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1. Kategori */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
              Kategori Utama
            </label>
            <div className="grid grid-cols-3 gap-2">
              {catalog.map((cat) => {
                const active = cat.id === categoryId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleCategoryChange(cat.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: active ? "#ffffff" : cat.color,
                      }}
                    />
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Subkategori */}
          <div>
            <span
              id="expense-subcategory-label"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
            >
              Subkategori ({activeCategory?.name})
            </span>
            <div
              role="radiogroup"
              aria-labelledby="expense-subcategory-label"
              className="grid grid-cols-1 gap-2"
            >
              {subcategories.map((sub) => {
                const active = sub.id === subcategoryId;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSubcategoryId(sub.id)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                      active
                        ? "border-slate-900 bg-slate-50 font-semibold text-slate-900"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <span>{sub.name}</span>
                    <span
                      className={`h-4 w-4 rounded-full border ${
                        active
                          ? "border-[5px] border-slate-900 bg-white"
                          : "border-slate-300 bg-white"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Nominal */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="expense-amount"
                className="text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Nominal (Rupiah)
              </label>
              {parsedPreview.ok && (
                <span className="tabular-nums text-xs font-bold text-emerald-700">
                  {formatRupiah(parsedPreview.amount)}
                </span>
              )}
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-slate-400">
                Rp
              </span>
              <input
                id="expense-amount"
                type="text"
                inputMode="numeric"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Contoh: 25000 atau 25.000"
                className="tabular-nums w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-base font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                disabled={submitting}
              />
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_AMOUNTS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmountInput(formatThousands(val))}
                  className="tabular-nums rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                >
                  {formatThousands(val)}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Tanggal & Jam WIB */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="expense-date"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Tanggal (WIB)
              </label>
              <input
                id="expense-date"
                type="date"
                value={dateWib}
                onChange={(e) => setDateWib(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                disabled={submitting}
              />
            </div>
            <div>
              <label
                htmlFor="expense-time"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Waktu (WIB)
              </label>
              <input
                id="expense-time"
                type="time"
                value={timeWib}
                onChange={(e) => setTimeWib(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                disabled={submitting}
              />
            </div>
          </div>

          {/* 5. Catatan opsional */}
          <div>
            <label
              htmlFor="expense-note"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
            >
              Catatan <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <input
              id="expense-note"
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Misalnya: Makan siang nasi padang"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
              disabled={submitting}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60"
            >
              {submitting
                ? "Menyimpan..."
                : mode === "edit"
                  ? "Simpan Perubahan"
                  : "Simpan Pengeluaran"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
