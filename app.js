import { CATEGORIES } from "./categories.js";
import { loadExpenses, saveExpenses } from "./storage.js";

let supabase = null;
let cloudApi = {};
const cloudReady = import("./cloud.js").then((module) => {
  supabase = module.supabase;
  cloudApi = module;
  return true;
}).catch((error) => {
  console.warn("Cloud sync is unavailable; local recording remains available.", error);
  return false;
});

const expenses = loadExpenses();
let selectedCategory = CATEGORIES[0];
let selectedCurrency = "KRW";
let currentUser = null;
const $ = (id) => document.getElementById(id);
const form = $("expenseForm");
const dateInput = $("date");
const today = toLocalDate(new Date());
let selectedDate = today;
const todayDate = dateFromKey(today);
let visibleMonth = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);

dateInput.value = today;
$("todayHint").textContent = `${todayDate.getFullYear()}年${todayDate.getMonth() + 1}月${todayDate.getDate()}日`;
updateDateLabel();
renderCalendar();
render();
bindDialogs();
restoreSession();

function toLocalDate(date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
}

function dateFromKey(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function updateDateLabel() {
  const date = dateFromKey(selectedDate);
  $("selectedDateLabel").textContent = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function renderCalendar() {
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  $("calendarMonthLabel").textContent = `${year}年${month + 1}月`;
  const firstWeekday = new Date(year, month, 1).getDay();
  const gridStart = new Date(year, month, 1 - firstWeekday);
  const days = $("calendarDays");
  days.replaceChildren();
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index);
    const dateKey = toLocalDate(date);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "calendar-day";
    button.textContent = String(date.getDate());
    button.setAttribute("aria-label", `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`);
    if (date.getMonth() !== month) button.classList.add("outside-month");
    if (dateKey === selectedDate) button.classList.add("selected-day");
    if (dateKey === today) button.classList.add("today-day");
    button.addEventListener("click", () => {
      selectedDate = dateKey;
      dateInput.value = dateKey;
      visibleMonth = new Date(date.getFullYear(), date.getMonth(), 1);
      updateDateLabel();
      renderCalendar();
      closeCalendar();
    });
    days.append(button);
  }
}

function closeCalendar() {
  $("calendarPopover").hidden = true;
  $("datePickerTrigger").setAttribute("aria-expanded", "false");
}

$("datePickerTrigger").addEventListener("click", () => {
  const popover = $("calendarPopover");
  const shouldOpen = popover.hidden;
  popover.hidden = !shouldOpen;
  $("datePickerTrigger").setAttribute("aria-expanded", String(shouldOpen));
  if (shouldOpen) renderCalendar();
});
$("previousMonth").addEventListener("click", () => {
  visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1);
  renderCalendar();
});
$("nextMonth").addEventListener("click", () => {
  visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1);
  renderCalendar();
});
$("calendarToday").addEventListener("click", () => {
  selectedDate = today;
  dateInput.value = today;
  visibleMonth = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
  updateDateLabel();
  renderCalendar();
  closeCalendar();
});
$("calendarDone").addEventListener("click", closeCalendar);
document.addEventListener("click", (event) => {
  if (!$("datePicker").contains(event.target)) closeCalendar();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeCalendar();
});

function setCurrency(currency) {
  selectedCurrency = currency;
  const isKrw = currency === "KRW";
  $("krwChoice").classList.toggle("selected", isKrw);
  $("cnyChoice").classList.toggle("selected", !isKrw);
  $("krwChoice").setAttribute("aria-pressed", String(isKrw));
  $("cnyChoice").setAttribute("aria-pressed", String(!isKrw));
  $("amount").step = isKrw ? "1" : "0.01";
  $("amount").placeholder = isKrw ? "输入韩元金额" : "输入人民币金额";
}
$("krwChoice").addEventListener("click", () => setCurrency("KRW"));
$("cnyChoice").addEventListener("click", () => setCurrency("CNY"));

function formatMoney(amount, currency = "KRW") {
  const value = Number(amount || 0);
  if (currency === "CNY") return "¥" + value.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  return "₩" + value.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
}

function getMonthExpenses() {
  const month = today.slice(0, 7);
  return expenses.filter((item) => item.date.slice(0, 7) === month);
}

function total(items) {
  return items.reduce((sum, item) => sum + Number(item.amount), 0);
}

function totalInCurrency(items, currency) {
  return total(items.filter((item) => (item.currency || "KRW") === currency));
}

function renderCategoryPicker() {
  const container = $("categoryPicker");
  container.replaceChildren();
  CATEGORIES.forEach((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `category-choice${category === selectedCategory ? " selected" : ""}`;
    button.textContent = category;
    button.setAttribute("aria-pressed", String(category === selectedCategory));
    button.addEventListener("click", () => {
      selectedCategory = category;
      renderCategoryPicker();
    });
    container.append(button);
  });
}

