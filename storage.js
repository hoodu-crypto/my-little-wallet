const STORAGE_KEY = "myLittleWallet.expenses.v2";
const LEGACY_KEYS = ["myLittleWallet.expenses.v1", "littleWallet.expenses.v1"];

export function loadExpenses() {
  try {
    const current = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (Array.isArray(current)) return current.map(normalizeExpense);
    for (const key of LEGACY_KEYS) {
      const legacy = JSON.parse(localStorage.getItem(key) || "null");
      if (Array.isArray(legacy)) {
        const migrated = legacy.map(normalizeExpense);
        saveExpenses(migrated);
        return migrated;
      }
    }
  } catch {
    return [];
  }
  return [];
}

function normalizeExpense(item) {
  return {
    id: String(item.id || globalThis.crypto?.randomUUID?.() || Date.now() + Math.random()),
    amount: Number(item.amount || 0),
    date: String(item.date || new Date().toISOString().slice(0, 10)),
    note: String(item.note || ""),
    category: String(item.category || "其他"),
    currency: item.currency === "CNY" ? "CNY" : "KRW",
    createdAt: Number(item.createdAt || Date.now())
  };
}

export function saveExpenses(expenses) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
}
