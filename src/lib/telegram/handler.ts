import { parseRupiahAmount } from "@/lib/currency";
import {
  getWibDateString,
  getWibDayBounds,
  getWibMonthBounds,
  getWibMonthKey,
  parseDateString,
  parseMonthKey,
  shiftMonthKey,
  shiftWibDateString,
} from "@/lib/datetime";
import { getTelegramEnv } from "@/lib/env";
import { generateMonthlyRecommendations } from "@/lib/recommendations";
import { buildDailySeries, buildExpenseSummary } from "@/lib/summary";
import {
  claimTelegramUpdate,
  completeTelegramUpdate,
  fetchCategoryCatalog,
  fetchExpensesInRange,
  getTelegramSession,
  releaseTelegramUpdate,
  sanitizeDbErrorMessage,
  saveTelegramExpenseAndResetSession,
  upsertTelegramSession,
} from "@/lib/db";
import {
  answerTelegramCallbackQuery,
  sanitizeTelegramErrorMessage,
  sendTelegramMessage,
} from "./client";
import {
  BTN_BATAL,
  BTN_BULAN_INI,
  BTN_HARI_INI,
  BTN_INPUT_PENGELUARAN,
  buildAfterSaveInlineKeyboard,
  buildCategoryKeyboard,
  buildPersistentReplyKeyboard,
  buildSubcategoryKeyboard,
  buildWelcomeInlineKeyboard,
  formatAskAmountMessage,
  formatDailySummaryMessage,
  formatExpenseSavedMessage,
  formatHelpMessage,
  formatMonthlySummaryMessage,
  formatWelcomeMessage,
} from "./formatters";
import type { TelegramUpdate } from "./types";

function normalizeCommand(rawText: string): {
  command: string;
  args: string;
} {
  const trimmed = rawText.trim();
  const [firstToken, ...rest] = trimmed.split(/\s+/);
  // Hilangkan akhiran @NamaBot jika ada, mis. /input@PengeluaranBot -> /input
  const cleanCommand = firstToken.split("@")[0].toLowerCase();
  return {
    command: cleanCommand,
    args: rest.join(" ").trim(),
  };
}

async function sendCategoryPrompt(
  userId: number,
  chatId: number
): Promise<void> {
  const catalog = await fetchCategoryCatalog(false);
  await upsertTelegramSession({
    telegramUserId: userId,
    chatId,
    step: "awaiting_category",
    selectedCategoryId: null,
    selectedSubcategoryId: null,
  });

  await sendTelegramMessage({
    chatId,
    text: "Pilih kategori pengeluaran:",
    replyMarkup: buildCategoryKeyboard(catalog),
  });
}

export async function sendDailySummaryToChat(
  chatId: number,
  targetDateStr?: string,
  modeOverride?: "scheduled_cutoff" | "live_today" | "final_past_day"
): Promise<{ totalAmount: number; transactionCount: number; dateStr: string }> {
  const now = new Date();
  const todayWib = getWibDateString(now);
  const dateStr = targetDateStr ?? todayWib;
  const bounds = getWibDayBounds(dateStr);

  const [catalog, expenses] = await Promise.all([
    fetchCategoryCatalog(true),
    fetchExpensesInRange(bounds.startIso, bounds.endExclusiveIso),
  ]);

  const summary = buildExpenseSummary(expenses, catalog);
  const mode =
    modeOverride ?? (dateStr < todayWib ? "final_past_day" : "live_today");

  const text = formatDailySummaryMessage({
    dateStr,
    summary,
    mode,
    generatedAt: now,
  });

  await sendTelegramMessage({ chatId, text });
  return {
    totalAmount: summary.totalAmount,
    transactionCount: summary.transactionCount,
    dateStr,
  };
}

export async function sendMonthlySummaryToChat(
  chatId: number,
  targetMonthKey?: string,
  isScheduledEndOfMonth = false
): Promise<{ totalAmount: number; transactionCount: number; monthKey: string }> {
  const now = new Date();
  const monthKey = targetMonthKey ?? getWibMonthKey(now);
  const prevMonthKey = shiftMonthKey(monthKey, -1);

  const monthBounds = getWibMonthBounds(monthKey);
  const prevBounds = getWibMonthBounds(prevMonthKey);

  const [catalog, expenses, prevExpenses] = await Promise.all([
    fetchCategoryCatalog(true),
    fetchExpensesInRange(monthBounds.startIso, monthBounds.endExclusiveIso),
    fetchExpensesInRange(prevBounds.startIso, prevBounds.endExclusiveIso),
  ]);

  const summary = buildExpenseSummary(expenses, catalog);
  const prevSummary = buildExpenseSummary(prevExpenses, catalog);
  const dailySeries = buildDailySeries(expenses, monthKey);
  const activeDaysCount = dailySeries.filter((d) => d.transactionCount > 0).length;

  const insights = generateMonthlyRecommendations({
    currentSummary: summary,
    previousMonthKey: prevMonthKey,
    previousSummary: prevSummary,
    activeDaysCount,
  });

  const text = formatMonthlySummaryMessage({
    monthKey,
    summary,
    insights,
    isScheduledEndOfMonth,
    generatedAt: now,
  });

  await sendTelegramMessage({ chatId, text });
  return {
    totalAmount: summary.totalAmount,
    transactionCount: summary.transactionCount,
    monthKey,
  };
}

