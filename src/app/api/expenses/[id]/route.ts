import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/auth";
import { parseRupiahAmount } from "@/lib/currency";
import { wibLocalDateTimeToIso } from "@/lib/datetime";
import { enrichExpensesWithLabels } from "@/lib/summary";
import {
  deleteExpenseRecord,
  fetchCategoryCatalog,
  sanitizeDbErrorMessage,
  updateExpenseRecord,
} from "@/lib/db";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NOTE_LENGTH = 200;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!(await isAuthenticatedRequest(request))) {
    return NextResponse.json(
      { error: "Sesi tidak valid. Silakan login terlebih dahulu." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "ID transaksi tidak valid." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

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
        { error: "Data perubahan tidak valid." },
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

    let occurredAtIso: string | undefined;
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

    const updated = await updateExpenseRecord(id, {
      category_id: category.id,
      subcategory_id: subcategory.id,
      amount: parsedAmount.amount,
      note: rawNote || null,
      occurred_at: occurredAtIso,
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [enriched] = enrichExpensesWithLabels([updated], catalog);

    return NextResponse.json(
      { expense: enriched },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(
      "[api/expenses/[id] PATCH] Error:",
      sanitizeDbErrorMessage(error)
    );
    return NextResponse.json(
      { error: "Gagal memperbarui transaksi di database." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!(await isAuthenticatedRequest(request))) {
    return NextResponse.json(
      { error: "Sesi tidak valid. Silakan login terlebih dahulu." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "ID transaksi tidak valid." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const deleted = await deleteExpenseRecord(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan atau sudah dihapus." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { ok: true, id },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(
      "[api/expenses/[id] DELETE] Error:",
      sanitizeDbErrorMessage(error)
    );
    return NextResponse.json(
      { error: "Gagal menghapus transaksi dari database." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
