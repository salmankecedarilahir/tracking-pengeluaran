import { getTelegramEnv } from "@/lib/env";
import type { TelegramReplyMarkup } from "./types";

const TELEGRAM_API_BASE = "https://api.telegram.org";

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

async function callTelegramApi<T = unknown>(
  method: string,
  payload: Record<string, unknown>
): Promise<T> {
  const { botToken } = getTelegramEnv();
  const url = `${TELEGRAM_API_BASE}/bot${botToken}/${method}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => null)) as
      | TelegramApiResponse<T>
      | null;

    if (!response.ok || !data?.ok) {
      const desc = data?.description ?? `HTTP ${response.status}`;
      throw new Error(`Telegram API ${method} gagal: ${desc}`);
    }

    return data.result as T;
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendTelegramMessage(params: {
  chatId: number;
  text: string;
  replyMarkup?: TelegramReplyMarkup;
}): Promise<void> {
  await callTelegramApi("sendMessage", {
    chat_id: params.chatId,
    text: params.text,
    ...(params.replyMarkup ? { reply_markup: params.replyMarkup } : {}),
  });
}

export async function answerTelegramCallbackQuery(params: {
  callbackQueryId: string;
  text?: string;
  showAlert?: boolean;
}): Promise<void> {
  try {
    await callTelegramApi("answerCallbackQuery", {
      callback_query_id: params.callbackQueryId,
      ...(params.text ? { text: params.text } : {}),
      ...(params.showAlert ? { show_alert: true } : {}),
    });
  } catch (error) {
    // Kegagalan answerCallbackQuery (misalnya callback lama) tidak boleh membatalkan alur utama
    console.warn("[telegram/client] answerCallbackQuery warning:", error);
  }
}
