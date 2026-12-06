import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/auth";
import { getDashboardData } from "@/lib/dashboard-service";
import { sanitizeDbErrorMessage } from "@/lib/db";
import { parseMonthKey } from "@/lib/datetime";

export async function GET(request: Request) {
  if (!(await isAuthenticatedRequest(request))) {
    return NextResponse.json(
      { error: "Sesi tidak valid. Silakan login terlebih dahulu." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get("month")?.trim() || undefined;
    if (monthParam && !parseMonthKey(monthParam)) {
      return NextResponse.json(
        { error: "Format parameter bulan tidak valid. Gunakan format YYYY-MM." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = await getDashboardData(monthParam);
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[api/dashboard] Error:", sanitizeDbErrorMessage(error));
    return NextResponse.json(
      {
        error:
          "Gagal memuat data dashboard. Pastikan koneksi Neon PostgreSQL (DATABASE_URL) dan skema tabel sudah terpasang.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