async function handleAuthorizedUpdate(
  update: TelegramUpdate,
  userId: number,
  chatId: number
): Promise<void> {
  // --------------------------------------------------------------------------
  // A. CALLBACK QUERY (TOMBOL INLINE)
  // --------------------------------------------------------------------------
  if (update.callback_query) {
    const cb = update.callback_query;
    const data = cb.data ?? "";

    await answerTelegramCallbackQuery({ callbackQueryId: cb.id });

    if (data === "action:input" || data === "action:back_categories") {
      await sendCategoryPrompt(userId, chatId);
      return;
    }

    if (data === "action:today") {
      await sendDailySummaryToChat(chatId);
      return;
    }

    if (data === "action:month") {
      await sendMonthlySummaryToChat(chatId);
      return;
    }

    if (data === "action:help") {
      await sendTelegramMessage({ chatId, text: formatHelpMessage() });
      return;
    }

    if (data === "action:cancel") {
      await upsertTelegramSession({
        telegramUserId: userId,
        chatId,
        step: "idle",
        selectedCategoryId: null,
        selectedSubcategoryId: null,
      });
      await sendTelegramMessage({
        chatId,
        text: "Proses input pengeluaran dibatalkan. Ketik /input atau tekan tombol Input Pengeluaran kapan saja untuk mulai lagi.",
        replyMarkup: buildPersistentReplyKeyboard(),
      });
      return;
    }

    if (data.startsWith("cat:")) {
      const categoryId = data.slice(4);
      const catalog = await fetchCategoryCatalog(false);
      const category = catalog.find((c) => c.id === categoryId);

      if (!category) {
        await sendTelegramMessage({
          chatId,
          text: "Kategori tidak ditemukan atau sudah tidak aktif. Silakan mulai ulang dengan /input.",
        });
        return;
      }

      await upsertTelegramSession({
        telegramUserId: userId,
        chatId,
        step: "awaiting_subcategory",
        selectedCategoryId: category.id,
        selectedSubcategoryId: null,
      });

      await sendTelegramMessage({
        chatId,
        text: `Kategori dipilih: ${category.emoji} ${category.name}\n\nSekarang pilih subkategori:`,
        replyMarkup: buildSubcategoryKeyboard(category),
      });
      return;
    }

    if (data.startsWith("sub:")) {
      const subcategoryId = data.slice(4);
      const catalog = await fetchCategoryCatalog(false);
      let matchedCategory = null;
      let matchedSubcategory = null;

      for (const cat of catalog) {
        const foundSub = cat.subcategories.find((s) => s.id === subcategoryId);
        if (foundSub) {
          matchedCategory = cat;
          matchedSubcategory = foundSub;
          break;
        }
      }

      if (!matchedCategory || !matchedSubcategory) {
        await sendTelegramMessage({
          chatId,
          text: "Subkategori tidak ditemukan atau sudah tidak aktif. Silakan mulai ulang dengan /input.",
        });
        return;
      }

      await upsertTelegramSession({
        telegramUserId: userId,
        chatId,
        step: "awaiting_amount",
        selectedCategoryId: matchedCategory.id,
        selectedSubcategoryId: matchedSubcategory.id,
      });

      await sendTelegramMessage({
        chatId,
        text: formatAskAmountMessage(
          matchedCategory.name,
          matchedSubcategory.name
        ),
      });
      return;
    }

    await sendTelegramMessage({
      chatId,
      text: "Aksi tidak dikenali. Ketik /input untuk mencatat pengeluaran atau /bantuan untuk panduan.",
    });
    return;
  }

  // --------------------------------------------------------------------------
  // B. PESAN TEKS
  // --------------------------------------------------------------------------
  const message = update.message;
  const rawText = message?.text?.trim();
  if (!message || !rawText) {
    await sendTelegramMessage({
      chatId,
      text: "Saat ini bot hanya memproses pesan teks dan tombol. Tekan tombol Input Pengeluaran atau ketik /input untuk mulai mencatat.",
      replyMarkup: buildPersistentReplyKeyboard(),
    });
    return;
  }

  const { command, args } = normalizeCommand(rawText);

  // Perintah global yang selalu bekerja di tahap mana pun
  if (command === "/start") {
    await upsertTelegramSession({
      telegramUserId: userId,
      chatId,
      step: "idle",
      selectedCategoryId: null,
      selectedSubcategoryId: null,
    });
    await sendTelegramMessage({
      chatId,
      text: formatWelcomeMessage(),
      replyMarkup: buildWelcomeInlineKeyboard(),
    });
    await sendTelegramMessage({
      chatId,
      text: "Menu cepat sudah tersedia di tombol bawah keyboard Telegram kamu.",
      replyMarkup: buildPersistentReplyKeyboard(),
    });
    return;
  }

  if (command === "/batal" || rawText === BTN_BATAL) {
    await upsertTelegramSession({
      telegramUserId: userId,
      chatId,
      step: "idle",
      selectedCategoryId: null,
      selectedSubcategoryId: null,
    });
    await sendTelegramMessage({
      chatId,
      text: "Proses input pengeluaran telah dibatalkan.",
      replyMarkup: buildPersistentReplyKeyboard(),
    });
    return;
  }

  if (command === "/bantuan" || command === "/help") {
    await sendTelegramMessage({
      chatId,
      text: formatHelpMessage(),
      replyMarkup: buildPersistentReplyKeyboard(),
    });
    return;
  }

  if (
    command === "/input" ||
    command === "input" ||
    rawText === BTN_INPUT_PENGELUARAN
  ) {
    await sendCategoryPrompt(userId, chatId);
    return;
  }

  if (command === "/hari" || rawText === BTN_HARI_INI) {
    if (command === "/hari" && args) {
      if (!parseDateString(args)) {
        await sendTelegramMessage({
          chatId,
          text: "Format tanggal tidak valid. Gunakan format YYYY-MM-DD, contoh: /hari 2026-12-07",
        });
        return;
      }
      await sendDailySummaryToChat(chatId, args);
      return;
    }
    await sendDailySummaryToChat(chatId);
    return;
  }

  if (command === "/kemarin") {
    const yesterday = shiftWibDateString(getWibDateString(), -1);
    await sendDailySummaryToChat(chatId, yesterday, "final_past_day");
    return;
  }

  if (command === "/bulan" || rawText === BTN_BULAN_INI) {
    if (command === "/bulan" && args) {
      if (!parseMonthKey(args)) {
        await sendTelegramMessage({
          chatId,
          text: "Format bulan tidak valid. Gunakan format YYYY-MM, contoh: /bulan 2026-12",
        });
        return;
      }
      await sendMonthlySummaryToChat(chatId, args, false);
      return;
    }
    await sendMonthlySummaryToChat(chatId);
    return;
  }

  // Periksa status percakapan di database
  const session = await getTelegramSession(userId);

  if (
    session?.step === "awaiting_amount" &&
    session.selected_category_id &&
    session.selected_subcategory_id
  ) {
    const parsed = parseRupiahAmount(rawText);
    if (!parsed.ok) {
      await sendTelegramMessage({
        chatId,
        text: `⚠️ ${parsed.error}\n\nSilakan masukkan ulang nominal yang benar (contoh: 25000 atau 25.000), atau ketik /batal untuk membatalkan.`,
      });
      return;
    }

    const catalog = await fetchCategoryCatalog(false);
    const category = catalog.find((c) => c.id === session.selected_category_id);
    const subcategory = category?.subcategories.find(
      (s) => s.id === session.selected_subcategory_id
    );

    if (!category || !subcategory) {
      await upsertTelegramSession({
        telegramUserId: userId,
        chatId,
        step: "idle",
        selectedCategoryId: null,
        selectedSubcategoryId: null,
      });
      await sendTelegramMessage({
        chatId,
        text: "Sesi kategori tidak lagi valid. Silakan mulai ulang pencatatan dengan /input.",
      });
      return;
    }

    const now = new Date();
    const { expense, duplicate } = await saveTelegramExpenseAndResetSession({
      telegramUserId: userId,
      chatId,
      category_id: category.id,
      subcategory_id: subcategory.id,
      amount: parsed.amount,
      occurred_at: now.toISOString(),
      telegram_update_id: update.update_id,
      telegram_message_id: message.message_id,
    });

    if (!duplicate) {
      try {
        await sendTelegramMessage({
          chatId,
          text: formatExpenseSavedMessage({
            categoryName: category.name,
            subcategoryName: subcategory.name,
            amount: expense.amount,
            occurredAt: expense.occurred_at,
          }),
          replyMarkup: buildAfterSaveInlineKeyboard(),
        });
      } catch (notifyErr) {
        // Transaksi SUDAH tersimpan secara atomik di database; jangan lempar error
        // agar pengguna tidak menerima pesan menyesatkan "Transaksi belum tersimpan".
        console.error(
          "[telegram/handler] Transaksi tersimpan namun gagal mengirim pesan konfirmasi:",
          sanitizeTelegramErrorMessage(notifyErr)
        );
      }
    }
    return;
  }

  if (session?.step === "awaiting_category") {
    await sendTelegramMessage({
      chatId,
      text: "Silakan pilih salah satu tombol kategori di atas, atau ketik /batal untuk membatalkan.",
    });
    return;
  }

  if (session?.step === "awaiting_subcategory") {
    await sendTelegramMessage({
      chatId,
      text: "Silakan pilih salah satu tombol subkategori di atas, atau ketik /batal untuk membatalkan.",
    });
    return;
  }

  await sendTelegramMessage({
    chatId,
    text: "Perintah tidak dikenali. Tekan tombol \"➕ Input Pengeluaran\", ketik /input untuk mencatat pengeluaran, atau /bantuan untuk melihat daftar perintah.",
    replyMarkup: buildPersistentReplyKeyboard(),
  });
}

