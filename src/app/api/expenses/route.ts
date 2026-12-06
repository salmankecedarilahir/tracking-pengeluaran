import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/auth";
import { parseRupiahAmount } from "@/lib/currency";
import {
  getWibDayBounds,
  getWibMonthBounds,
  getWibMonthKey,
  parseDateString,
  parseMonthKey,
  wibLocalDateTimeToIso,
} from "@/lib/datetime";
import { enrichExpensesWithLabels } from "@/lib/summary";
import {
  createExpenseRecord,
  fetchCategoryCatalog,
  fetchExpensesInRange,
  sanitizeDbErrorMessage,
} from "@/lib/db";

const MAX_NOTE_LENGTH = 200;

export async function GET(request: Request) {
  if (!(await isAuthenticatedRequest(request))) {
    return NextResponse.json(
      { error: "Sesi tidak valid. Silakan login terlebih dahulu." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date")?.trim();
    const monthParam = searchParams.get("month")?.trim();

    let startIso: string;
    let endExclusiveIso: string;

    if (dateParam) {
      if (!parseDateString(dateParam)) {
        return NextResponse.json(
          { error: "Format tanggal tidak valid. Gunakan YYYY-MM-DD." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }
      ({ startIso, endExclusiveIso } = getWibDayBounds(dateParam));
    } else {
      const targetMonth = monthParam || getWibMonthKey();
      if (!parseMonthKey(targetMonth)) {
        return NextResponse.json(
          { error: "Format bulan tidak valid. Gunakan YYYY-MM." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }
      ({ startIso, endExclusiveIso } = getWibMonthBounds(targetMonth));
    }

    const [catalog, rows] = await Promise.all([
      fetchCategoryCatalog(true),
      fetchExpensesInRange(startIso, endExclusiveIso),
    ]);

    return NextResponse.json(
      { expenses: enrichExpensesWithLabels(rows, catalog) },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api/expenses GET] Error:", sanitizeDbErrorMessage(error));
    return NextResponse.json(
      { error: "Gagal mengambil daftar pengeluaran." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  if (!(await isAuthenticatedRequest(request))) {
    return NextResponse.json(
      { error: "Sesi tidak valid. Silakan login terlebih dahulu." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      category_id?: unknown;
      subcategory_id?: unknown;
      amount?: unknown;
      note?: unknown;
      occurred_at?: unknown;
      date_wib?: unknown;
      time_wib?: unknown;
    } | null;

    if (!body) {
      return NextResponse.json(
        { error: "Data permintaan tidak valid." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const categoryId =
      typeof body.category_id === "string" ? body.category_id.trim() : "";
    const subcategoryId =
      typeof body.subcategory_id === "string" ? body.subcategory_id.trim() : "";

    if (!categoryId || !subcategoryId) {
      return NextResponse.json(
        { error: "Kategori dan subkategori wajib dipilih." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const parsedAmount = parseRupiahAmount(
      typeof body.amount === "number" || typeof body.amount === "string"
        ? body.amount
        : ""
    );
    if (!parsedAmount.ok) {
      return NextResponse.json(
        { error: parsedAmount.error },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const catalog = await fetchCategoryCatalog(false);
    const category = catalog.find((c) => c.id === categoryId);
    const subcategory = category?.subcategories.find(
      (s) => s.id === subcategoryId
    );
    if (!category || !subcategory) {
      return NextResponse.json(
        { error: "Kombinasi kategori dan subkategori tidak valid." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const rawNote = typeof body.note === "string" ? body.note.trim() : "";
    if (rawNote.length > MAX_NOTE_LENGTH) {
      return NextResponse.json(
        { error: `Catatan maksimal ${MAX_NOTE_LENGTH} karakter.` },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    let occurredAtIso = new Date().toISOString();
    if (typeof body.date_wib === "string" && body.date_wib.trim()) {
      const timeStr =
        typeof body.time_wib === "string" && body.time_wib.trim()
          ? body.time_wib.trim()
          : "12:00";
      const converted = wibLocalDateTimeToIso(body.date_wib.trim(), timeStr);
      if (!converted) {
        return NextResponse.json(
          { error: "Tanggal atau jam WIB tidak valid." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }
      occurredAtIso = converted;
    } else if (typeof body.occurred_at === "string" && body.occurred_at.trim()) {
      const parsedDate = new Date(body.occurred_at);
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json(
          { error: "Format waktu transaksi tidak valid." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }
      occurredAtIso = parsedDate.toISOString();
    }

    const { expense } = await createExpenseRecord({
      category_id: category.id,
      subcategory_id: subcategory.id,
      amount: parsedAmount.amount,
      note: rawNote || null,
      source: "web",
      occurred_at: occurredAtIso,
    });

    const [enriched] = enrichExpensesWithLabels([expense], catalog);

    return NextResponse.json(
      { expense: enriched },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api/expenses POST] Error:", sanitizeDbErrorMessage(error));
    return NextResponse.json(
      { error: "Gagal menyimpan pengeluaran ke database." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
