import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  CategoryRecord,
  CategoryWithSubcategories,
  ExpenseRecord,
  ExpenseSource,
  SubcategoryRecord,
} from "@/types/expense";
import { buildCategoryCatalog } from "./categories";
import { getSupabaseEnv } from "./env";

let cachedClient: SupabaseClient | null = null;

/**
 * Mengembalikan Supabase client khusus sisi server menggunakan service_role key.
 * Kunci ini tidak pernah dikirim ke browser.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (!cachedClient) {
    const { url, serviceRoleKey } = getSupabaseEnv();
    cachedClient = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedClient;
}

export async function fetchCategoryCatalog(
  includeInactive = false
): Promise<CategoryWithSubcategories[]> {
  const supabase = getSupabaseAdmin();

  let catQuery = supabase
    .from("categories")
    .select("id, name, emoji, color, sort_order, is_active")
    .order("sort_order", { ascending: true });

  let subQuery = supabase
    .from("subcategories")
    .select("id, category_id, name, sort_order, is_active")
    .order("sort_order", { ascending: true });

  if (!includeInactive) {
    catQuery = catQuery.eq("is_active", true);
    subQuery = subQuery.eq("is_active", true);
  }

  const [{ data: cats, error: catErr }, { data: subs, error: subErr }] =
    await Promise.all([catQuery, subQuery]);

  if (catErr) {
    throw new Error(`Gagal memuat kategori dari database: ${catErr.message}`);
  }
  if (subErr) {
    throw new Error(`Gagal memuat subkategori dari database: ${subErr.message}`);
  }

  return buildCategoryCatalog(
    (cats ?? []) as CategoryRecord[],
    (subs ?? []) as SubcategoryRecord[]
  );
}

export async function fetchExpensesInRange(
  startIso: string,
  endExclusiveIso: string
): Promise<ExpenseRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("expenses")
    .select(
      "id, category_id, subcategory_id, amount, note, source, occurred_at, telegram_update_id, telegram_message_id, created_at, updated_at"
    )
    .gte("occurred_at", startIso)
    .lt("occurred_at", endExclusiveIso)
    .order("occurred_at", { ascending: false });

  if (error) {
    throw new Error(`Gagal memuat data pengeluaran: ${error.message}`);
  }

  return ((data ?? []) as ExpenseRecord[]).map((row) => ({
    ...row,
    amount: Number(row.amount),
  }));
}

export interface CreateExpenseInput {
  category_id: string;
  subcategory_id: string;
  amount: number;
  note?: string | null;
  source: ExpenseSource;
  occurred_at?: string;
  telegram_update_id?: number | null;
  telegram_message_id?: number | null;
}

export async function createExpenseRecord(
  input: CreateExpenseInput
): Promise<{ expense: ExpenseRecord; duplicate: boolean }> {
  const supabase = getSupabaseAdmin();

  const payload = {
    category_id: input.category_id,
    subcategory_id: input.subcategory_id,
    amount: input.amount,
    note: input.note?.trim() ? input.note.trim() : null,
    source: input.source,
    occurred_at: input.occurred_at ?? new Date().toISOString(),
    telegram_update_id: input.telegram_update_id ?? null,
    telegram_message_id: input.telegram_message_id ?? null,
  };

  const { data, error } = await supabase
    .from("expenses")
    .insert(payload)
    .select(
      "id, category_id, subcategory_id, amount, note, source, occurred_at, telegram_update_id, telegram_message_id, created_at, updated_at"
    )
    .single();

  if (error) {
    // Kode PostgreSQL 23505 = unique violation (misalnya telegram_update_id duplikat)
    if (error.code === "23505" && input.telegram_update_id != null) {
      const { data: existing } = await supabase
        .from("expenses")
        .select(
          "id, category_id, subcategory_id, amount, note, source, occurred_at, telegram_update_id, telegram_message_id, created_at, updated_at"
        )
        .eq("telegram_update_id", input.telegram_update_id)
        .single();

      if (existing) {
        return {
          expense: {
            ...(existing as ExpenseRecord),
            amount: Number((existing as ExpenseRecord).amount),
          },
          duplicate: true,
        };
      }
    }
    throw new Error(`Gagal menyimpan pengeluaran: ${error.message}`);
  }

  const row = data as ExpenseRecord;
  return {
    expense: {
      ...row,
      amount: Number(row.amount),
    },
    duplicate: false,
  };
}

export interface UpdateExpenseInput {
  category_id: string;
  subcategory_id: string;
  amount: number;
  note?: string | null;
  occurred_at?: string;
}

export async function updateExpenseRecord(
  id: string,
  input: UpdateExpenseInput
): Promise<ExpenseRecord | null> {
  const supabase = getSupabaseAdmin();

  const updateFields: Record<string, unknown> = {
    category_id: input.category_id,
    subcategory_id: input.subcategory_id,
    amount: input.amount,
    note: input.note?.trim() ? input.note.trim() : null,
  };

  if (input.occurred_at) {
    updateFields.occurred_at = input.occurred_at;
  }

  const { data, error } = await supabase
    .from("expenses")
    .update(updateFields)
    .eq("id", id)
    .select(
      "id, category_id, subcategory_id, amount, note, source, occurred_at, telegram_update_id, telegram_message_id, created_at, updated_at"
    )
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memperbarui pengeluaran: ${error.message}`);
  }

  if (!data) return null;
  const row = data as ExpenseRecord;
  return {
    ...row,
    amount: Number(row.amount),
  };
}

export async function deleteExpenseRecord(id: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("expenses")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal menghapus pengeluaran: ${error.message}`);
  }
  return Boolean(data);
}

// ----------------------------------------------------------------------------
// TELEGRAM SESSION STATE (SERVERLESS-SAFE IN POSTGRES)
// ----------------------------------------------------------------------------

export type TelegramSessionStep =
  | "idle"
  | "awaiting_category"
  | "awaiting_subcategory"
  | "awaiting_amount";

export interface TelegramSessionRecord {
  telegram_user_id: number;
  chat_id: number;
  step: TelegramSessionStep;
  selected_category_id: string | null;
  selected_subcategory_id: string | null;
  updated_at: string;
}

export async function getTelegramSession(
  telegramUserId: number
): Promise<TelegramSessionRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("telegram_sessions")
    .select(
      "telegram_user_id, chat_id, step, selected_category_id, selected_subcategory_id, updated_at"
    )
    .eq("telegram_user_id", telegramUserId)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal membaca sesi Telegram: ${error.message}`);
  }
  return (data as TelegramSessionRecord | null) ?? null;
}

export async function upsertTelegramSession(params: {
  telegramUserId: number;
  chatId: number;
  step: TelegramSessionStep;
  selectedCategoryId?: string | null;
  selectedSubcategoryId?: string | null;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("telegram_sessions").upsert(
    {
      telegram_user_id: params.telegramUserId,
      chat_id: params.chatId,
      step: params.step,
      selected_category_id: params.selectedCategoryId ?? null,
      selected_subcategory_id: params.selectedSubcategoryId ?? null,
    },
    { onConflict: "telegram_user_id" }
  );

  if (error) {
    throw new Error(`Gagal menyimpan sesi Telegram: ${error.message}`);
  }
}

// ----------------------------------------------------------------------------
// TELEGRAM UPDATE IDEMPOTENCY
// ----------------------------------------------------------------------------

/**
 * Mengklaim `update_id` secara atomik agar pesan atau callback duplikat dari
 * Telegram tidak diproses dua kali.
 * Mengembalikan `true` jika berhasil diklaim (update baru), atau `false` jika sudah diproses.
 */
