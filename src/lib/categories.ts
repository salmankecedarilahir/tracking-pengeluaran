import type {
  CategoryRecord,
  CategoryWithSubcategories,
  SubcategoryRecord,
} from "@/types/expense";

/**
 * Definisi kategori & subkategori bawaan.
 * Sumber data utama saat runtime tetap tabel `categories` dan `subcategories`
 * di database Neon PostgreSQL agar penambahan/perubahan kategori langsung berlaku
 * di website maupun bot Telegram.
 *
 * Catatan penting:
 * - "Nongkrong" (Sekunder) dan "Nongkrong sama teman" (Tersier) sengaja
 *   dipisahkan sebagai dua subkategori berbeda.
 */
export const DEFAULT_CATEGORIES: readonly CategoryRecord[] = [
  {
    id: "primer",
    name: "Primer",
    emoji: "🟢",
    color: "#059669",
    sort_order: 1,
    is_active: true,
  },
  {
    id: "sekunder",
    name: "Sekunder",
    emoji: "🟡",
    color: "#d97706",
    sort_order: 2,
    is_active: true,
  },
  {
    id: "tersier",
    name: "Tersier",
    emoji: "🔵",
    color: "#2563eb",
    sort_order: 3,
    is_active: true,
  },
] as const;

export const DEFAULT_SUBCATEGORIES: readonly SubcategoryRecord[] = [
  // A. PRIMER
  {
    id: "primer_makanan",
    category_id: "primer",
    name: "Makanan",
    sort_order: 1,
    is_active: true,
  },
  {
    id: "primer_minuman",
    category_id: "primer",
    name: "Minuman",
    sort_order: 2,
    is_active: true,
  },
  {
    id: "primer_kebutuhan_rumah",
    category_id: "primer",
    name: "Kebutuhan rumah",
    sort_order: 3,
    is_active: true,
  },

  // B. SEKUNDER
  {
    id: "sekunder_nongkrong",
    category_id: "sekunder",
    name: "Nongkrong",
    sort_order: 1,
    is_active: true,
  },
  {
    id: "sekunder_jalan_sama_pacar",
    category_id: "sekunder",
    name: "Jalan sama pacar",
    sort_order: 2,
    is_active: true,
  },
  {
    id: "sekunder_keluar_sama_keluarga",
    category_id: "sekunder",
    name: "Keluar sama keluarga",
    sort_order: 3,
    is_active: true,
  },

  // C. TERSIER
  {
    id: "tersier_rokok",
    category_id: "tersier",
    name: "Rokok",
    sort_order: 1,
    is_active: true,
  },
  {
    id: "tersier_nongkrong_sama_teman",
    category_id: "tersier",
    name: "Nongkrong sama teman",
    sort_order: 2,
    is_active: true,
  },
  {
    id: "tersier_belanja_kebutuhan_sendiri",
    category_id: "tersier",
    name: "Belanja kebutuhan sendiri (non-primer)",
    sort_order: 3,
    is_active: true,
  },
] as const;

export function buildCategoryCatalog(
  categories: readonly CategoryRecord[],
  subcategories: readonly SubcategoryRecord[]
): CategoryWithSubcategories[] {
  const sortedCategories = [...categories].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "id")
  );

  return sortedCategories.map((category) => {
    const subs = subcategories
      .filter((sub) => sub.category_id === category.id)
      .sort(
        (a, b) =>
          a.sort_order - b.sort_order || a.name.localeCompare(b.name, "id")
      );
    return {
      ...category,
      subcategories: subs,
    };
  });
}

export const DEFAULT_CATEGORY_CATALOG: CategoryWithSubcategories[] =
  buildCategoryCatalog(DEFAULT_CATEGORIES, DEFAULT_SUBCATEGORIES);
