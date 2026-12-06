import type {
  ExpenseSummary,
  MonthlyComparison,
  MonthlyRecommendationResult,
} from "@/types/expense";
import { formatPercentage, formatRupiah } from "./currency";
import { formatIndonesianMonthYear } from "./datetime";

interface GenerateRecommendationsInput {
  currentSummary: ExpenseSummary;
  previousMonthKey: string;
  previousSummary: ExpenseSummary | null;
  activeDaysCount: number;
}

/**
 * Menyusun rekomendasi bulanan murni berdasarkan data transaksi yang benar-benar ada.
 * Tidak menggunakan API AI berbayar dan tidak pernah mengarang angka, persentase,
 * atau perbandingan jika datanya belum tersedia.
 */
export function generateMonthlyRecommendations({
  currentSummary,
  previousMonthKey,
  previousSummary,
  activeDaysCount,
}: GenerateRecommendationsInput): MonthlyRecommendationResult {
  const previousMonthLabel = formatIndonesianMonthYear(previousMonthKey);

  // Hitung perbandingan bulan sebelumnya HANYA jika data bulan sebelumnya tersedia (> 0 transaksi)
  let comparison: MonthlyComparison | null = null;
  if (
    previousSummary &&
    previousSummary.transactionCount > 0 &&
    previousSummary.totalAmount > 0 &&
    currentSummary.transactionCount > 0
  ) {
    const diff = currentSummary.totalAmount - previousSummary.totalAmount;
    const pctChange = (Math.abs(diff) / previousSummary.totalAmount) * 100;
    comparison = {
      previousMonthKey,
      previousMonthLabel,
      previousTotalAmount: previousSummary.totalAmount,
      previousTransactionCount: previousSummary.transactionCount,
      differenceAmount: diff,
      percentageChange: pctChange,
      direction: diff > 0 ? "up" : diff < 0 ? "down" : "same",
    };
  }

  // Kasus 1: Tidak ada transaksi sama sekali pada bulan ini
  if (currentSummary.transactionCount === 0 || currentSummary.totalAmount === 0) {
    return {
      recommendations: [
        "Belum ada transaksi yang tercatat pada bulan ini, sehingga data belum cukup untuk menyusun rekomendasi pengeluaran.",
      ],
      comparison: null,
      hasSufficientData: false,
    };
  }

  const recommendations: string[] = [];
  const hasSufficientData =
    currentSummary.transactionCount >= 3 && activeDaysCount >= 2;

  if (!hasSufficientData) {
    recommendations.push(
      `Data transaksi bulan ini masih terbatas (${currentSummary.transactionCount} transaksi di ${activeDaysCount} hari), sehingga pola pengeluaran belum cukup kuat untuk analisis mendalam. Terus catat pengeluaran secara rutin agar rangkuman berikutnya lebih akurat.`
    );
  }

  // 1. Kategori dengan porsi terbesar
  if (currentSummary.topCategory) {
    const topCat = currentSummary.topCategory;
    if (topCat.categoryId === "tersier") {
      recommendations.push(
        `Porsi terbesar ada di kategori Tersier sebesar ${formatRupiah(topCat.totalAmount)} (${formatPercentage(topCat.percentage)} dari total). Pertimbangkan menetapkan batas anggaran bulanan khusus untuk kebutuhan tersier bulan depan.`
      );
    } else if (topCat.categoryId === "sekunder") {
      recommendations.push(
        `Pengeluaran terbesar berada di kategori Sekunder sebesar ${formatRupiah(topCat.totalAmount)} (${formatPercentage(topCat.percentage)} dari total). Tinjau kembali jadwal dan anggaran aktivitas sekunder agar tetap seimbang dengan kebutuhan utama.`
      );
    } else {
      recommendations.push(
        `Kategori terbesar adalah ${topCat.categoryName} sebesar ${formatRupiah(topCat.totalAmount)} (${formatPercentage(topCat.percentage)} dari total). Porsi kebutuhan utama ini bisa dijadikan patokan batas anggaran rutin bulan depan.`
      );
    }
  }

  // 2. Subkategori dengan pengeluaran tertinggi
  if (currentSummary.topSubcategory) {
    const topSub = currentSummary.topSubcategory;
    recommendations.push(
      `Subkategori tertinggi adalah "${topSub.subcategoryName}" (${topSub.categoryName}) dengan total ${formatRupiah(topSub.totalAmount)} dari ${topSub.transactionCount} transaksi (${formatPercentage(topSub.percentageOfTotal)} dari total bulan ini). Tinjau frekuensi atau tetapkan batas anggaran per minggu untuk pos ini.`
    );
  }

  // 3. Rasio non-primer (Sekunder + Tersier) vs Primer jika data cukup
  if (hasSufficientData) {
    const primer = currentSummary.categories.find((c) => c.categoryId === "primer");
    const sekunder = currentSummary.categories.find(
      (c) => c.categoryId === "sekunder"
    );
    const tersier = currentSummary.categories.find((c) => c.categoryId === "tersier");

    const primerAmount = primer?.totalAmount ?? 0;
    const nonPrimerAmount =
      (sekunder?.totalAmount ?? 0) + (tersier?.totalAmount ?? 0);
    const nonPrimerPct =
      currentSummary.totalAmount > 0
        ? (nonPrimerAmount / currentSummary.totalAmount) * 100
        : 0;

    if (nonPrimerAmount > primerAmount && nonPrimerAmount > 0) {
      recommendations.push(
        `Gabungan pengeluaran non-primer (Sekunder + Tersier) mencapai ${formatRupiah(nonPrimerAmount)} (${formatPercentage(nonPrimerPct)}), lebih besar daripada Primer (${formatRupiah(primerAmount)}). Pertimbangkan menyisihkan anggaran Primer di awal bulan sebelum pengeluaran lainnya.`
      );
    }
  }

  // 4. Perbandingan dengan bulan sebelumnya (HANYA jika data bulan sebelumnya tersedia)
  if (comparison) {
    if (comparison.direction === "up") {
      recommendations.push(
        `Total pengeluaran bulan ini naik ${formatRupiah(comparison.differenceAmount)} (${formatPercentage(comparison.percentageChange)}) dibandingkan ${comparison.previousMonthLabel} (${formatRupiah(comparison.previousTotalAmount)}). Evaluasi pos yang mengalami kenaikan untuk menjaga arus kas bulan depan.`
      );
    } else if (comparison.direction === "down") {
      recommendations.push(
        `Total pengeluaran bulan ini turun ${formatRupiah(Math.abs(comparison.differenceAmount))} (${formatPercentage(comparison.percentageChange)}) dibandingkan ${comparison.previousMonthLabel} (${formatRupiah(comparison.previousTotalAmount)}). Pertahankan kebiasaan pencatatan dan pengendalian anggaran ini.`
      );
    } else {
      recommendations.push(
        `Total pengeluaran bulan ini sama persis dengan ${comparison.previousMonthLabel} (${formatRupiah(comparison.previousTotalAmount)}).`
      );
    }
  } else {
    recommendations.push(
      `Belum ada data transaksi pada ${previousMonthLabel}, sehingga perbandingan dengan bulan sebelumnya belum dapat dihitung.`
    );
  }

  return {
    recommendations,
    comparison,
    hasSufficientData,
  };
}