export async function claimTelegramUpdate(updateId: number): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("telegram_processed_updates").insert({
    update_id: updateId,
    status: "processing",
  });

  if (error) {
    if (error.code === "23505") {
      return false;
    }
    throw new Error(`Gagal mencatat idempotensi update: ${error.message}`);
  }
  return true;
}

export async function completeTelegramUpdate(updateId: number): Promise<void> {
  const supabase = getSupabaseAdmin();
  await supabase
    .from("telegram_processed_updates")
    .update({ status: "completed", processed_at: new Date().toISOString() })
    .eq("update_id", updateId);
}

export async function releaseTelegramUpdate(updateId: number): Promise<void> {
  const supabase = getSupabaseAdmin();
  await supabase
    .from("telegram_processed_updates")
    .delete()
    .eq("update_id", updateId)
    .eq("status", "processing");
}

// ----------------------------------------------------------------------------
// SCHEDULED JOB IDEMPOTENCY
// ----------------------------------------------------------------------------

export type ScheduledJobType = "morning" | "daily_summary" | "monthly_summary";

export async function hasScheduledJobRun(jobKey: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("scheduled_job_runs")
    .select("job_key")
    .eq("job_key", jobKey)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memeriksa status cron job: ${error.message}`);
  }
  return Boolean(data);
}

export async function recordScheduledJobRun(params: {
  jobKey: string;
  jobType: ScheduledJobType;
  targetDate: string; // YYYY-MM-DD
  metadata?: Record<string, unknown>;
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("scheduled_job_runs").insert({
    job_key: params.jobKey,
    job_type: params.jobType,
    target_date: params.targetDate,
    metadata: params.metadata ?? {},
  });

  if (error) {
    if (error.code === "23505") {
      return false;
    }
    throw new Error(`Gagal mencatat riwayat cron job: ${error.message}`);
  }
  return true;
}

export async function deleteScheduledJobRun(jobKey: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  await supabase.from("scheduled_job_runs").delete().eq("job_key", jobKey);
}
