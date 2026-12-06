import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type {
  CategoryRecord,
  CategoryWithSubcategories,
  ExpenseRecord,
  ExpenseSource,
  SubcategoryRecord,
} from "@/types/expense";
import { buildCategoryCatalog } from "./categories";
import { getDatabaseUrl } from "./env";

export type SqlClient = NeonQueryFunction<false, false>;

let cachedSql: SqlClient | null = null;
let cachedConnectionKey: string | null = null;

/**
 * Mengembalikan klien query HTTP Neon PostgreSQL khusus sisi server.
 * Connection string dibaca hanya dari `process.env.DATABASE_URL` dan tidak
 * pernah diekspos ke browser atau dicetak ke log.
 */
export function getSqlClient(): SqlClient {
  const databaseUrl = getDatabaseUrl();
  if (!cachedSql || cachedConnectionKey !== databaseUrl) {
    cachedSql = neon(databaseUrl);
    cachedConnectionKey = databaseUrl;
  }
  return cachedSql;
}

/**
 * Menghapus kemungkinan kemunculan connection string PostgreSQL dari pesan
 * error agar kredensial tidak pernah bocor ke log atau respons API.
 */
export function sanitizeDbErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error ? error.message : "Kesalahan database tidak diketahui";
  return raw.replace(/postgres(?:ql)?:\/\/\S+/gi, "[REDACTED_DATABASE_URL]");
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value);
}

function normalizeCategoryRow(row: Record<string, unknown>): CategoryRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    emoji: String(row.emoji),
    color: String(row.color),
    sort_order: Number(row.sort_order),
    is_active: Boolean(row.is_active),
  };
}

function normalizeSubcategoryRow(
  row: Record<string, unknown>
): SubcategoryRecord {
  return {
    id: String(row.id),
    category_id: String(row.category_id),
    name: String(row.name),
    sort_order: Number(row.sort_order),
    is_active: Boolean(row.is_active),
  };
}

