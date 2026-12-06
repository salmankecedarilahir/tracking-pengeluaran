export type ExpenseSource = "telegram" | "web";

export interface CategoryRecord {
  id: string;
  name: string;
  emoji: string;
  color: string;
  sort_order: number;
  is_active: boolean;
}

export interface SubcategoryRecord {
  id: string;
  category_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export interface CategoryWithSubcategories extends CategoryRecord {
  subcategories: SubcategoryRecord[];
}

export interface ExpenseRecord {
  id: string;
  category_id: string;
  subcategory_id: string;
  amount: number;
  note: string | null;
  source: ExpenseSource;
  occurred_at: string;
  telegram_update_id?: number | null;
  telegram_message_id?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenseWithLabels extends ExpenseRecord {
  category_name: string;
  category_emoji: string;
  category_color: string;
  subcategory_name: string;
}

export interface SubcategoryBreakdown {
  subcategoryId: string;
  subcategoryName: string;
  categoryId: string;
  categoryName: string;
  totalAmount: number;
  transactionCount: number;
  percentageOfCategory: number;
  percentageOfTotal: number;
}

export interface CategoryBreakdown {
  categoryId: string;
  categoryName: string;
  emoji: string;
  color: string;
  totalAmount: number;
  transactionCount: number;
  percentage: number;
  subcategories: SubcategoryBreakdown[];
}

export interface DailyPoint {
  date: string; // YYYY-MM-DD in Asia/Jakarta
  day: number; // 1..31
  totalAmount: number;
  transactionCount: number;
}

export interface ExpenseSummary {
  totalAmount: number;
  transactionCount: number;
  categories: CategoryBreakdown[];
  topCategory: CategoryBreakdown | null;
  topSubcategory: SubcategoryBreakdown | null;
}

export interface MonthlyComparison {
  previousMonthKey: string; // YYYY-MM
  previousMonthLabel: string;
  previousTotalAmount: number;
  previousTransactionCount: number;
  differenceAmount: number;
  percentageChange: number;
  direction: "up" | "down" | "same";
}

export interface MonthlyRecommendationResult {
  recommendations: string[];
  comparison: MonthlyComparison | null;
  hasSufficientData: boolean;
}

export interface DashboardPayload {
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g., "Desember 2026"
  todayDateWib: string; // YYYY-MM-DD
  todayLabel: string; // e.g., "Minggu, 6 Desember 2026"
  daysInMonth: number;
  elapsedDaysInMonth: number;
  dailyAverage: number;
  categoriesCatalog: CategoryWithSubcategories[];
  todaySummary: ExpenseSummary;
  monthlySummary: ExpenseSummary;
  dailySeries: DailyPoint[];
  insights: MonthlyRecommendationResult;
  expenses: ExpenseWithLabels[];
}
