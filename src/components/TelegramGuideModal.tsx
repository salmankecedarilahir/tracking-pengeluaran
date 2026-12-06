"use client";

import { useEffect } from "react";
import { Bot, Clock, X } from "lucide-react";

interface TelegramGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const COMMANDS = [
  { cmd: "/start", desc: "Menampilkan sambutan dan tombol menu cepat" },
  {
    cmd: "/input atau input",
    desc: "Mulai mencatat pengeluaran (pilih kategori → subkategori → nominal)",
  },
  {
    cmd: "/hari",
    desc: "Melihat rangkuman hari ini (atau /hari YYYY-MM-DD untuk tanggal tertentu)",
  },
  {
    cmd: "/kemarin",
    desc: "Melihat total final sehari penuh (00.00–23.59 WIB) kemarin",
  },
  {
    cmd: "/bulan",
    desc: "Melihat rangkuman bulan ini (atau /bulan YYYY-MM untuk bulan tertentu)",
  },
  { cmd: "/batal", desc: "Membatalkan proses input yang sedang berlangsung" },
  { cmd: "/bantuan", desc: "Menampilkan panduan singkat bot" },
];

export function TelegramGuideModal({ open, onClose }: TelegramGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="telegram-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="telegram-guide-title"
                className="text-base font-bold text-slate-900"
              >
                Panduan Telegram Bot
              </h2>
              <p className="text-xs text-slate-500">
                Terhubung langsung ke database dashboard ini
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-600">
            Setiap transaksi yang Anda catat di Telegram langsung muncul di
            dashboard ini. Sebaliknya, setiap penambahan, perubahan, atau
            penghapusan di website langsung ikut terhitung pada rangkuman
            Telegram berikutnya.
          </div>

          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">
              Daftar Perintah Bot
            </h3>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
              {COMMANDS.map((item) => (
                <li
                  key={item.cmd}
                  className="flex flex-col gap-0.5 px-3.5 py-2.5 sm:flex-row sm:items-baseline sm:gap-3"
                >
                  <code className="shrink-0 font-mono text-xs font-semibold text-slate-900">
                    {item.cmd}
                  </code>
                  <span className="text-xs text-slate-600">{item.desc}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-amber-900">
              <Clock className="h-3.5 w-3.5" />
              <span>Pesan Terjadwal Otomatis (WIB)</span>
            </div>
            <ul className="space-y-1 text-xs text-amber-900/90">
              <li>
                • <strong>08.00 WIB</strong> — Pengingat pagi dengan tombol
                input cepat.
              </li>
              <li>
                • <strong>23.59 WIB</strong> — Rangkuman harian (+ rangkuman
                bulanan otomatis pada tanggal terakhir setiap bulan).
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
}
