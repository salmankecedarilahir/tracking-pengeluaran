import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/auth";
import { fetchCategoryCatalog, sanitizeDbErrorMessage } from "@/lib/db";

export async function GET(request: Request) {
  if (!(await isAuthenticatedRequest(request))) {
    return NextResponse.json(
      { error: "Sesi tidak valid. Silakan login terlebih dahulu." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const categories = await fetchCategoryCatalog(false);
    return NextResponse.json(
      { categories },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api/categories] Error:", sanitizeDbErrorMessage(error));
    return NextResponse.json(
      { error: "Gagal mengambil daftar kategori dari database." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
