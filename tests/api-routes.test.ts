import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { DEFAULT_CATEGORY_CATALOG } from "@/lib/categories";
import type { CategoryWithSubcategories, ExpenseRecord } from "@/types/expense";

let fakeExpenses: ExpenseRecord[] = [];
let fakeCatalog: CategoryWithSubcategories[] = [...DEFAULT_CATEGORY_CATALOG];

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...actual,
    fetchCategoryCatalog: vi.fn(async (includeInactive = false) => {
      if (includeInactive) return fakeCatalog;
      return fakeCatalog
        .filter((c) => c.is_active)
        .map((c) => ({
          ...c,
          subcategories: c.subcategories.filter((s) => s.is_active),
        }));
    }),
    fetchExpensesInRange: vi.fn(async (startIso: string, endExclusiveIso: string) => {
      const startMs = Date.parse(startIso);
      const endMs = Date.parse(endExclusiveIso);
      return fakeExpenses
        .filter((e) => {
          const t = Date.parse(e.occurred_at);
          return t >= startMs && t < endMs;
        })
        .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
    }),
    createExpenseRecord: vi.fn(async (input) => {
      const now = new Date().toISOString();
      const created: ExpenseRecord = {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        category_id: input.category_id,
        subcategory_id: input.subcategory_id,
        amount: input.amount,
        note: input.note ?? null,
        source: input.source,
        occurred_at: input.occurred_at ?? now,
        telegram_update_id: input.telegram_update_id ?? null,
        telegram_message_id: input.telegram_message_id ?? null,
        created_at: now,
        updated_at: now,
      };
      fakeExpenses.push(created);
      return { expense: created, duplicate: false };
    }),
    updateExpenseRecord: vi.fn(async (id: string, input) => {
      const idx = fakeExpenses.findIndex((e) => e.id === id);
      if (idx === -1) return null;
      const updated: ExpenseRecord = {
        ...fakeExpenses[idx],
        category_id: input.category_id,
        subcategory_id: input.subcategory_id,
        amount: input.amount,
        note: input.note ?? null,
        occurred_at: input.occurred_at ?? fakeExpenses[idx].occurred_at,
        updated_at: new Date().toISOString(),
      };
      fakeExpenses[idx] = updated;
      return updated;
    }),
    deleteExpenseRecord: vi.fn(async (id: string) => {
      const before = fakeExpenses.length;
      fakeExpenses = fakeExpenses.filter((e) => e.id !== id);
      return fakeExpenses.length < before;
    }),
  };
});

vi.mock("@/lib/telegram/handler", () => ({
  handleTelegramUpdate: vi.fn(async () => ({ status: "ok" })),
}));

import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as categoriesGet } from "@/app/api/categories/route";
import { GET as dashboardGet } from "@/app/api/dashboard/route";
import {
  GET as expensesGet,
  POST as expensesPost,
} from "@/app/api/expenses/route";
import {
  DELETE as expenseDelete,
  PATCH as expensePatch,
} from "@/app/api/expenses/[id]/route";
import { POST as webhookPost } from "@/app/api/telegram/webhook/route";

