import { describe, expect, it } from "vitest";
import {
  formatIndonesianFullDate,
  formatIndonesianMonthYear,
  formatWibTime,
  getDaysInMonth,
  getWibDateString,
  getWibDayBounds,
  getWibMonthBounds,
  isLastDayOfMonthWib,
  isLeapYear,
  shiftMonthKey,
  shiftWibDateString,
  wibLocalDateTimeToIso,
} from "@/lib/datetime";

describe("aturan tahun kabisat & jumlah hari per bulan", () => {
  it("menerapkan aturan tahun kabisat Gregorian dengan tepat (bukan sekadar kelipatan 4)", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2025)).toBe(false);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(1900)).toBe(false); // Habis dibagi 100, bukan 400
    expect(isLeapYear(2100)).toBe(false); // Habis dibagi 100, bukan 400
    expect(isLeapYear(2000)).toBe(true); // Habis dibagi 400
    expect(isLeapYear(2400)).toBe(true); // Habis dibagi 400
  });

  it("mengembalikan jumlah hari yang tepat untuk semua jenis bulan", () => {
    expect(getDaysInMonth(2026, 1)).toBe(31); // Januari
    expect(getDaysInMonth(2026, 2)).toBe(28); // Februari non-kabisat
    expect(getDaysInMonth(2024, 2)).toBe(29); // Februari kabisat
    expect(getDaysInMonth(2028, 2)).toBe(29); // Februari kabisat
    expect(getDaysInMonth(2100, 2)).toBe(28); // Februari abad non-kabisat
    expect(getDaysInMonth(2000, 2)).toBe(29); // Februari abad kabisat
    expect(getDaysInMonth(2026, 4)).toBe(30); // April
    expect(getDaysInMonth(2026, 12)).toBe(31); // Desember
  });

  it("mendeteksi tanggal terakhir bulan pada zona waktu Asia/Jakarta", () => {
    // 2026-01-31 23:59 WIB -> 2026-01-31T16:59:00Z
    expect(isLastDayOfMonthWib(new Date("2026-01-31T16:59:00.000Z"))).toBe(true);
    // 2026-01-30 23:59 WIB
    expect(isLastDayOfMonthWib(new Date("2026-01-30T16:59:00.000Z"))).toBe(false);
    // 2026-02-28 23:59 WIB (non-kabisat)
    expect(isLastDayOfMonthWib(new Date("2026-02-28T16:59:00.000Z"))).toBe(true);
    // 2028-02-28 23:59 WIB (kabisat, belum hari terakhir!)
    expect(isLastDayOfMonthWib(new Date("2028-02-28T16:59:00.000Z"))).toBe(false);
    // 2028-02-29 23:59 WIB (kabisat, hari terakhir!)
    expect(isLastDayOfMonthWib(new Date("2028-02-29T16:59:00.000Z"))).toBe(true);
    // 2026-04-30 23:59 WIB
    expect(isLastDayOfMonthWib(new Date("2026-04-30T16:59:00.000Z"))).toBe(true);
  });
});

describe("konsistensi zona waktu Asia/Jakarta (WIB)", () => {
  it("menentukan tanggal WIB dengan benar walau melintasi tengah malam UTC", () => {
    // 2026-12-06T17:00:00Z = 2026-12-07 00:00 WIB
    expect(getWibDateString(new Date("2026-12-06T17:00:00.000Z"))).toBe(
      "2026-12-07"
    );
    // 2026-12-07T16:59:30Z = 2026-12-07 23:59:30 WIB (transaksi setelah cron 23:59 tetap 7 Des!)
    expect(getWibDateString(new Date("2026-12-07T16:59:30.000Z"))).toBe(
      "2026-12-07"
    );
    expect(formatWibTime(new Date("2026-12-07T05:30:00.000Z"))).toBe(
      "12.30 WIB"
    );
  });

  it("menghasilkan batas hari dan bulan WIB sebagai UTC ISO yang akurat", () => {
    expect(getWibDayBounds("2026-12-07")).toEqual({
      startIso: "2026-12-06T17:00:00.000Z",
      endExclusiveIso: "2026-12-07T17:00:00.000Z",
    });

    const febLeap = getWibMonthBounds("2028-02");
    expect(febLeap.daysInMonth).toBe(29);
    expect(febLeap.startIso).toBe("2028-01-31T17:00:00.000Z");
    expect(febLeap.endExclusiveIso).toBe("2028-02-29T17:00:00.000Z");
  });

  it("menggeser tanggal & bulan serta mengonversi waktu lokal WIB dengan akurat", () => {
    expect(shiftWibDateString("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftWibDateString("2028-03-01", -1)).toBe("2028-02-29");
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
    expect(wibLocalDateTimeToIso("2026-12-07", "12:30")).toBe(
      "2026-12-07T05:30:00.000Z"
    );
    expect(formatIndonesianFullDate("2026-12-07")).toBe(
      "Senin, 7 Desember 2026"
    );
    expect(formatIndonesianMonthYear("2026-12")).toBe("Desember 2026");
  });
});
