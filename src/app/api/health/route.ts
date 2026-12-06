import { NextResponse } from "next/server";
import { getWibDateString, WIB_TIMEZONE } from "@/lib/datetime";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      timezone: WIB_TIMEZONE,
      todayWib: getWibDateString(),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
