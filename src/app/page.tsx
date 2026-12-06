import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { DashboardClient } from "@/components/DashboardClient";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { getDashboardData } from "@/lib/dashboard-service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const secret = process.env.SESSION_SECRET?.trim();

  if (!(await verifySessionToken(token, secret))) {
    redirect("/login");
  }

  let initialData = null;
  let errorMessage: string | null = null;

  try {
    initialData = await getDashboardData();
  } catch (error) {
    errorMessage =
      error instanceof Error
        ? error.message
        : "Terjadi kesalahan saat menghubungkan ke database.";
  }

  if (initialData) {
    return <DashboardClient initialData={initialData} />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
        <div className="mb-3 flex items-center gap-2.5 text-amber-700">
          <AlertTriangle className="h-5 w-5" />
          <h1 className="text-base font-bold">
            Database Belum Siap atau Belum Terhubung
          </h1>
        </div>
        <p className="text-sm leading-relaxed text-slate-600">
          {errorMessage}
        </p>
        <div className="mt-4 rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
          <p className="font-semibold text-slate-800">Langkah cepat:</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4">
            <li>
              Pastikan <code>SUPABASE_URL</code> dan{" "}
              <code>SUPABASE_SERVICE_ROLE_KEY</code> sudah terisi benar.
            </li>
            <li>
              Jalankan file <code>supabase/schema.sql</code> di Supabase SQL
              Editor untuk membuat tabel dan kategori awal.
            </li>
            <li>Muat ulang halaman ini setelah selesai.</li>
          </ol>
        </div>
      </div>
    </main>
  );
}