function renderTotals() {
  const monthExpenses = getMonthExpenses();
  const todayExpenses = expenses.filter((item) => item.date === today && (item.currency || "KRW") === "KRW");
  const todayKrw = totalInCurrency(todayExpenses, "KRW");
  const monthKrw = totalInCurrency(monthExpenses, "KRW");
  const now = new Date();
  $("currentMonthLabel").textContent = `${now.getFullYear()}年${now.getMonth() + 1}月`;
  $("todayKrwTotal").textContent = formatMoney(todayKrw, "KRW");
  $("monthKrwTotal").textContent = formatMoney(monthKrw, "KRW");
  $("todayCount").textContent = `${todayExpenses.length} 笔韩元记录`;
}

function renderMonthDialog() {
  const monthExpenses = getMonthExpenses().slice().sort((a, b) => b.date.localeCompare(a.date) || Number(b.createdAt) - Number(a.createdAt));
  const monthCny = totalInCurrency(monthExpenses, "CNY");
  const monthKrw = totalInCurrency(monthExpenses, "KRW");
  $("monthDialogTitle").textContent = `${new Date().getFullYear()}年${new Date().getMonth() + 1}月支出`;
  $("monthBreakdown").replaceChildren();
  [
    ["韩元支出", formatMoney(monthKrw, "KRW"), "KRW"],
    ["人民币支出", formatMoney(monthCny, "CNY"), "CNY"]
  ].forEach(([labelText, amountText, currency]) => {
    const card = document.createElement("div");
    card.className = `breakdown-card ${currency.toLowerCase()}`;
    const label = document.createElement("span"); label.textContent = labelText;
    const value = document.createElement("strong"); value.textContent = amountText;
    card.append(label, value); $("monthBreakdown").append(card);
  });
  renderHistoryList($("monthHistoryList"), monthExpenses, "这个月还没有记录。");
}

function renderTodayDialog() {
  const todayExpenses = expenses
    .filter((item) => item.date === today)
    .slice()
    .sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
  const todayCny = totalInCurrency(todayExpenses, "CNY");
  const todayKrw = totalInCurrency(todayExpenses, "KRW");
  const dateLabel = `${todayDate.getFullYear()}年${todayDate.getMonth() + 1}月${todayDate.getDate()}日`;
  $("todayDialogTitle").textContent = `${dateLabel}支出`;
  $("todayBreakdown").replaceChildren();
  [
    ["韩元支出", formatMoney(todayKrw, "KRW"), "KRW"],
    ["人民币支出", formatMoney(todayCny, "CNY"), "CNY"]
  ].forEach(([labelText, amountText, currency]) => {
    const card = document.createElement("div");
    card.className = `breakdown-card ${currency.toLowerCase()}`;
    const label = document.createElement("span"); label.textContent = labelText;
    const value = document.createElement("strong"); value.textContent = amountText;
    card.append(label, value); $("todayBreakdown").append(card);
  });
  renderHistoryList($("todayHistoryList"), todayExpenses, "今天还没有记录。");
}

function renderHistoryList(list, items, emptyMessage) {
  list.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = emptyMessage;
    list.append(empty);
    return;
  }
  items.forEach((item) => {
    const row = document.createElement("article"); row.className = "history-row";
    const details = document.createElement("div"); details.className = "history-details";
    const meta = document.createElement("div"); meta.className = "history-meta";
    const category = document.createElement("span"); category.className = "history-category"; category.textContent = item.category;
    const date = document.createElement("span"); date.className = "history-date"; date.textContent = item.date;
    const currency = document.createElement("span"); currency.className = "record-currency"; currency.textContent = (item.currency || "KRW") === "CNY" ? "人民币" : "韩元";
    meta.append(category, currency, date);
    const note = document.createElement("span"); note.className = "history-note"; note.textContent = item.note || item.category;
    details.append(meta, note);
    const actions = document.createElement("div"); actions.className = "history-actions";
    const amount = document.createElement("strong"); amount.className = "history-amount"; amount.textContent = `− ${formatMoney(item.amount, item.currency || "KRW")}`;
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "delete-button"; remove.textContent = "删除";
    remove.addEventListener("click", () => deleteExpense(item.id));
    actions.append(amount, remove); row.append(details, actions); list.append(row);
  });
}

function render() {
  renderTotals();
  renderCategoryPicker();
  renderTodayDialog();
  renderMonthDialog();
}

async function persist() {
  saveExpenses(expenses);
  render();
  if (currentUser) {
    try {
      await cloudApi.uploadCloudExpenses(expenses, currentUser.id);
      setSyncStatus("已同步到云端");
    } catch (error) {
      setSyncStatus("云端同步失败，请重新登录后重试");
      console.error(error);
    }
  } else {
    setSyncStatus("本机保存 · 登录后可跨设备查看");
  }
}

