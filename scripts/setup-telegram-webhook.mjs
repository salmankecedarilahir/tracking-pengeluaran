#!/usr/bin/env node
/**
 * Script helper untuk mendaftarkan Webhook Telegram beserta secret_token
 * dan mendaftarkan daftar perintah bot (/start, /input, /hari, dst.) di Telegram.
 *
 * Cara pakai:
 *   npm run telegram:setup
 *
 * Script akan membaca variabel dari environment atau file `.env.local`:
 *   - TELEGRAM_BOT_TOKEN
 *   - TELEGRAM_WEBHOOK_SECRET
 *   - APP_BASE_URL (contoh: https://nama-aplikasi.vercel.app)
 */

import fs from "node:fs";
import path from "node:path";

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(path.resolve(process.cwd(), ".env.local"));
loadEnvFile(path.resolve(process.cwd(), ".env"));

const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
const appBaseUrl = process.env.APP_BASE_URL?.trim()?.replace(/\/+$/, "");

if (!botToken || !webhookSecret || !appBaseUrl) {
  console.error(
    "Gagal: pastikan TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, dan APP_BASE_URL sudah diisi di .env.local atau environment variable."
  );
  process.exit(1);
}

if (!appBaseUrl.startsWith("https://")) {
  console.error(
    `Gagal: Telegram Webhook mewajibkan URL HTTPS (bukan localhost). Nilai APP_BASE_URL saat ini: "${appBaseUrl}"`
  );
  process.exit(1);
}

const webhookUrl = `${appBaseUrl}/api/telegram/webhook`;

async function callTelegram(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(
      `Telegram ${method} gagal: ${data.description || `HTTP ${res.status}`}`
    );
  }
  return data;
}

async function main() {
  console.log(`1. Mendaftarkan webhook ke: ${webhookUrl}`);
  await callTelegram("setWebhook", {
    url: webhookUrl,
    secret_token: webhookSecret,
    allowed_updates: ["message", "callback_query"],
  });
  console.log("   ✅ Webhook Telegram berhasil didaftarkan.");

  console.log("2. Mendaftarkan daftar perintah bot (setMyCommands)...");
  await callTelegram("setMyCommands", {
    commands: [
      { command: "start", description: "Menampilkan sambutan dan menu utama" },
      { command: "input", description: "Catat pengeluaran baru" },
      { command: "hari", description: "Rangkuman pengeluaran hari ini" },
      { command: "kemarin", description: "Total final sehari penuh kemarin" },
      { command: "bulan", description: "Rangkuman pengeluaran bulan ini" },
      { command: "batal", description: "Batalkan proses input saat ini" },
      { command: "bantuan", description: "Petunjuk penggunaan bot" },
    ],
  });
  console.log("   ✅ Daftar perintah bot berhasil diatur.");
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