function normalizeExpenseRow(row: Record<string, unknown>): ExpenseRecord {
  return {
    id: String(row.id),
    category_id: String(row.category_id),
    subcategory_id: String(row.subcategory_id),
    amount: Number(row.amount),
    note: row.note == null ? null : String(row.note),
    source: String(row.source) as ExpenseSource,
    occurred_at: toIsoString(row.occurred_at),
    telegram_update_id:
      row.telegram_update_id == null ? null : Number(row.telegram_update_id),
    telegram_message_id:
      row.telegram_message_id == null ? null : Number(row.telegram_message_id),
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
}

function normalizeSessionRow(
  row: Record<string, unknown>
): TelegramSessionRecord {
  return {
    telegram_user_id: Number(row.telegram_user_id),
    chat_id: Number(row.chat_id),
    step: String(row.step) as TelegramSessionStep,
    selected_category_id:
      row.selected_category_id == null
        ? null
        : String(row.selected_category_id),
    selected_subcategory_id:
      row.selected_subcategory_id == null
        ? null
        : String(row.selected_subcategory_id),
    updated_at: toIsoString(row.updated_at),
  };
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

export interface SaveTelegramExpenseInput {
  telegramUserId: number;
  chatId: number;
  category_id: string;
  subcategory_id: string;
  amount: number;
  occurred_at: string;
  telegram_update_id: number;
  telegram_message_id?: number | null;
}

export interface UpdateExpenseInput {
  category_id: string;
  subcategory_id: string;
  amount: number;
  note?: string | null;
  occurred_at?: string;
}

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

export type ScheduledJobType = "morning" | "daily_summary" | "monthly_summary";

/**
 * Factory repositori database Neon PostgreSQL menggunakan query berparameter.
 * Dipisahkan agar dapat diuji secara terisolasi melalui unit test tanpa
 * memerlukan koneksi database produksi.
 */
export function createDbRepository(getClient: () => SqlClient) {
  async function fetchCategoryCatalog(
    includeInactive = false
  ): Promise<CategoryWithSubcategories[]> {
    const sql = getClient();
    try {
      const [catRows, subRows] = includeInactive
        ? await Promise.all([
            sql`
              SELECT id, name, emoji, color, sort_order, is_active
              FROM public.categories
              ORDER BY sort_order ASC, name ASC
            `,
            sql`
              SELECT id, category_id, name, sort_order, is_active
              FROM public.subcategories
              ORDER BY sort_order ASC, name ASC
            `,
          ])
        : await Promise.all([
            sql`
              SELECT id, name, emoji, color, sort_order, is_active
              FROM public.categories
              WHERE is_active = TRUE
              ORDER BY sort_order ASC, name ASC
            `,
            sql`
              SELECT id, category_id, name, sort_order, is_active
              FROM public.subcategories
              WHERE is_active = TRUE
              ORDER BY sort_order ASC, name ASC
            `,
          ]);

      return buildCategoryCatalog(
        catRows.map((row) => normalizeCategoryRow(row)),
        subRows.map((row) => normalizeSubcategoryRow(row))
      );
    } catch (error) {
      throw new Error(
        `Gagal memuat kategori dari database: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  async function fetchExpensesInRange(
    startIso: string,
    endExclusiveIso: string
  ): Promise<ExpenseRecord[]> {
    const sql = getClient();
    try {
      const rows = await sql`
        SELECT
          id,
          category_id,
          subcategory_id,
          amount,
          note,
          source,
          occurred_at,
          telegram_update_id,
          telegram_message_id,
          created_at,
          updated_at
        FROM public.expenses
        WHERE occurred_at >= ${startIso}::timestamptz
          AND occurred_at < ${endExclusiveIso}::timestamptz
        ORDER BY occurred_at DESC
      `;

      return rows.map((row) => normalizeExpenseRow(row));
    } catch (error) {
      throw new Error(
        `Gagal memuat data pengeluaran: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  async function createExpenseRecord(
    input: CreateExpenseInput
  ): Promise<{ expense: ExpenseRecord; duplicate: boolean }> {
    const sql = getClient();
    const note = input.note?.trim() ? input.note.trim() : null;
    const occurredAt = input.occurred_at ?? new Date().toISOString();
    const telegramUpdateId = input.telegram_update_id ?? null;
    const telegramMessageId = input.telegram_message_id ?? null;

    try {
      if (telegramUpdateId != null) {
        const inserted = await sql`
          INSERT INTO public.expenses (
            category_id,
            subcategory_id,
            amount,
            note,
            source,
            occurred_at,
            telegram_update_id,
            telegram_message_id
          )
          VALUES (
            ${input.category_id},
            ${input.subcategory_id},
            ${input.amount},
            ${note},
            ${input.source},
            ${occurredAt}::timestamptz,
            ${telegramUpdateId},
            ${telegramMessageId}
          )
          ON CONFLICT (telegram_update_id) DO NOTHING
          RETURNING
            id,
            category_id,
            subcategory_id,
            amount,
            note,
            source,
            occurred_at,
            telegram_update_id,
            telegram_message_id,
            created_at,
            updated_at
        `;

        if (inserted.length > 0) {
          return {
            expense: normalizeExpenseRow(inserted[0]),
            duplicate: false,
          };
        }

        const existing = await sql`
          SELECT
            id,
            category_id,
            subcategory_id,
            amount,
            note,
            source,
            occurred_at,
            telegram_update_id,
            telegram_message_id,
            created_at,
            updated_at
          FROM public.expenses
          WHERE telegram_update_id = ${telegramUpdateId}
          LIMIT 1
        `;

        if (existing.length > 0) {
          return {
            expense: normalizeExpenseRow(existing[0]),
            duplicate: true,
          };
        }

        throw new Error("Transaksi tidak berhasil disimpan.");
      }

      const inserted = await sql`
        INSERT INTO public.expenses (
          category_id,
          subcategory_id,
          amount,
          note,
          source,
          occurred_at
        )
        VALUES (
          ${input.category_id},
          ${input.subcategory_id},
          ${input.amount},
          ${note},
          ${input.source},
          ${occurredAt}::timestamptz
        )
        RETURNING
          id,
          category_id,
          subcategory_id,
          amount,
          note,
          source,
          occurred_at,
          telegram_update_id,
          telegram_message_id,
          created_at,
          updated_at
      `;

      return {
        expense: normalizeExpenseRow(inserted[0]),
        duplicate: false,
      };
    } catch (error) {
      throw new Error(
        `Gagal menyimpan pengeluaran: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  /**
   * Menyimpan transaksi dari Telegram, mereset sesi percakapan ke `idle`, dan
   * menandai `telegram_processed_updates` sebagai `completed` secara atomik
   * dalam satu transaksi PostgreSQL.
   */
  async function saveTelegramExpenseAndResetSession(
    input: SaveTelegramExpenseInput
  ): Promise<{ expense: ExpenseRecord; duplicate: boolean }> {
    const sql = getClient();
    const telegramMessageId = input.telegram_message_id ?? null;

    try {
      const [insertedRows] = await sql.transaction((txn) => [
        txn`
          INSERT INTO public.expenses (
            category_id,
            subcategory_id,
            amount,
            note,
            source,
            occurred_at,
            telegram_update_id,
            telegram_message_id
          )
          VALUES (
            ${input.category_id},
            ${input.subcategory_id},
            ${input.amount},
            NULL,
            'telegram',
            ${input.occurred_at}::timestamptz,
            ${input.telegram_update_id},
            ${telegramMessageId}
          )
          ON CONFLICT (telegram_update_id) DO NOTHING
          RETURNING
            id,
            category_id,
            subcategory_id,
            amount,
            note,
            source,
            occurred_at,
            telegram_update_id,
            telegram_message_id,
            created_at,
            updated_at
        `,
        txn`
          INSERT INTO public.telegram_sessions (
            telegram_user_id,
            chat_id,
            step,
            selected_category_id,
            selected_subcategory_id
          )
          VALUES (
            ${input.telegramUserId},
            ${input.chatId},
            'idle',
            NULL,
            NULL
          )
          ON CONFLICT (telegram_user_id) DO UPDATE SET
            chat_id = EXCLUDED.chat_id,
            step = 'idle',
            selected_category_id = NULL,
            selected_subcategory_id = NULL
        `,
        txn`
          UPDATE public.telegram_processed_updates
          SET status = 'completed', processed_at = NOW()
          WHERE update_id = ${input.telegram_update_id}
        `,
      ]);

      if (insertedRows.length > 0) {
        return {
          expense: normalizeExpenseRow(insertedRows[0]),
          duplicate: false,
        };
      }

      const existing = await sql`
        SELECT
          id,
          category_id,
          subcategory_id,
          amount,
          note,
          source,
          occurred_at,
          telegram_update_id,
          telegram_message_id,
          created_at,
          updated_at
        FROM public.expenses
        WHERE telegram_update_id = ${input.telegram_update_id}
        LIMIT 1
      `;

      if (existing.length > 0) {
        return {
          expense: normalizeExpenseRow(existing[0]),
          duplicate: true,
        };
      }

      throw new Error("Transaksi Telegram tidak berhasil disimpan.");
    } catch (error) {
      throw new Error(
        `Gagal menyimpan pengeluaran Telegram: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  async function updateExpenseRecord(
    id: string,
    input: UpdateExpenseInput
  ): Promise<ExpenseRecord | null> {
    const sql = getClient();
    const note = input.note?.trim() ? input.note.trim() : null;

    try {
      const rows = input.occurred_at
        ? await sql`
            UPDATE public.expenses
            SET
              category_id = ${input.category_id},
              subcategory_id = ${input.subcategory_id},
              amount = ${input.amount},
              note = ${note},
              occurred_at = ${input.occurred_at}::timestamptz
            WHERE id = ${id}::uuid
            RETURNING
              id,
              category_id,
              subcategory_id,
              amount,
              note,
              source,
              occurred_at,
              telegram_update_id,
              telegram_message_id,
              created_at,
              updated_at
          `
        : await sql`
            UPDATE public.expenses
            SET
              category_id = ${input.category_id},
              subcategory_id = ${input.subcategory_id},
              amount = ${input.amount},
              note = ${note}
            WHERE id = ${id}::uuid
            RETURNING
              id,
              category_id,
              subcategory_id,
              amount,
              note,
              source,
              occurred_at,
              telegram_update_id,
              telegram_message_id,
              created_at,
              updated_at
          `;

      if (rows.length === 0) return null;
      return normalizeExpenseRow(rows[0]);
    } catch (error) {
      throw new Error(
        `Gagal memperbarui pengeluaran: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  async function deleteExpenseRecord(id: string): Promise<boolean> {
    const sql = getClient();
    try {
      const rows = await sql`
        DELETE FROM public.expenses
        WHERE id = ${id}::uuid
        RETURNING id
      `;
      return rows.length > 0;
    } catch (error) {
      throw new Error(
        `Gagal menghapus pengeluaran: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  // --------------------------------------------------------------------------
  // TELEGRAM SESSION STATE (SERVERLESS-SAFE IN POSTGRES)
  // --------------------------------------------------------------------------

  async function getTelegramSession(
    telegramUserId: number
  ): Promise<TelegramSessionRecord | null> {
    const sql = getClient();
    try {
      const rows = await sql`
        SELECT
          telegram_user_id,
          chat_id,
          step,
          selected_category_id,
          selected_subcategory_id,
          updated_at
        FROM public.telegram_sessions
        WHERE telegram_user_id = ${telegramUserId}
        LIMIT 1
      `;
      if (rows.length === 0) return null;
      return normalizeSessionRow(rows[0]);
    } catch (error) {
      throw new Error(
        `Gagal membaca sesi Telegram: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  async function upsertTelegramSession(params: {
    telegramUserId: number;
    chatId: number;
    step: TelegramSessionStep;
    selectedCategoryId?: string | null;
    selectedSubcategoryId?: string | null;
  }): Promise<void> {
    const sql = getClient();
    try {
      await sql`
        INSERT INTO public.telegram_sessions (
          telegram_user_id,
          chat_id,
          step,
          selected_category_id,
          selected_subcategory_id
        )
        VALUES (
          ${params.telegramUserId},
          ${params.chatId},
          ${params.step},
          ${params.selectedCategoryId ?? null},
          ${params.selectedSubcategoryId ?? null}
        )
        ON CONFLICT (telegram_user_id) DO UPDATE SET
          chat_id = EXCLUDED.chat_id,
          step = EXCLUDED.step,
          selected_category_id = EXCLUDED.selected_category_id,
          selected_subcategory_id = EXCLUDED.selected_subcategory_id
      `;
    } catch (error) {
      throw new Error(
        `Gagal menyimpan sesi Telegram: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  // --------------------------------------------------------------------------
  // TELEGRAM UPDATE IDEMPOTENCY
  // --------------------------------------------------------------------------

  /**
   * Mengklaim `update_id` secara atomik agar pesan atau callback duplikat dari
   * Telegram tidak diproses dua kali.
   * Mengembalikan `true` jika berhasil diklaim (update baru), atau `false` jika sudah ada.
   */
  async function claimTelegramUpdate(updateId: number): Promise<boolean> {
    const sql = getClient();
    try {
      const rows = await sql`
        INSERT INTO public.telegram_processed_updates (update_id, status)
        VALUES (${updateId}, 'processing')
        ON CONFLICT (update_id) DO NOTHING
        RETURNING update_id
      `;
      return rows.length > 0;
    } catch (error) {
      throw new Error(
        `Gagal mencatat idempotensi update: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  async function completeTelegramUpdate(updateId: number): Promise<void> {
    const sql = getClient();
    await sql`
      UPDATE public.telegram_processed_updates
      SET status = 'completed', processed_at = NOW()
      WHERE update_id = ${updateId}
    `;
  }

  async function releaseTelegramUpdate(updateId: number): Promise<void> {
    const sql = getClient();
    await sql`
      DELETE FROM public.telegram_processed_updates
      WHERE update_id = ${updateId}
        AND status = 'processing'
    `;
  }

  // --------------------------------------------------------------------------
  // SCHEDULED JOB IDEMPOTENCY
  // --------------------------------------------------------------------------

  async function hasScheduledJobRun(jobKey: string): Promise<boolean> {
    const sql = getClient();
    try {
      const rows = await sql`
        SELECT job_key
        FROM public.scheduled_job_runs
        WHERE job_key = ${jobKey}
        LIMIT 1
      `;
      return rows.length > 0;
    } catch (error) {
      throw new Error(
        `Gagal memeriksa status cron job: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  async function recordScheduledJobRun(params: {
    jobKey: string;
    jobType: ScheduledJobType;
    targetDate: string; // YYYY-MM-DD
    metadata?: Record<string, unknown>;
  }): Promise<boolean> {
    const sql = getClient();
    const metadataJson = JSON.stringify(params.metadata ?? {});
    try {
      const rows = await sql`
        INSERT INTO public.scheduled_job_runs (
          job_key,
          job_type,
          target_date,
          metadata
        )
        VALUES (
          ${params.jobKey},
          ${params.jobType},
          ${params.targetDate}::date,
          ${metadataJson}::jsonb
        )
        ON CONFLICT (job_key) DO NOTHING
        RETURNING job_key
      `;
      return rows.length > 0;
    } catch (error) {
      throw new Error(
        `Gagal mencatat riwayat cron job: ${sanitizeDbErrorMessage(error)}`
      );
    }
  }

  async function deleteScheduledJobRun(jobKey: string): Promise<void> {
    const sql = getClient();
    await sql`
      DELETE FROM public.scheduled_job_runs
      WHERE job_key = ${jobKey}
    `;
  }

  return {
    fetchCategoryCatalog,
    fetchExpensesInRange,
    createExpenseRecord,
    saveTelegramExpenseAndResetSession,
    updateExpenseRecord,
    deleteExpenseRecord,
    getTelegramSession,
    upsertTelegramSession,
    claimTelegramUpdate,
    completeTelegramUpdate,
    releaseTelegramUpdate,
    hasScheduledJobRun,
    recordScheduledJobRun,
    deleteScheduledJobRun,
  };
}

const defaultRepo = createDbRepository(getSqlClient);

export const fetchCategoryCatalog = defaultRepo.fetchCategoryCatalog;
export const fetchExpensesInRange = defaultRepo.fetchExpensesInRange;
export const createExpenseRecord = defaultRepo.createExpenseRecord;
export const saveTelegramExpenseAndResetSession =
  defaultRepo.saveTelegramExpenseAndResetSession;
export const updateExpenseRecord = defaultRepo.updateExpenseRecord;
export const deleteExpenseRecord = defaultRepo.deleteExpenseRecord;
export const getTelegramSession = defaultRepo.getTelegramSession;
export const upsertTelegramSession = defaultRepo.upsertTelegramSession;
export const claimTelegramUpdate = defaultRepo.claimTelegramUpdate;
export const completeTelegramUpdate = defaultRepo.completeTelegramUpdate;
export const releaseTelegramUpdate = defaultRepo.releaseTelegramUpdate;
export const hasScheduledJobRun = defaultRepo.hasScheduledJobRun;
export const recordScheduledJobRun = defaultRepo.recordScheduledJobRun;
export const deleteScheduledJobRun = defaultRepo.deleteScheduledJobRun;