async function deleteExpense(id) {
  const item = expenses.find((entry) => entry.id === id);
  const index = expenses.findIndex((entry) => entry.id === id);
  if (index < 0) return;
  expenses.splice(index, 1);
  await persist();
  if (currentUser && item) {
    try { await cloudApi.removeCloudExpenses([id], currentUser.id); }
    catch (error) { setSyncStatus("删除暂未同步，请保持登录后重试"); console.error(error); }
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const amount = Number($("amount").value);
  if (!Number.isFinite(amount) || amount <= 0) { $("amount").focus(); return; }
  expenses.push({
    id: globalThis.crypto?.randomUUID?.() || String(Date.now() + Math.random()),
    amount,
    date: dateInput.value || today,
    note: $("note").value.trim(),
    category: selectedCategory,
    currency: selectedCurrency,
    createdAt: Date.now()
  });
  await persist();
  form.reset();
  selectedDate = today;
  dateInput.value = today;
  visibleMonth = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
  setCurrency("KRW");
  updateDateLabel();
  renderCalendar();
  $("formMessage").textContent = currentUser ? "已保存并同步。" : "已保存在本机。登录后可跨设备同步。";
  $("amount").focus();
});

$("openMonthDetails").addEventListener("click", () => {
  renderMonthDialog();
  $("monthDialog").showModal();
});
$("openTodayDetails").addEventListener("click", () => {
  renderTodayDialog();
  $("todayDialog").showModal();
});
$("clearRecords").addEventListener("click", async () => {
  const monthExpenses = getMonthExpenses();
  if (!monthExpenses.length || !window.confirm("要清空本月的所有记录吗？")) return;
  const ids = monthExpenses.map((item) => item.id);
  for (let i = expenses.length - 1; i >= 0; i -= 1) {
    if (ids.includes(expenses[i].id)) expenses.splice(i, 1);
  }
  await persist();
  if (currentUser) {
    try { await cloudApi.clearCloudMonth(today.slice(0, 7), currentUser.id); }
    catch (error) { setSyncStatus("清空操作暂未同步，请重新登录后重试"); console.error(error); }
  }
});

function bindDialogs() {
  $("accountButton").addEventListener("click", () => $("accountDialog").showModal());
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => $(button.dataset.close).close()));
  document.querySelectorAll("dialog.app-dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  }));
}

function setSyncStatus(text) {
  $("syncStatus").textContent = text;
}

async function restoreSession() {
  try {
    if (!(await cloudReady)) {
      $("accountButton").disabled = true;
      $("accountButton").textContent = "云端暂不可用";
      setSyncStatus("本机保存 · 云端连接不可用");
      return;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) await syncForUser(session.user, false);
    supabase.auth.onAuthStateChange((_event, sessionState) => {
      if (sessionState?.user) syncForUser(sessionState.user, false);
      else {
        currentUser = null;
        $("accountButton").textContent = "登录并开启同步";
        $("signOutButton").hidden = true;
        setSyncStatus("本机保存 · 登录后可跨设备查看");
      }
    });
  } catch (error) {
    setSyncStatus("本机保存 · 云端暂不可用");
    console.error(error);
  }
}

async function syncForUser(user, closeDialog = true) {
  currentUser = user;
  setSyncStatus("正在同步账本…");
  try {
    const cloudRows = await cloudApi.fetchCloudExpenses(user.id);
    const merged = new Map(cloudRows.map((item) => [item.id, item]));
    expenses.forEach((item) => { if (!merged.has(item.id)) merged.set(item.id, item); });
    expenses.splice(0, expenses.length, ...merged.values());
    saveExpenses(expenses);
    await cloudApi.uploadCloudExpenses(expenses, user.id);
    $("accountButton").textContent = "同步已开启";
    $("signOutButton").hidden = false;
    $("loginMessage").textContent = "登录成功，账本已同步。";
    setSyncStatus("已同步到云端");
    render();
    if (closeDialog && $("accountDialog").open) $("accountDialog").close();
  } catch (error) {
    setSyncStatus("云端暂不可用，请检查表格设置");
    $("loginMessage").textContent = error.message || "无法连接云端，请检查设置后重试。";
    console.error(error);
  }
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!(await cloudReady) || !supabase) {
    $("loginMessage").textContent = "云端连接不可用，请检查网络后重试。";
    return;
  }
  $("loginMessage").textContent = "正在登录…";
  const { data, error } = await supabase.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  if (error) {
    $("loginMessage").textContent = "登录失败，请检查邮箱和密码。";
    return;
  }
  await syncForUser(data.user);
});

$("signOutButton").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) { $("loginMessage").textContent = "退出失败，请稍后再试。"; return; }
  $("accountDialog").close();
});

setCurrency("KRW");
setSyncStatus("本机保存 · 登录后可跨设备查看");
