import { describe, expect, it } from "vitest";
import {
  formatPercentage,
  formatRupiah,
  formatThousands,
  parseRupiahAmount,
} from "@/lib/currency";

describe("parseRupiahAmount", () => {
  it("menerima angka bulat polos dan format titik ribuan Indonesia", () => {
    expect(parseRupiahAmount("25000")).toEqual({ ok: true, amount: 25000 });
    expect(parseRupiahAmount("25.000")).toEqual({ ok: true, amount: 25000 });
    expect(parseRupiahAmount("1.250.000")).toEqual({
      ok: true,
      amount: 1250000,
    });
    expect(parseRupiahAmount("500")).toEqual({ ok: true, amount: 500 });
    expect(parseRupiahAmount("  15.000  ")).toEqual({ ok: true, amount: 15000 });
    expect(parseRupiahAmount(45000)).toEqual({ ok: true, amount: 45000 });
  });

  it("menolak nominal nol, negatif, desimal, atau format ambigu", () => {
    const invalidInputs: Array<string | number> = [
      "",
      "   ",
      "0",
      "000",
      "0.000",
      "025000",
      "-25000",
      "-1.000",
      "25.5",
      "25.00",
      "25.000.00",
      "25,000",
      "25,5",
      "25k",
      "25rb",
      "Rp25.000",
      "25 000",
      "dua puluh ribu",
      0,
      -5000,
      25.5,
      Number.NaN,
    ];

    for (const input of invalidInputs) {
      const result = parseRupiahAmount(input);
      expect(result.ok, `Seharusnya menolak input: ${String(input)}`).toBe(
        false
      );
    }
  });
});

describe("formatRupiah & formatPercentage", () => {
  it("memformat angka Rupiah dan ribuan dengan benar", () => {
    expect(formatRupiah(0)).toBe("Rp0");
    expect(formatRupiah(25000)).toBe("Rp25.000");
    expect(formatRupiah(1250000)).toBe("Rp1.250.000");
    expect(formatRupiah(-15000)).toBe("-Rp15.000");
    expect(formatThousands(25000)).toBe("25.000");
  });

  it("memformat persentase gaya Indonesia", () => {
    expect(formatPercentage(0)).toBe("0%");
    expect(formatPercentage(50)).toBe("50%");
    expect(formatPercentage(33.333)).toBe("33,3%");
    expect(formatPercentage(66.666)).toBe("66,7%");
  });
});
