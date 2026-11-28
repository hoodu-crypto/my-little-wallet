import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

export async function fetchCloudExpenses(userId) {
  const { data, error } = await supabase
    .from("wallet_expenses")
    .select("id, amount, date, note, category, currency, created_at")
    .eq("user_id", userId)
    .order("date", { ascending: false });
  if (error) throw error;
  return (data || []).map((row) => ({
    id: String(row.id), amount: Number(row.amount), date: row.date,
    note: row.note || "", category: row.category || "기타",
    currency: row.currency === "CNY" ? "CNY" : "KRW",
    createdAt: Number(row.created_at || 0)
  }));
}

export async function uploadCloudExpenses(expenses, userId) {
  if (!expenses.length) return;
  const rows = expenses.map((item) => ({
    id: String(item.id), user_id: userId, amount: Number(item.amount),
    date: item.date, note: item.note || "", category: item.category || "기타",
    currency: item.currency === "CNY" ? "CNY" : "KRW",
    created_at: Number(item.createdAt || Date.now())
  }));
  const { error } = await supabase.from("wallet_expenses").upsert(rows, { onConflict: "id" });
  if (error) throw error;
}

export async function deleteCloudExpense(expenseId, userId) {
  const { error } = await supabase
    .from("wallet_expenses")
    .delete()
    .eq("id", String(expenseId))
    .eq("user_id", userId);
  if (error) throw error;
}

