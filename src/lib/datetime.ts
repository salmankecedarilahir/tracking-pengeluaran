export const WIB_TIMEZONE = "Asia/Jakarta";
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const INDONESIAN_DAYS = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
] as const;

const INDONESIAN_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

const INDONESIAN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

export interface WibDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  dayOfWeek: number; // 0 (Minggu) .. 6 (Sabtu)
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

/**
 * Aturan tahun kabisat kalender Gregorian yang benar:
 * Habis dibagi 400, ATAU (habis dibagi 4 DAN tidak habis dibagi 100).
 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Mengembalikan jumlah hari dalam bulan tertentu (month: 1..12) pada tahun tertentu.
 * Memperhitungkan bulan 30/31 hari dan Februari 28/29 hari sesuai aturan tahun kabisat.
 */
export function getDaysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Bulan atau tahun tidak valid: ${year}-${month}`);
  }
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

/**
 * Mengekstrak komponen tanggal & waktu pada zona waktu Asia/Jakarta (WIB, UTC+7).
 * Karena Asia/Jakarta memiliki offset tetap UTC+7 tanpa DST, perhitungan ini
 * konsisten di semua server (lokal maupun Vercel UTC).
 */
export function getWibParts(date: Date = new Date()): WibDateParts {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    dayOfWeek: shifted.getUTCDay(),
  };
}

/**
 * Mengembalikan tanggal WIB dalam format "YYYY-MM-DD".
 */
export function getWibDateString(date: Date = new Date()): string {
  const p = getWibParts(date);
  return `${pad4(p.year)}-${pad2(p.month)}-${pad2(p.day)}`;
}

/**
 * Mengembalikan bulan WIB dalam format "YYYY-MM".
 */
export function getWibMonthKey(date: Date = new Date()): string {
  const p = getWibParts(date);
  return `${pad4(p.year)}-${pad2(p.month)}`;
}

/**
 * Memeriksa apakah tanggal WIB saat ini adalah tanggal terakhir bulan tersebut.
 */
export function isLastDayOfMonthWib(date: Date = new Date()): boolean {
  const p = getWibParts(date);
  return p.day === getDaysInMonth(p.year, p.month);
}

/**
 * Memvalidasi dan mengurai string "YYYY-MM-DD" menjadi komponen numerik.
 */
export function parseDateString(
  dateStr: string
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  const maxDays = getDaysInMonth(year, month);
  if (day < 1 || day > maxDays) return null;
  return { year, month, day };
}

/**
 * Memvalidasi dan mengurai string "YYYY-MM" menjadi komponen numerik.
 */
export function parseMonthKey(
  monthKey: string
): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return { year, month };
}

/**
 * Menghasilkan batas awal (inklusif) dan batas akhir (eksklusif) satu hari penuh
 * dalam zona waktu Asia/Jakarta sebagai ISO UTC string untuk query PostgreSQL.
 *
 * Contoh: "2026-12-07" ->
 *   startIso: "2026-12-06T17:00:00.000Z" (2026-12-07 00:00:00 WIB)
 *   endExclusiveIso: "2026-12-07T17:00:00.000Z" (2026-12-08 00:00:00 WIB)
 */
export function getWibDayBounds(dateStr: string): {
  startIso: string;
  endExclusiveIso: string;
} {
  const parsed = parseDateString(dateStr);
  if (!parsed) {
    throw new Error(`Tanggal tidak valid: ${dateStr}`);
  }
  const startUtcMs =
    Date.UTC(parsed.year, parsed.month - 1, parsed.day, 0, 0, 0, 0) - WIB_OFFSET_MS;
  const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000;
  return {
    startIso: new Date(startUtcMs).toISOString(),
    endExclusiveIso: new Date(endUtcMs).toISOString(),
  };
}

/**
 * Menghasilkan batas awal (inklusif) dan batas akhir (eksklusif) satu bulan penuh
 * dalam zona waktu Asia/Jakarta sebagai ISO UTC string.
 */
export function getWibMonthBounds(monthKey: string): {
  startIso: string;
  endExclusiveIso: string;
  year: number;
  month: number;
  daysInMonth: number;
} {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) {
    throw new Error(`Format bulan tidak valid: ${monthKey}`);
  }
  const daysInMonth = getDaysInMonth(parsed.year, parsed.month);
  const startUtcMs =
    Date.UTC(parsed.year, parsed.month - 1, 1, 0, 0, 0, 0) - WIB_OFFSET_MS;
  const nextMonthYear = parsed.month === 12 ? parsed.year + 1 : parsed.year;
  const nextMonth = parsed.month === 12 ? 1 : parsed.month + 1;
  const endUtcMs =
    Date.UTC(nextMonthYear, nextMonth - 1, 1, 0, 0, 0, 0) - WIB_OFFSET_MS;

  return {
    startIso: new Date(startUtcMs).toISOString(),
    endExclusiveIso: new Date(endUtcMs).toISOString(),
    year: parsed.year,
    month: parsed.month,
    daysInMonth,
  };
}

/**
 * Menggeser tanggal "YYYY-MM-DD" sebanyak deltaDays hari (misalnya -1 untuk kemarin).
 */
export function shiftWibDateString(dateStr: string, deltaDays: number): string {
  const parsed = parseDateString(dateStr);
  if (!parsed) {
    throw new Error(`Tanggal tidak valid: ${dateStr}`);
  }
  const ms = Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays);
  const d = new Date(ms);
  return `${pad4(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * Menggeser bulan "YYYY-MM" sebanyak deltaMonths bulan (misalnya -1 untuk bulan lalu).
 */
export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) {
    throw new Error(`Format bulan tidak valid: ${monthKey}`);
  }
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + deltaMonths;
  const newYear = Math.floor(totalMonths / 12);
  const newMonth = (totalMonths % 12) + 1;
  return `${pad4(newYear)}-${pad2(newMonth)}`;
}

