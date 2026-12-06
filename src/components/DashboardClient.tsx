"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Plus,
  RefreshCw,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { DashboardPayload, ExpenseWithLabels } from "@/types/expense";
import { formatPercentage, formatRupiah } from "@/lib/currency";
import { shiftMonthKey } from "@/lib/datetime";
import { CategoryBreakdownCard } from "./CategoryBreakdownCard";
import { DailySpendingChart } from "./DailySpendingChart";
import { ExpenseFormModal } from "./ExpenseFormModal";
import { RecommendationsCard } from "./RecommendationsCard";
import { TelegramGuideModal } from "./TelegramGuideModal";
import { TransactionList } from "./TransactionList";

interface DashboardClientProps {
  initialData: DashboardPayload;
}

export function DashboardClient({ initialData }: DashboardClientProps) {
  const router = useRouter();
  const [data, setData] = useState<DashboardPayload>(initialData);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Filter state
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingExpense, setEditingExpense] =
    useState<ExpenseWithLabels | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const requestSeqRef = useRef(0);
  const currentMonthKeyWib = data.todayDateWib.slice(0, 7);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  const loadMonth = useCallback(
    async (monthKey: string) => {
      const requestId = ++requestSeqRef.current;
      setLoadingMonth(true);
      setErrorBanner(null);
      try {
        const res = await fetch(
          `/api/dashboard?month=${encodeURIComponent(monthKey)}`,
          { cache: "no-store" }
        );

        if (requestId !== requestSeqRef.current) return;

        if (res.status === 401) {
          router.replace("/login");
          return;
        }

        const payload = (await res.json().catch(() => null)) as
          | (DashboardPayload & { error?: string })
          | null;

        if (requestId !== requestSeqRef.current) return;

        if (!res.ok || !payload) {
          setErrorBanner(
            payload?.error ?? "Gagal memuat data pengeluaran dari server."
          );
          return;
        }

        setData(payload);
        setSelectedDate(null);
      } catch {
        if (requestId !== requestSeqRef.current) return;
        setErrorBanner(
          "Tidak dapat terhubung ke server. Periksa koneksi internet Anda."
        );
      } finally {
        if (requestId === requestSeqRef.current) {
          setLoadingMonth(false);
        }
      }
    },
    [router]
  );

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  }

  function handleOpenCreate() {
    setFormMode("create");
    setEditingExpense(null);
    setFormModalOpen(true);
  }

  function handleOpenEdit(expense: ExpenseWithLabels) {
    setFormMode("edit");
    setEditingExpense(expense);
    setFormModalOpen(true);
  }

  async function handleSaved(message: string) {
    await loadMonth(data.monthKey);
    showToast(message);
  }

  async function handleDelete(expense: ExpenseWithLabels) {
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/expenses/${expense.id}`, {
        method: "DELETE",
      });

      if (res.status === 401) {
        router.replace("/login");
        return;
      }

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorBanner(body.error ?? "Gagal menghapus transaksi.");
        return;
      }

      await loadMonth(data.monthKey);
      showToast("Transaksi berhasil dihapus.");
    } catch {
      setErrorBanner(
        "Tidak dapat terhubung ke server saat menghapus transaksi. Silakan coba lagi."
      );
    }
  }

  const prevMonthKey = shiftMonthKey(data.monthKey, -1);
  const nextMonthKey = shiftMonthKey(data.monthKey, 1);
  const isViewingCurrentMonth = data.monthKey === currentMonthKeyWib;

  return (
    <div className="min-h-screen pb-24 sm:pb-12">
      {/* Header Utama */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
              <Wallet className="h-4.5 w-4.5" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
                Catatan Pengeluaran
              </h1>
              <p className="text-[11px] text-slate-500">
                {data.todayLabel} • WIB
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Bot className="h-3.5 w-3.5 text-sky-600" />
              <span className="hidden sm:inline">Bot Telegram</span>
            </button>

            <button
              type="button"
              onClick={handleOpenCreate}
              className="hidden items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 active:scale-[0.99] sm:inline-flex"
            >
              <Plus className="h-4 w-4" />
              <span>Catat Pengeluaran</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Keluar"
              aria-label="Keluar dari dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-6 sm:px-6">
        {/* Bar Pemilihan Bulan */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/90 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => loadMonth(prevMonthKey)}
              disabled={loadingMonth}
              aria-label="Bulan sebelumnya"
              className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex min-w-[148px] items-center justify-center gap-1.5 px-2 text-sm font-bold text-slate-900">
              <CalendarDays className="h-4 w-4 text-slate-400" />
              <span>{data.monthLabel}</span>
            </div>
            <button
              type="button"
              onClick={() => loadMonth(nextMonthKey)}
              disabled={loadingMonth}
              aria-label="Bulan berikutnya"
              className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!isViewingCurrentMonth && (
              <button
                type="button"
                onClick={() => loadMonth(currentMonthKeyWib)}
                disabled={loadingMonth}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Kembali ke Bulan Ini
              </button>
            )}
            <button
              type="button"
              onClick={() => loadMonth(data.monthKey)}
              disabled={loadingMonth}
              aria-label="Muat ulang data"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingMonth ? "animate-spin" : ""}`}
              />
              <span>Segarkan</span>
            </button>
          </div>
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
          >
            {errorBanner}
          </div>
        )}

        {/* Kartu Ringkasan KPI */}
        <section
          aria-label="Ringkasan utama"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {/* KPI 1: Hari Ini */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Hari Ini (WIB)
              </p>
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            </div>
            <p className="tabular-nums mt-2.5 text-2xl font-bold tracking-tight text-slate-900">
              {formatRupiah(data.todaySummary.totalAmount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {data.todaySummary.transactionCount} transaksi hari ini
            </p>
          </div>

          {/* KPI 2: Total Bulan */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total {data.monthLabel}
            </p>
            <p className="tabular-nums mt-2.5 text-2xl font-bold tracking-tight text-slate-900">
              {formatRupiah(data.monthlySummary.totalAmount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {data.monthlySummary.transactionCount} transaksi tercatat
            </p>
          </div>

          {/* KPI 3: Rata-rata Harian */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Rata-rata Harian
              </p>
              <TrendingUp className="h-3.5 w-3.5 text-slate-400" />
            </div>
            <p className="tabular-nums mt-2.5 text-2xl font-bold tracking-tight text-slate-900">
              {formatRupiah(data.dailyAverage)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {data.elapsedDaysInMonth > 0
                ? isViewingCurrentMonth
                  ? `Dihitung dari ${data.elapsedDaysInMonth} hari berjalan`
                  : `Rata-rata selama ${data.daysInMonth} hari`
                : "Bulan belum dimulai"}
            </p>
          </div>

          {/* KPI 4: Kategori Terbesar */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Kategori Terbesar
            </p>
            {data.monthlySummary.topCategory ? (
              <>
                <div className="mt-2.5 flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{
                      backgroundColor: data.monthlySummary.topCategory.color,
                    }}
                  />
                  <p className="text-xl font-bold tracking-tight text-slate-900">
                    {data.monthlySummary.topCategory.categoryName}
                  </p>
                </div>
                <p className="tabular-nums mt-1 text-xs text-slate-500">
                  {formatRupiah(data.monthlySummary.topCategory.totalAmount)} (
                  {formatPercentage(data.monthlySummary.topCategory.percentage)}
                  )
                </p>
              </>
            ) : (
              <>
                <p className="mt-2.5 text-xl font-bold text-slate-400">—</p>
                <p className="mt-1 text-xs text-slate-400">Belum ada data</p>
              </>
            )}
          </div>
        </section>

        {/* Grafik & Komposisi */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <DailySpendingChart
              dailySeries={data.dailySeries}
              todayDateWib={data.todayDateWib}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
            />
          </div>
          <div className="lg:col-span-7">
            <CategoryBreakdownCard
              summary={data.monthlySummary}
              selectedCategoryId={selectedCategoryId}
              onSelectCategory={setSelectedCategoryId}
            />
          </div>
        </div>

        {/* Rekomendasi Berbasis Data */}
        <RecommendationsCard
          insights={data.insights}
          monthLabel={data.monthLabel}
        />

        {/* Daftar Transaksi */}
        <TransactionList
          expenses={data.expenses}
          catalog={data.categoriesCatalog}
          selectedCategoryId={selectedCategoryId}
          onSelectCategoryId={setSelectedCategoryId}
          selectedDate={selectedDate}
          onClearSelectedDate={() => setSelectedDate(null)}
          onEdit={handleOpenEdit}
          onDelete={handleDelete}
        />
      </main>

      {/* Tombol Aksi Cepat khusus Mobile */}
      <button
        type="button"
        onClick={handleOpenCreate}
        aria-label="Catat pengeluaran baru"
        className="fixed right-5 bottom-5 z-40 inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:bg-slate-800 active:scale-95 sm:hidden"
      >
        <Plus className="h-4.5 w-4.5" />
        <span>Catat</span>
      </button>

      {/* Toast Konfirmasi */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg sm:bottom-6"
        >
          {toast}
        </div>
      )}

      {/* Modal Tambah / Edit Transaksi */}
      {formModalOpen && (
        <ExpenseFormModal
          key={
            formMode === "edit" && editingExpense
              ? `edit-${editingExpense.id}`
              : "create-new"
          }
          open={formModalOpen}
          mode={formMode}
          catalog={data.categoriesCatalog}
          initialExpense={editingExpense}
          onClose={() => setFormModalOpen(false)}
          onSaved={handleSaved}
        />
      )}

      {/* Modal Panduan Telegram Bot */}
      <TelegramGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
}
