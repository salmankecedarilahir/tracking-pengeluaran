import { afterEach, describe, expect, it } from "vitest";
import {
  createDbRepository,
  sanitizeDbErrorMessage,
  type SqlClient,
} from "@/lib/db";
import { getDatabaseUrl } from "@/lib/env";

interface CapturedCall {
  sqlText: string;
  params: unknown[];
}

function createFakeSqlClient(
  handler: (sqlText: string, params: unknown[]) => unknown[]
): {
  sql: SqlClient;
  calls: CapturedCall[];
  transactionCount: () => number;
} {
  const calls: CapturedCall[] = [];
  let txCount = 0;

  const exec = ((
    strings: TemplateStringsArray,
    ...params: unknown[]
  ): Promise<unknown[]> => {
    const sqlText = strings.join("?").replace(/\s+/g, " ").trim();
    calls.push({ sqlText, params });
    try {
      return Promise.resolve(handler(sqlText, params));
    } catch (error) {
      return Promise.reject(error);
    }
  }) as unknown as SqlClient;

  (exec as unknown as Record<string, unknown>).transaction = async (
    arg: ((txn: SqlClient) => Array<Promise<unknown[]>>) | Array<Promise<unknown[]>>
  ) => {
    txCount += 1;
    const queries = typeof arg === "function" ? arg(exec) : arg;
    return Promise.all(queries);
  };

  return {
    sql: exec,
    calls,
    transactionCount: () => txCount,
  };
}

