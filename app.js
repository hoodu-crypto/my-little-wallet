import { CATEGORIES } from "./categories.js";
import { loadExpenses, saveExpenses } from "./storage.js";

let supabase = null;
let cloudApi = {};
const cloudReady = import("./cloud.js").then((module) => {
  supabase = module.supabase;
  cloudApi = module;
  return true;
}).catch((error) => {
  console.warn("클라우드 연결을 사용할 수 없습니다. 기기에 기록은 저장됩니다.", error);
  return false;
});

const LEGACY_CATEGORY_LABELS = {
  "吃喝": "식비",
  "交通": "교통",
  "日用品": "생활용품",
  "购物": "쇼핑",
  "美妆护理": "뷰티·케어",
  "学习工作": "학업·업무",
  "医院药物": "병원·약값",
  "医院和药物": "병원·약값",
  "医院·药物": "병원·약값",
  "房租": "월세",
  "管理费": "관리비",
  "其他": "기타"
};
const normalizeCategory = (category) => LEGACY_CATEGORY_LABELS[category] || category || "기타";
const expenses = loadExpenses().map((item) => ({ ...item, category: normalizeCategory(item.category) }));
const PENDING_DELETE_KEY = "myLittleWallet.pendingDeletes.v1";
function loadPendingDeleteIds() {
  try {
    const ids = JSON.parse(localStorage.getItem(PENDING_DELETE_KEY) || "[]");
    return Array.isArray(ids) ? ids.map(String) : [];
  } catch { return []; }
}
function savePendingDeleteIds(ids) {
  localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify([...new Set(ids.map(String))]));
}
let selectedCategory = null;
let selectedCurrency = "KRW";
let currentUser = null;
let activeMonthKey;
const $ = (id) => document.getElementById(id);
const form = $("expenseForm");
const dateInput = $("date");
const today = toLocalDate(new Date());
activeMonthKey = today.slice(0, 7);
let activeYear = Number(today.slice(0, 4));
let activeEditId = null;
let toastTimer = null;
let selectedDate = today;
const todayDate = dateFromKey(today);
let visibleMonth = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);