/**
 * Titik masuk utama pemrosesan update webhook Telegram.
 * Menjamin pembatasan akses berdasarkan Telegram User ID, idempotensi update_id,
 * serta penanganan error yang aman tanpa pernah memberi konfirmasi palsu.
 */
export async function handleTelegramUpdate(
  update: TelegramUpdate
): Promise<{ status: string }> {
  const { allowedUserId } = getTelegramEnv();

  const fromUser = update.callback_query?.from ?? update.message?.from;
  const chatId =
    update.callback_query?.message?.chat.id ?? update.message?.chat.id;

  if (!fromUser || !chatId) {
    return { status: "ignored_no_user" };
  }

  // Pembatasan akses pribadi: HANYA Telegram User ID pemilik yang diizinkan
  if (fromUser.id !== allowedUserId) {
    if (update.callback_query) {
      await answerTelegramCallbackQuery({
        callbackQueryId: update.callback_query.id,
        text: "Akses ditolak. Bot ini bersifat pribadi.",
        showAlert: true,
      });
    } else {
      try {
        await sendTelegramMessage({
          chatId,
          text: "Maaf, bot ini bersifat pribadi dan hanya dapat digunakan oleh pemiliknya.",
        });
      } catch (err) {
        console.warn("[telegram/handler] Failed sending refusal message:", err);
      }
    }
    return { status: "unauthorized_user" };
  }

  // Idempotensi: cegah pemrosesan ganda untuk update_id yang sama
  let claimed = false;
  try {
    claimed = await claimTelegramUpdate(update.update_id);
  } catch (dbErr) {
    console.error(
      "[telegram/handler] Database error while claiming update:",
      sanitizeDbErrorMessage(dbErr)
    );
    if (update.callback_query) {
      await answerTelegramCallbackQuery({
        callbackQueryId: update.callback_query.id,
        text: "Database sedang bermasalah. Coba lagi sebentar.",
        showAlert: true,
      });
    }
    try {
      await sendTelegramMessage({
        chatId,
        text: "⚠️ Maaf, database sedang mengalami gangguan. Permintaan belum dapat diproses dan data belum disimpan. Silakan coba lagi beberapa saat.",
      });
    } catch (notifyErr) {
      console.error(
        "[telegram/handler] Failed sending DB error notice:",
        sanitizeTelegramErrorMessage(notifyErr)
      );
    }
    return { status: "db_error_notified" };
  }

  if (!claimed) {
    if (update.callback_query) {
      await answerTelegramCallbackQuery({
        callbackQueryId: update.callback_query.id,
      });
    }
    return { status: "duplicate_ignored" };
  }

  try {
    await handleAuthorizedUpdate(update, fromUser.id, chatId);
    await completeTelegramUpdate(update.update_id);
    return { status: "ok" };
  } catch (error) {
    console.error(
      "[telegram/handler] Error handling update:",
      sanitizeTelegramErrorMessage(sanitizeDbErrorMessage(error))
    );
    // Lepas klaim agar jika terjadi error sementara, pengguna bisa mencoba lagi tanpa terkunci
    await releaseTelegramUpdate(update.update_id).catch(() => undefined);

    try {
      await sendTelegramMessage({
        chatId,
        text: "⚠️ Maaf, terjadi gangguan teknis saat memproses permintaan kamu. Transaksi belum tersimpan. Silakan coba lagi beberapa saat atau ketik /batal untuk mengulang.",
      });
    } catch (notifyErr) {
      console.error(
        "[telegram/handler] Failed sending error message:",
        sanitizeTelegramErrorMessage(notifyErr)
      );
    }

    return { status: "error_notified" };
  }
}
