const MAX_RUP_AMOUNT = 1_000_000_000_000; // Rp1 triliun (batas aman integer)

export type ParseRupiahResult =
  | { ok: true; amount: number }
  | { ok: false; error: string };

/**
 * Memvalidasi dan mengonversi input nominal Rupiah menjadi angka bulat positif.
 *
 * Format yang diterima:
 * - Angka polos tanpa nol di depan: "25000", "5000", "1500000"
 * - Format pemisah ribuan titik standar Indonesia: "1.000", "25.000", "1.250.000"
 *
 * Format yang DITOLAK (nol, negatif, desimal, atau ambigu):
 * - "0", "-25000", "025000"
 * - "25.5", "25.00", "25.000.00"
 * - "25,000", "25,5" (koma ambigu antara desimal & ribuan)
 * - "25k", "25rb", "25 000", teks lainnya
 */
export function parseRupiahAmount(rawInput: string | number): ParseRupiahResult {
  if (typeof rawInput === "number") {
    if (!Number.isFinite(rawInput) || !Number.isInteger(rawInput)) {
      return {
        ok: false,
        error: "Nominal harus berupa angka bulat dalam Rupiah tanpa desimal.",
      };
    }
    if (rawInput <= 0) {
      return {
        ok: false,
        error: "Nominal harus lebih besar dari Rp0.",
      };
    }
    if (rawInput > MAX_RUP_AMOUNT) {
      return {
        ok: false,
        error: "Nominal terlalu besar. Periksa kembali angka yang kamu masukkan.",
      };
    }
    return { ok: true, amount: rawInput };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Nominal tidak boleh kosong. Contoh format yang benar: 25000 atau 25.000.",
    };
  }

  if (trimmed.startsWith("-")) {
    return {
      ok: false,
      error: "Nominal tidak boleh bernilai negatif. Masukkan angka positif, misalnya 25000 atau 25.000.",
    };
  }

  if (/^0+$/.test(trimmed) || /^0(\.0{3})+$/.test(trimmed)) {
    return {
      ok: false,
      error: "Nominal tidak boleh nol. Masukkan nominal lebih dari Rp0, misalnya 25000 atau 25.000.",
    };
  }

  const isPlainInteger = /^[1-9]\d*$/.test(trimmed);
  const isDotThousandFormat = /^[1-9]\d{0,2}(\.\d{3})+$/.test(trimmed);

  if (!isPlainInteger && !isDotThousandFormat) {
    return {
      ok: false,
      error:
        "Format nominal tidak valid atau ambigu. Gunakan angka bulat tanpa koma/huruf, contoh: 25000 atau 25.000.",
    };
  }

  const normalized = trimmed.replaceAll(".", "");
  const parsed = Number(normalized);

  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return {
      ok: false,
      error: "Nominal tidak valid. Pastikan berupa angka bulat positif.",
    };
  }

  if (parsed > MAX_RUP_AMOUNT) {
    return {
      ok: false,
      error: "Nominal terlalu besar. Periksa kembali angka yang kamu masukkan.",
    };
  }

  return { ok: true, amount: parsed };
}

/**
 * Memformat angka bulat menjadi string Rupiah bergaya Indonesia tanpa spasi setelah Rp,
 * contoh: 25000 -> "Rp25.000", 1250000 -> "Rp1.250.000".
 */
export function formatRupiah(amount: number): string {
  const safeValue = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safeValue < 0 ? "-" : "";
  const formatted = Math.abs(safeValue)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}Rp${formatted}`;
}

/**
 * Memformat angka ribuan tanpa awalan "Rp" (berguna untuk input form).
 */
export function formatThousands(amount: number): string {
  const safeValue = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return safeValue.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Memformat persentase dengan 1 desimal (atau bulat jika .0), bergaya Indonesia (koma).
 */
export function formatPercentage(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return "0%";
  }
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded)
    ? rounded.toString()
    : rounded.toFixed(1).replace(".", ",");
  return `${text}%`;
}