/**
 * Mengonversi nilai datetime lokal WIB (YYYY-MM-DD dan HH:mm) ke ISO UTC string.
 */
export function wibLocalDateTimeToIso(dateStr: string, timeStr: string): string | null {
  const parsedDate = parseDateString(dateStr);
  if (!parsedDate) return null;
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim());
  if (!timeMatch) return null;
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = timeMatch[3] ? Number(timeMatch[3]) : 0;
  if (hour > 23 || minute > 59 || second > 59) return null;

  const utcMs =
    Date.UTC(
      parsedDate.year,
      parsedDate.month - 1,
      parsedDate.day,
      hour,
      minute,
      second,
      0
    ) - WIB_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

/**
 * Format jam WIB: "12.30 WIB"
 */
export function formatWibTime(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const p = getWibParts(date);
  return `${pad2(p.hour)}.${pad2(p.minute)} WIB`;
}

/**
 * Format tanggal lengkap bahasa Indonesia: "Senin, 7 Desember 2026"
 */
export function formatIndonesianFullDate(dateStr: string): string {
  const parsed = parseDateString(dateStr);
  if (!parsed) return dateStr;
  const dayOfWeek = new Date(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day)
  ).getUTCDay();
  return `${INDONESIAN_DAYS[dayOfWeek]}, ${parsed.day} ${INDONESIAN_MONTHS[parsed.month - 1]} ${parsed.year}`;
}

/**
 * Format tanggal singkat + waktu WIB: "7 Des 2026, 12.30 WIB"
 */
export function formatIndonesianDateTimeShort(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const p = getWibParts(date);
  return `${p.day} ${INDONESIAN_MONTHS_SHORT[p.month - 1]} ${p.year}, ${pad2(p.hour)}.${pad2(p.minute)} WIB`;
}

/**
 * Format nama bulan dan tahun bahasa Indonesia: "Desember 2026"
 */
export function formatIndonesianMonthYear(monthKey: string): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey;
  return `${INDONESIAN_MONTHS[parsed.month - 1]} ${parsed.year}`;
}

/**
 * Mengembalikan pasangan { date: "YYYY-MM-DD", time: "HH:mm" } dalam WIB
 * untuk pengisian awal input form HTML.
 */
export function getWibInputDateTime(dateInput: Date | string = new Date()): {
  date: string;
  time: string;
} {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const p = getWibParts(date);
  return {
    date: `${pad4(p.year)}-${pad2(p.month)}-${pad2(p.day)}`,
    time: `${pad2(p.hour)}:${pad2(p.minute)}`,
  };
}
