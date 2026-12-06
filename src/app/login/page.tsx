import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const secret = process.env.SESSION_SECRET?.trim();

  if (await verifySessionToken(token, secret)) {
    redirect("/");
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <LoginForm />
      <p className="mt-6 text-center text-xs text-slate-400">
        Terhubung ke database yang sama dengan Telegram Bot pribadi Anda.
      </p>
    </main>
  );
}
