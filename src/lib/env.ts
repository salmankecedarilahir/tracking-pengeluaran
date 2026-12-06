/**
 * Helper environment variable sisi server.
 * Tidak pernah diimpor di komponen klien (`"use client"`).
 */

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Environment variable "${name}" belum diatur. Periksa file .env.local atau pengaturan Environment Variables di Vercel.`
    );
  }
  return value;
}

/**
 * Mengambil connection string Neon PostgreSQL dari `DATABASE_URL`.
 * Nilai connection string tidak pernah dicetak ke log atau error message.
 */
export function getDatabaseUrl(): string {
  const url = requireEnv("DATABASE_URL");
  if (!url.startsWith("postgres://") && !url.startsWith("postgresql://")) {
    throw new Error(
      'Format environment variable "DATABASE_URL" tidak valid. Pastikan menggunakan connection string PostgreSQL dari Neon (diawali postgresql://).'
    );
  }
  return url;
}

export function getAuthEnv(): {
  dashboardPassword: string;
  sessionSecret: string;
} {
  return {
    dashboardPassword: requireEnv("DASHBOARD_PASSWORD"),
    sessionSecret: requireEnv("SESSION_SECRET"),
  };
}

export function getTelegramEnv(): {
  botToken: string;
  webhookSecret: string;
  allowedUserId: number;
} {
  const rawUserId = requireEnv("TELEGRAM_ALLOWED_USER_ID");
  const allowedUserId = Number(rawUserId);
  if (!Number.isSafeInteger(allowedUserId) || allowedUserId <= 0) {
    throw new Error(
      'Environment variable "TELEGRAM_ALLOWED_USER_ID" harus berupa angka Telegram User ID yang valid.'
    );
  }
  return {
    botToken: requireEnv("TELEGRAM_BOT_TOKEN"),
    webhookSecret: requireEnv("TELEGRAM_WEBHOOK_SECRET"),
    allowedUserId,
  };
}

export function getCronSecret(): string {
  return requireEnv("CRON_SECRET");
}