describe("Neon PostgreSQL repository (createDbRepository)", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("memvalidasi DATABASE_URL tanpa membocorkan nilai rahasia pada pesan error", () => {
    delete process.env.DATABASE_URL;
    expect(() => getDatabaseUrl()).toThrow("DATABASE_URL");

    process.env.DATABASE_URL = "http://secret-user:secret-pass@example.com/db";
    expect(() => getDatabaseUrl()).toThrow("Format environment variable");
    try {
      getDatabaseUrl();
    } catch (err) {
      expect((err as Error).message).not.toContain("secret-pass");
    }

    process.env.DATABASE_URL =
      "postgresql://user:pass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
    expect(getDatabaseUrl()).toContain("neon.tech");
  });

  it("menyensor connection string PostgreSQL pada sanitizeDbErrorMessage", () => {
    const leaked = new Error(
      "connect ECONNREFUSED postgresql://neondb_owner:SuperSecretPass@ep-abc.aws.neon.tech/neondb?sslmode=require"
    );
    const sanitized = sanitizeDbErrorMessage(leaked);
    expect(sanitized).toContain("[REDACTED_DATABASE_URL]");
    expect(sanitized).not.toContain("SuperSecretPass");
    expect(sanitized).not.toContain("neondb_owner");
  });

  it("mengklaim webhook update_id secara idempoten (duplikat mengembalikan false)", async () => {
    const seen = new Set<number>();
    const fake = createFakeSqlClient((sqlText, params) => {
      if (sqlText.includes("INSERT INTO public.telegram_processed_updates")) {
        const updateId = Number(params[0]);
        if (seen.has(updateId)) return [];
        seen.add(updateId);
        return [{ update_id: updateId }];
      }
      return [];
    });

    const repo = createDbRepository(() => fake.sql);

    expect(await repo.claimTelegramUpdate(55001)).toBe(true);
    expect(await repo.claimTelegramUpdate(55001)).toBe(false);
    expect(fake.calls[0].sqlText).toContain("ON CONFLICT (update_id) DO NOTHING");
  });

  it("mencegah pencatatan cron job duplikat pada job_key yang sama", async () => {
    const seenJobs = new Set<string>();
    const fake = createFakeSqlClient((sqlText, params) => {
      if (sqlText.includes("INSERT INTO public.scheduled_job_runs")) {
        const jobKey = String(params[0]);
        if (seenJobs.has(jobKey)) return [];
        seenJobs.add(jobKey);
        return [{ job_key: jobKey }];
      }
      if (sqlText.includes("SELECT job_key FROM public.scheduled_job_runs")) {
        const jobKey = String(params[0]);
        return seenJobs.has(jobKey) ? [{ job_key: jobKey }] : [];
      }
      return [];
    });

    const repo = createDbRepository(() => fake.sql);

    expect(await repo.hasScheduledJobRun("morning:2026-12-07")).toBe(false);
    expect(
      await repo.recordScheduledJobRun({
        jobKey: "morning:2026-12-07",
        jobType: "morning",
        targetDate: "2026-12-07",
      })
    ).toBe(true);
    expect(await repo.hasScheduledJobRun("morning:2026-12-07")).toBe(true);
    expect(
      await repo.recordScheduledJobRun({
        jobKey: "morning:2026-12-07",
        jobType: "morning",
        targetDate: "2026-12-07",
      })
    ).toBe(false);
  });

  it("menyimpan transaksi Telegram + reset sesi dalam satu transaksi atomik dan menangani duplikat", async () => {
    const expensesByUpdate = new Map<number, Record<string, unknown>>();
    const fake = createFakeSqlClient((sqlText, params) => {
      if (sqlText.includes("INSERT INTO public.expenses")) {
        const updateId = Number(params[4]);
        if (expensesByUpdate.has(updateId)) {
          return []; // Simulasikan ON CONFLICT DO NOTHING
        }
        const row = {
          id: "11111111-1111-4111-8111-111111111111",
          category_id: params[0],
          subcategory_id: params[1],
          amount: String(params[2]), // Simulasikan BIGINT string dari PostgreSQL
          note: null,
          source: "telegram",
          occurred_at: new Date(String(params[3])), // Simulasikan Date object dari Neon
          telegram_update_id: String(updateId),
          telegram_message_id: String(params[5]),
          created_at: new Date("2026-12-07T05:30:00.000Z"),
          updated_at: new Date("2026-12-07T05:30:00.000Z"),
        };
        expensesByUpdate.set(updateId, row);
        return [row];
      }
      if (sqlText.includes("FROM public.expenses WHERE telegram_update_id")) {
        const existing = expensesByUpdate.get(Number(params[0]));
        return existing ? [existing] : [];
      }
      return [];
    });

    const repo = createDbRepository(() => fake.sql);

    const first = await repo.saveTelegramExpenseAndResetSession({
      telegramUserId: 999001,
      chatId: 999001,
      category_id: "primer",
      subcategory_id: "primer_makanan",
      amount: 25000,
      occurred_at: "2026-12-07T05:30:00.000Z",
      telegram_update_id: 77001,
      telegram_message_id: 12,
    });

    expect(fake.transactionCount()).toBe(1);
    expect(first.duplicate).toBe(false);
    expect(first.expense.amount).toBe(25000);
    expect(typeof first.expense.occurred_at).toBe("string");
    expect(first.expense.telegram_update_id).toBe(77001);

    // Panggilan kedua dengan update_id yang sama tidak boleh menciptakan baris baru
    const second = await repo.saveTelegramExpenseAndResetSession({
      telegramUserId: 999001,
      chatId: 999001,
      category_id: "primer",
      subcategory_id: "primer_makanan",
      amount: 25000,
      occurred_at: "2026-12-07T05:30:00.000Z",
      telegram_update_id: 77001,
      telegram_message_id: 12,
    });

    expect(second.duplicate).toBe(true);
    expect(second.expense.id).toBe(first.expense.id);
  });

  it("memuat dan menormalisasi kategori & transaksi dengan parameterisasi yang aman", async () => {
    const fake = createFakeSqlClient((sqlText) => {
      if (sqlText.includes("FROM public.categories")) {
        return [
          {
            id: "primer",
            name: "Primer",
            emoji: "🟢",
            color: "#059669",
            sort_order: 1,
            is_active: true,
          },
        ];
      }
      if (sqlText.includes("FROM public.subcategories")) {
        return [
          {
            id: "primer_makanan",
            category_id: "primer",
            name: "Makanan",
            sort_order: 1,
            is_active: true,
          },
        ];
      }
      if (sqlText.includes("FROM public.expenses")) {
        return [
          {
            id: "22222222-2222-4222-8222-222222222222",
            category_id: "primer",
            subcategory_id: "primer_makanan",
            amount: "35000",
            note: "Nasi padang",
            source: "web",
            occurred_at: new Date("2026-12-07T05:00:00.000Z"),
            telegram_update_id: null,
            telegram_message_id: null,
            created_at: new Date("2026-12-07T05:00:00.000Z"),
            updated_at: new Date("2026-12-07T05:00:00.000Z"),
          },
        ];
      }
      return [];
    });

    const repo = createDbRepository(() => fake.sql);
    const catalog = await repo.fetchCategoryCatalog(false);
    expect(catalog).toHaveLength(1);
    expect(catalog[0].subcategories[0].name).toBe("Makanan");

    const expenses = await repo.fetchExpensesInRange(
      "2026-12-06T17:00:00.000Z",
      "2026-12-07T17:00:00.000Z"
    );
    expect(expenses).toHaveLength(1);
    expect(expenses[0].amount).toBe(35000);
    expect(expenses[0].occurred_at).toBe("2026-12-07T05:00:00.000Z");
  });
});