dateInput.value = today;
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
  $("selectedDateLabel").textContent = `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
}

function renderCalendar() {
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  $("calendarMonthLabel").textContent = `${year}년 ${month + 1}월`;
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
    button.dataset.date = dateKey;
    button.setAttribute("aria-label", `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`);
    if (date.getMonth() !== month) button.classList.add("outside-month");
    if (dateKey === selectedDate) button.classList.add("selected-day");
    if (dateKey === today) button.classList.add("today-day");
    days.append(button);
  }
}

function chooseCalendarDate(dateKey) {
  if (!dateKey) return;
  selectedDate = dateKey;
  dateInput.value = dateKey;
  const pickedDate = dateFromKey(dateKey);
  visibleMonth = new Date(pickedDate.getFullYear(), pickedDate.getMonth(), 1);
  updateDateLabel();
  closeCalendar();
  renderCalendar();
}

// Handle the completed click for touch, mouse, and keyboard. Closing the calendar
// on pointerup can make iOS home-screen apps send the following click to a control
// underneath the calendar, which used to change the selected category by accident.
$("calendarDays").addEventListener("click", (event) => {
  const dayButton = event.target.closest("button.calendar-day");
  if (!dayButton || !$("calendarDays").contains(dayButton)) return;
  chooseCalendarDate(dayButton.dataset.date);
});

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
  $("amount").placeholder = isKrw ? "원화 금액 입력" : "위안 금액 입력";
}
$("krwChoice").addEventListener("click", () => setCurrency("KRW"));
$("cnyChoice").addEventListener("click", () => setCurrency("CNY"));

function formatMoney(amount, currency = "KRW") {
  const value = Number(amount || 0);
  if (currency === "CNY") return "¥" + value.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
  return "₩" + value.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
}

function getMonthExpenses(monthKey = today.slice(0, 7)) {
  return expenses.filter((item) => item.date?.slice(0, 7) === monthKey);
}

function getYearExpenses(year = Number(today.slice(0, 4))) {
  const yearKey = String(year);
  return expenses.filter((item) => item.date?.slice(0, 4) === yearKey);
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
  const yearExpenses = getYearExpenses();
  const todayExpenses = expenses.filter((item) => item.date === today && (item.currency || "KRW") === "KRW");
  const todayKrw = totalInCurrency(todayExpenses, "KRW");
  const monthKrw = totalInCurrency(monthExpenses, "KRW");
  const yearKrw = totalInCurrency(yearExpenses, "KRW");
  const now = new Date();
  $("currentMonthLabel").textContent = `${now.getFullYear()}년 ${now.getMonth() + 1}월`;
  $("todayKrwTotal").textContent = formatMoney(todayKrw, "KRW");
  $("monthKrwTotal").textContent = formatMoney(monthKrw, "KRW");
  $("yearKrwTotal").textContent = formatMoney(yearKrw, "KRW");
  $("yearCaption").textContent = `${now.getFullYear()}년 원화 · 월별 내역 보기`;
  $("todayCount").textContent = `원화 기록 ${todayExpenses.length}건`;
}

function renderCategoryTopStats() {
  const container = $("categoryTopStats");
  if (!container) return;
  container.replaceChildren();

  const monthExpenses = getMonthExpenses();
  const categoryTotals = CATEGORIES.map((category, originalOrder) => ({
    category,
    originalOrder,
    amount: monthExpenses
      .filter((item) => normalizeCategory(item.category) === category)
      .reduce((sum, item) => sum + Number(item.amount || 0), 0)
  })).sort((a, b) => b.amount - a.amount || a.originalOrder - b.originalOrder);
  const grandTotal = categoryTotals.reduce((sum, item) => sum + item.amount, 0);

  const card = document.createElement("article");
  card.className = "category-top-card";
  const heading = document.createElement("h3");
  heading.className = "category-chart-title";
  heading.textContent = `이번 달 합계 · ${formatMoney(grandTotal)}`;
  const list = document.createElement("ol");
  list.className = "category-ranking-list";

  categoryTotals.forEach((item, index) => {
    const row = document.createElement("li");
    row.className = "category-ranking-row";
    const rank = document.createElement("span");
    rank.className = "category-ranking-number";
    rank.textContent = String(index + 1).padStart(2, "0");
    const name = document.createElement("span");
    name.className = "category-ranking-name";
    name.textContent = item.category;
    const percent = document.createElement("span");
    percent.className = "category-ranking-percent";
    percent.textContent = `${grandTotal ? (item.amount / grandTotal * 100).toFixed(1) : "0.0"}%`;
    const amount = document.createElement("strong");
    amount.className = "category-ranking-amount";
    amount.textContent = formatMoney(item.amount);
    row.append(rank, name, percent, amount);
    list.append(row);
  });

  card.append(heading, list);
  container.append(card);
}

function showToast(message) {
  const toast = $("saveToast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}

function renderMonthDialog(monthKey = activeMonthKey) {
  activeMonthKey = monthKey;
  const monthExpenses = getMonthExpenses(monthKey).slice().sort((a, b) => b.date.localeCompare(a.date) || Number(b.createdAt) - Number(a.createdAt));
  const monthCny = totalInCurrency(monthExpenses, "CNY");
  const monthKrw = totalInCurrency(monthExpenses, "KRW");
  const [year, month] = monthKey.split("-").map(Number);
  $("monthDialogTitle").textContent = `${year}년 ${month}월 지출`;
  $("monthBreakdown").replaceChildren();
  [
    ["원화 지출", formatMoney(monthKrw, "KRW"), "KRW"],
    ["위안 지출", formatMoney(monthCny, "CNY"), "CNY"]
  ].forEach(([labelText, amountText, currency]) => {
    const card = document.createElement("div");
    card.className = `breakdown-card ${currency.toLowerCase()}`;
    const label = document.createElement("span"); label.textContent = labelText;
    const value = document.createElement("strong"); value.textContent = amountText;
    card.append(label, value); $("monthBreakdown").append(card);
  });
  renderDailyGroups($("monthHistoryList"), monthExpenses, "이 달에는 아직 기록이 없어요.");
}

function renderYearDialog(year = Number(today.slice(0, 4))) {
  activeYear = year;
  $("yearDialogTitle").textContent = `${year}년 월별 지출`;
  $("backToPreviousYears").hidden = year === Number(today.slice(0, 4));
  const list = $("yearMonthList");
  list.replaceChildren();
  for (let month = 1; month <= 12; month += 1) {
    const monthKey = `${year}-${String(month).padStart(2, "0")}`;
    const monthExpenses = getMonthExpenses(monthKey);
    const won = totalInCurrency(monthExpenses, "KRW");
    const yuan = totalInCurrency(monthExpenses, "CNY");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "year-month-button";
    const title = document.createElement("span");
    title.className = "year-month-title";
    title.textContent = `${month}월`;
    const amount = document.createElement("strong");
    amount.className = "year-month-amount";
    amount.textContent = formatMoney(won, "KRW");
    const secondary = document.createElement("span");
    secondary.className = "year-month-secondary";
    secondary.textContent = yuan > 0 ? `위안 ${formatMoney(yuan, "CNY")}` : "위안 지출 없음";
    button.append(title, amount, secondary);
    button.addEventListener("click", () => {
      renderMonthDialog(monthKey);
      $("yearDialog").close();
      $("monthDialog").showModal();
    });
    list.append(button);
  }
}

function renderPreviousYearsDialog() {
  const currentYear = Number(today.slice(0, 4));
  const years = [...new Set(expenses
    .map((item) => Number(item.date?.slice(0, 4)))
    .filter((year) => Number.isFinite(year) && year < currentYear))]
    .sort((a, b) => b - a);
  const list = $("previousYearsList");
  list.replaceChildren();
  if (!years.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "아직 지난 연도 기록이 없어요.";
    list.append(empty);
    return;
  }

  years.forEach((year) => {
    const yearExpenses = getYearExpenses(year);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "previous-year-button";
    const label = document.createElement("span");
    label.textContent = `${year}년`;
    const won = document.createElement("strong");
    won.textContent = formatMoney(totalInCurrency(yearExpenses, "KRW"), "KRW");
    const yuan = document.createElement("span");
    yuan.className = "previous-year-yuan";
    const yuanTotal = totalInCurrency(yearExpenses, "CNY");
    yuan.textContent = yuanTotal > 0 ? `위안 ${formatMoney(yuanTotal, "CNY")}` : "위안 지출 없음";
    button.append(label, won, yuan);
    button.addEventListener("click", () => {
      renderYearDialog(year);
      $("previousYearsDialog").close();
      $("yearDialog").showModal();
    });
    list.append(button);
  });
}

function renderDailyGroups(list, items, emptyMessage) {
  list.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = emptyMessage;
    list.append(empty);
    return;
  }

  const groups = new Map();
  items.forEach((item) => {
    if (!groups.has(item.date)) groups.set(item.date, []);
    groups.get(item.date).push(item);
  });

  [...groups.entries()].sort(([a], [b]) => b.localeCompare(a)).forEach(([dateKey, dayItems]) => {
    const group = document.createElement("details");
    group.className = "day-group";
    const summary = document.createElement("summary");
    const date = document.createElement("span");
    date.className = "day-group-date";
    const [, month, day] = dateKey.split("-").map(Number);
    date.textContent = `${month}월 ${day}일`;
    const totals = document.createElement("span");
    totals.className = "day-group-totals";
    const won = totalInCurrency(dayItems, "KRW");
    const yuan = totalInCurrency(dayItems, "CNY");
    totals.textContent = [won > 0 ? formatMoney(won, "KRW") : "", yuan > 0 ? formatMoney(yuan, "CNY") : ""].filter(Boolean).join(" · ") || "₩0";
    summary.append(date, totals);
    const dayList = document.createElement("div");
    dayList.className = "day-group-list";
    renderHistoryList(dayList, dayItems, "이 날에는 기록이 없어요.");
    group.append(summary, dayList);
    list.append(group);
  });
}

function renderTodayDialog() {
  const todayExpenses = expenses
    .filter((item) => item.date === today)
    .slice()
    .sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
  const todayCny = totalInCurrency(todayExpenses, "CNY");
  const todayKrw = totalInCurrency(todayExpenses, "KRW");
  const dateLabel = `${todayDate.getFullYear()}년 ${todayDate.getMonth() + 1}월 ${todayDate.getDate()}일`;
  $("todayDialogTitle").textContent = `${dateLabel} 지출`;
  $("todayBreakdown").replaceChildren();
  [
    ["원화 지출", formatMoney(todayKrw, "KRW"), "KRW"],
    ["위안 지출", formatMoney(todayCny, "CNY"), "CNY"]
  ].forEach(([labelText, amountText, currency]) => {
    const card = document.createElement("div");
    card.className = `breakdown-card ${currency.toLowerCase()}`;
    const label = document.createElement("span"); label.textContent = labelText;
    const value = document.createElement("strong"); value.textContent = amountText;
    card.append(label, value); $("todayBreakdown").append(card);
  });
  renderHistoryList($("todayHistoryList"), todayExpenses, "오늘은 아직 기록이 없어요.", { allowManage: true });
}

function renderHistoryList(list, items, emptyMessage, { allowManage = false } = {}) {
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
    const category = document.createElement("span"); category.className = "history-category"; category.textContent = normalizeCategory(item.category);
    const date = document.createElement("span"); date.className = "history-date"; date.textContent = item.date;
    const currency = document.createElement("span"); currency.className = "record-currency"; currency.textContent = (item.currency || "KRW") === "CNY" ? "위안" : "원화";
    meta.append(category, currency, date);
    const note = document.createElement("span"); note.className = "history-note"; note.textContent = item.note || normalizeCategory(item.category);
    details.append(meta, note);
    const actions = document.createElement("div"); actions.className = "history-actions";
    const amount = document.createElement("strong"); amount.className = "history-amount"; amount.textContent = `− ${formatMoney(item.amount, item.currency || "KRW")}`;
    actions.append(amount);
    if (allowManage) {
      const manage = document.createElement("div"); manage.className = "history-manage-actions";
      const edit = document.createElement("button"); edit.type = "button"; edit.className = "history-action-button"; edit.textContent = "수정";
      edit.setAttribute("aria-label", "지출 기록 수정");
      edit.addEventListener("click", () => openEditDialog(item.id));
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "history-action-button delete"; remove.textContent = "삭제";
      remove.setAttribute("aria-label", "지출 기록 삭제");
      remove.addEventListener("click", () => deleteTodayExpense(item.id));
      manage.append(edit, remove);
      actions.append(manage);
    }
    row.append(details, actions); list.append(row);
  });
}

function openEditDialog(id) {
  const item = expenses.find((expense) => String(expense.id) === String(id));
  if (!item) return;
  activeEditId = String(id);
  $("editAmount").value = item.amount;
  $("editDate").value = item.date;
  $("editCurrency").value = item.currency === "CNY" ? "CNY" : "KRW";
  const categorySelect = $("editCategory");
  categorySelect.replaceChildren(...CATEGORIES.map((name) => {
    const option = document.createElement("option"); option.value = name; option.textContent = name; return option;
  }));
  categorySelect.value = normalizeCategory(item.category);
  $("editNote").value = item.note || "";
  $("editExpenseDialog").showModal();
}

async function deleteTodayExpense(id) {
  if (!window.confirm("이 지출 기록을 삭제할까요?")) return;
  const index = expenses.findIndex((item) => String(item.id) === String(id) && item.date === today);
  if (index < 0) return;
  if (currentUser) {
    try {
      await cloudReady;
      await cloudApi.deleteCloudExpense(id, currentUser.id);
    } catch (error) {
      console.error("Cloud delete failed.", error);
      showToast("삭제하지 못했어요. 잠시 후 다시 시도해 주세요.");
      return;
    }
  }
  expenses.splice(index, 1);
  await persist();
  showToast("삭제했어요.");
}

function render() {
  renderTotals();
  renderCategoryPicker();
  renderTodayDialog();
  renderMonthDialog();
  renderCategoryTopStats();
}

async function persist() {
  saveExpenses(expenses);
  render();
  if (currentUser) {
    try { await cloudApi.uploadCloudExpenses(expenses, currentUser.id); }
    catch (error) { console.error("Cloud sync failed; the record is still saved on this device.", error); }
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const amount = Number($("amount").value);
  if (!Number.isFinite(amount) || amount <= 0) { $("amount").focus(); return; }
  if (!selectedCategory) {
    $("formMessage").textContent = "카테고리를 선택해 주세요.";
    showToast("카테고리를 선택해 주세요.");
    return;
  }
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
  selectedCategory = null;
  renderCategoryPicker();
  selectedDate = today;
  dateInput.value = today;
  visibleMonth = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
  setCurrency("KRW");
  updateDateLabel();
  renderCalendar();
  $("formMessage").textContent = "지출 내역을 저장했어요.";
  showToast("저장했어요!");
  $("amount").focus();
});

$("editExpenseForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const item = expenses.find((expense) => String(expense.id) === activeEditId);
  const amount = Number($("editAmount").value);
  const date = $("editDate").value;
  if (!item || !Number.isFinite(amount) || amount <= 0 || !date) return;
  item.amount = amount;
  item.date = date;
  item.currency = $("editCurrency").value === "CNY" ? "CNY" : "KRW";
  item.category = $("editCategory").value;
  item.note = $("editNote").value.trim();
  item.createdAt = Date.now();
  await persist();
  $("editExpenseDialog").close();
  activeEditId = null;
  showToast("수정했어요.");
});

$("openMonthDetails").addEventListener("click", () => {
  renderMonthDialog(today.slice(0, 7));
  $("monthDialog").showModal();
});
$("openTodayDetails").addEventListener("click", () => {
  renderTodayDialog();
  $("todayDialog").showModal();
});
$("openYearDetails").addEventListener("click", () => {
  renderYearDialog(Number(today.slice(0, 4)));
  $("yearDialog").showModal();
});
$("openPreviousYears").addEventListener("click", () => {
  renderPreviousYearsDialog();
  $("previousYearsDialog").showModal();
});
$("backToPreviousYears").addEventListener("click", () => {
  $("yearDialog").close();
  renderPreviousYearsDialog();
  $("previousYearsDialog").showModal();
});
$("backToYear").addEventListener("click", () => {
  $("monthDialog").close();
  renderYearDialog(activeYear);
  $("yearDialog").showModal();
});
function bindDialogs() {
  $("accountButton").addEventListener("click", () => $("accountDialog").showModal());
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => $(button.dataset.close).close()));
  document.querySelectorAll("dialog.app-dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  }));
}


async function removeLatestMistakenRent() {
  const currentMonth = today.slice(0, 7);
  const mistaken = expenses
    .filter((item) => item.date?.slice(0, 7) === currentMonth
      && Number(item.amount) === 900000
      && (item.currency || "KRW") === "KRW")
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
  if (!mistaken) return;

  const index = expenses.findIndex((item) => String(item.id) === String(mistaken.id));
  if (index < 0) return;
  expenses.splice(index, 1);
  const pending = loadPendingDeleteIds();
  pending.push(String(mistaken.id));
  savePendingDeleteIds(pending);
  saveExpenses(expenses);
  render();

  if (currentUser) {
    try {
      await cloudReady;
      await cloudApi.deleteCloudExpense(mistaken.id, currentUser.id);
      savePendingDeleteIds(loadPendingDeleteIds().filter((id) => id !== String(mistaken.id)));
      showToast("잘못 입력한 월세 900,000원을 삭제했어요.");
    } catch (error) {
      console.error("Cloud deletion queued for retry.", error);
      showToast("기록은 삭제했어요. 네트워크가 연결되면 클라우드에서도 삭제돼요.");
    }
  } else {
    showToast("잘못 입력한 월세 900,000원을 삭제했어요.");
  }
}

async function restoreSession() {
  try {
    if (!(await cloudReady)) {
      $("accountButton").disabled = true;
      $("accountButton").textContent = "연결 오류";
      await removeLatestMistakenRent();
      return;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) await syncForUser(session.user, false);
    await removeLatestMistakenRent();
    supabase.auth.onAuthStateChange((_event, sessionState) => {
      if (sessionState?.user) syncForUser(sessionState.user, false);
      else {
        currentUser = null;
        $("accountButton").textContent = "로그인";
        $("signOutButton").hidden = true;
      }
    });
  } catch (error) {
    console.error(error);
  }
}

async function syncForUser(user, closeDialog = true) {
  currentUser = user;
  try {
    const cloudRows = (await cloudApi.fetchCloudExpenses(user.id)).map((item) => ({
      ...item, category: normalizeCategory(item.category)
    }));
    let pendingIds = loadPendingDeleteIds();
    const pendingSet = new Set(pendingIds);
    const failedDeletes = [];
    for (const id of pendingIds) {
      try { await cloudApi.deleteCloudExpense(id, user.id); }
      catch (error) { failedDeletes.push(id); console.warn("Cloud deletion remains queued.", error); }
    }
    pendingIds = failedDeletes;
    savePendingDeleteIds(pendingIds);
    const merged = new Map(cloudRows
      .filter((item) => !pendingSet.has(String(item.id)))
      .map((item) => [String(item.id), item]));
    expenses
      .filter((item) => !pendingSet.has(String(item.id)))
      .forEach((item) => { if (!merged.has(String(item.id))) merged.set(String(item.id), item); });
    expenses.splice(0, expenses.length, ...merged.values());
    // Remove the accidental 900,000 KRW rent row before uploading the merged
    // list. This also catches a stale phone copy after the row was deleted on
    // another device, even if that device no longer has a 월세 category label.
    await removeLatestMistakenRent();
    saveExpenses(expenses);
    await cloudApi.uploadCloudExpenses(expenses, user.id);
    $("accountButton").textContent = "로그인됨";
    $("signOutButton").hidden = false;
    $("loginMessage").textContent = "로그인되었고 가계부가 동기화되었어요.";
    render();
    if (closeDialog && $("accountDialog").open) $("accountDialog").close();
  } catch (error) {
    $("loginMessage").textContent = "클라우드에 연결할 수 없어요. 설정을 확인해 주세요.";
    console.error(error);
  }
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!(await cloudReady) || !supabase) {
    $("loginMessage").textContent = "클라우드 연결을 사용할 수 없어요. 네트워크를 확인해 주세요.";
    return;
  }
  $("loginMessage").textContent = "로그인 중…";
  const { data, error } = await supabase.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  if (error) {
    $("loginMessage").textContent = "로그인에 실패했어요. 이메일과 비밀번호를 확인해 주세요.";
    return;
  }
  await syncForUser(data.user);
});

$("signOutButton").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) { $("loginMessage").textContent = "로그아웃에 실패했어요. 잠시 후 다시 시도해 주세요."; return; }
  $("accountDialog").close();
});

setCurrency("KRW");