describe("API routes integration (auth, CRUD, dashboard, webhook)", () => {
  const envBackup = { ...process.env };
  const sessionSecret = "integration-test-session-secret-32-chars-minimum";
  let authCookieHeader = "";

  beforeEach(async () => {
    vi.clearAllMocks();
    fakeExpenses = [];
    fakeCatalog = [...DEFAULT_CATEGORY_CATALOG];
    process.env.DASHBOARD_PASSWORD = "MyStrongPassword!2026";
    process.env.SESSION_SECRET = sessionSecret;
    process.env.TELEGRAM_WEBHOOK_SECRET = "webhook-secret-token-123456";
    const token = await createSessionToken(sessionSecret);
    authCookieHeader = `${SESSION_COOKIE_NAME}=${token}`;
  });

  afterEach(() => {
    process.env = { ...envBackup };
  });

  it("menangani login, cookie HttpOnly, logout, dan proteksi brute-force", async () => {
    // Password kosong -> 400
    const emptyRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.1",
        },
        body: JSON.stringify({ password: "" }),
      })
    );
    expect(emptyRes.status).toBe(400);

    // Password salah -> 401
    const wrongRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.1",
        },
        body: JSON.stringify({ password: "wrong-password" }),
      })
    );
    expect(wrongRes.status).toBe(401);

    // Password benar -> 200 + Set-Cookie HttpOnly + Cache-Control no-store
    const okRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.1",
        },
        body: JSON.stringify({ password: "MyStrongPassword!2026" }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    const setCookie = okRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");

    // Brute-force lockout (7 gagal dari IP baru -> percobaan ke-8 mendapat 429)
    for (let i = 0; i < 7; i++) {
      const failRes = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.0.0.99",
          },
          body: JSON.stringify({ password: "bad" }),
        })
      );
      expect(failRes.status).toBe(401);
    }
    const lockedRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.0.0.99",
        },
        body: JSON.stringify({ password: "MyStrongPassword!2026" }),
      })
    );
    expect(lockedRes.status).toBe(429);

    // Logout -> clear cookie
    const logoutRes = await logoutPost();
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("menolak seluruh API dashboard tanpa cookie atau dengan cookie percent-encoding rusak (401, bukan 500)", async () => {
    const malformedCookie = `${SESSION_COOKIE_NAME}=%E0%A4%A`;
    const cases = [
      dashboardGet(new Request("http://localhost:3000/api/dashboard")),
      dashboardGet(
        new Request("http://localhost:3000/api/dashboard", {
          headers: { cookie: malformedCookie },
        })
      ),
      categoriesGet(new Request("http://localhost:3000/api/categories")),
      expensesGet(new Request("http://localhost:3000/api/expenses")),
      expensesPost(
        new Request("http://localhost:3000/api/expenses", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        })
      ),
      expensePatch(
        new Request(
          "http://localhost:3000/api/expenses/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          { method: "PATCH" }
        ),
        { params: Promise.resolve({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }) }
      ),
      expenseDelete(
        new Request(
          "http://localhost:3000/api/expenses/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          { method: "DELETE" }
        ),
        { params: Promise.resolve({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }) }
      ),
    ];

    const responses = await Promise.all(cases);
    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it("menjalankan alur CRUD lengkap (POST -> GET -> PATCH -> DELETE) dan validasi input", async () => {
    // Validasi menolak subkategori yang salah kategori (Nongkrong Sekunder tidak boleh masuk Tersier)
    const mismatchRes = await expensesPost(
      new Request("http://localhost:3000/api/expenses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: authCookieHeader,
        },
        body: JSON.stringify({
          category_id: "tersier",
          subcategory_id: "sekunder_nongkrong",
          amount: "25.000",
        }),
      })
    );
    expect(mismatchRes.status).toBe(400);

    // Validasi menolak nominal ambigu
    const invalidAmtRes = await expensesPost(
      new Request("http://localhost:3000/api/expenses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: authCookieHeader,
        },
        body: JSON.stringify({
          category_id: "primer",
          subcategory_id: "primer_makanan",
          amount: "25,000",
        }),
      })
    );
    expect(invalidAmtRes.status).toBe(400);

    // Tambah transaksi valid dengan format 25.000 & waktu WIB
    const createRes = await expensesPost(
      new Request("http://localhost:3000/api/expenses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: authCookieHeader,
        },
        body: JSON.stringify({
          category_id: "sekunder",
          subcategory_id: "sekunder_nongkrong",
          amount: "25.000",
          note: "Kopi sore",
          date_wib: "2026-12-07",
          time_wib: "15:30",
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      expense: {
        id: string;
        amount: number;
        occurred_at: string;
        subcategory_name: string;
        source: string;
      };
    };
    expect(createdBody.expense.amount).toBe(25000);
    expect(createdBody.expense.occurred_at).toBe("2026-12-07T08:30:00.000Z");
    expect(createdBody.expense.subcategory_name).toBe("Nongkrong");
    expect(createdBody.expense.source).toBe("web");

    // Cek dashboard bulan 2026-12 menampilkan transaksi tersebut
    const dashRes = await dashboardGet(
      new Request("http://localhost:3000/api/dashboard?month=2026-12", {
        headers: { cookie: authCookieHeader },
      })
    );
    expect(dashRes.status).toBe(200);
    const dashBody = (await dashRes.json()) as {
      monthlySummary: { totalAmount: number; transactionCount: number };
    };
    expect(dashBody.monthlySummary.totalAmount).toBe(25000);
    expect(dashBody.monthlySummary.transactionCount).toBe(1);

    // Edit transaksi (PATCH) ke Tersier -> Nongkrong sama teman sebesar 40000
    const patchRes = await expensePatch(
      new Request(
        `http://localhost:3000/api/expenses/${createdBody.expense.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            cookie: authCookieHeader,
          },
          body: JSON.stringify({
            category_id: "tersier",
            subcategory_id: "tersier_nongkrong_sama_teman",
            amount: 40000,
            note: "Malam minggu",
            date_wib: "2026-12-07",
            time_wib: "20:00",
          }),
        }
      ),
      { params: Promise.resolve({ id: createdBody.expense.id }) }
    );
    expect(patchRes.status).toBe(200);
    const patchedBody = (await patchRes.json()) as {
      expense: { amount: number; subcategory_name: string };
    };
    expect(patchedBody.expense.amount).toBe(40000);
    expect(patchedBody.expense.subcategory_name).toBe("Nongkrong sama teman");

    // Tolak UUID tidak valid
    const badIdRes = await expenseDelete(
      new Request("http://localhost:3000/api/expenses/not-a-uuid", {
        method: "DELETE",
        headers: { cookie: authCookieHeader },
      }),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(badIdRes.status).toBe(400);

    // Hapus transaksi (DELETE)
    const delRes = await expenseDelete(
      new Request(
        `http://localhost:3000/api/expenses/${createdBody.expense.id}`,
        {
          method: "DELETE",
          headers: { cookie: authCookieHeader },
        }
      ),
      { params: Promise.resolve({ id: createdBody.expense.id }) }
    );
    expect(delRes.status).toBe(200);
    expect(fakeExpenses).toHaveLength(0);
  });

  it("tetap menampilkan label & nominal subkategori non-aktif historis di dashboard, tetapi menyembunyikannya dari katalog form input", async () => {
    fakeCatalog = DEFAULT_CATEGORY_CATALOG.map((cat) =>
      cat.id === "tersier"
        ? {
            ...cat,
            subcategories: cat.subcategories.map((sub) =>
              sub.id === "tersier_rokok" ? { ...sub, is_active: false } : sub
            ),
          }
        : cat
    );
    fakeExpenses = [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        category_id: "tersier",
        subcategory_id: "tersier_rokok",
        amount: 32000,
        note: null,
        source: "telegram",
        occurred_at: "2026-12-05T05:00:00.000Z",
        created_at: "2026-12-05T05:00:00.000Z",
        updated_at: "2026-12-05T05:00:00.000Z",
      },
    ];

    const res = await dashboardGet(
      new Request("http://localhost:3000/api/dashboard?month=2026-12", {
        headers: { cookie: authCookieHeader },
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      categoriesCatalog: CategoryWithSubcategories[];
      monthlySummary: {
        totalAmount: number;
        categories: Array<{
          categoryId: string;
          subcategories: Array<{ subcategoryId: string; totalAmount: number }>;
        }>;
      };
      expenses: Array<{ subcategory_name: string }>;
    };

    // Form dropdown tidak menampilkan subkategori non-aktif
    const tersierFormSubs =
      body.categoriesCatalog.find((c) => c.id === "tersier")?.subcategories ?? [];
    expect(tersierFormSubs.some((s) => s.id === "tersier_rokok")).toBe(false);

    // Ringkasan & riwayat tetap menampilkan label "Rokok" dan nominal Rp32.000
    expect(body.monthlySummary.totalAmount).toBe(32000);
    expect(body.expenses[0].subcategory_name).toBe("Rokok");
    const tersierSummarySubs =
      body.monthlySummary.categories.find((c) => c.categoryId === "tersier")
        ?.subcategories ?? [];
    expect(
      tersierSummarySubs.find((s) => s.subcategoryId === "tersier_rokok")
        ?.totalAmount
    ).toBe(32000);
  });

  it("memverifikasi secret token dan payload pada /api/telegram/webhook", async () => {
    const noSecretRes = await webhookPost(
      new Request("http://localhost:3000/api/telegram/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ update_id: 1 }),
      })
    );
    expect(noSecretRes.status).toBe(401);

    const wrongSecretRes = await webhookPost(
      new Request("http://localhost:3000/api/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-bot-api-secret-token": "wrong-secret",
        },
        body: JSON.stringify({ update_id: 1 }),
      })
    );
    expect(wrongSecretRes.status).toBe(401);

    const badPayloadRes = await webhookPost(
      new Request("http://localhost:3000/api/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-bot-api-secret-token": "webhook-secret-token-123456",
        },
        body: JSON.stringify({ not_an_update: true }),
      })
    );
    expect(badPayloadRes.status).toBe(400);

    const okRes = await webhookPost(
      new Request("http://localhost:3000/api/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-bot-api-secret-token": "webhook-secret-token-123456",
        },
        body: JSON.stringify({ update_id: 999 }),
      })
    );
    expect(okRes.status).toBe(200);
  });
});
