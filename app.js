import { CATEGORIES } from "./categories.js";
import { loadExpenses, saveExpenses } from "./storage.js";

const LEGACY_CATEGORY_LABELS = {
  "식비": "餐饮", "吃喝": "餐饮", "餐饮": "餐饮",
  "교통": "交通", "交通": "交通",
  "생활용품": "日用品", "日用品": "日用品",
  "쇼핑": "购物", "购物": "购物",
  "뷰티·케어": "美妆护理", "美妆护理": "美妆护理",
  "학업·업무": "学习/工作", "学习工作": "学习/工作", "学习/工作": "学习/工作",
  "병원·약값": "医疗/药品", "医院药物": "医疗/药品", "医院和药物": "医疗/药品", "医院·药物": "医疗/药品", "医疗/药品": "医疗/药品",
  "월세": "其他", "房租": "其他", "관리비": "其他", "物业费": "其他", "管理费": "其他",
  "기타": "其他", "其他": "其他"
};
const normalizeCategory = (category) => LEGACY_CATEGORY_LABELS[category] || category || "其他";
const expenses = loadExpenses().map((item) => ({ ...item, category: normalizeCategory(item.category), currency: "CNY" }));
let selectedCategory = CATEGORIES[0];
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
    button.dataset.date = dateKey;
    button.setAttribute("aria-label", `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`);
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

// Pointer events work consistently for both touch screens and mouse input.
$("calendarDays").addEventListener("pointerup", (event) => {
  const dayButton = event.target.closest("button.calendar-day");
  if (!dayButton) return;
  event.preventDefault();
  chooseCalendarDate(dayButton.dataset.date);
});

// Keep keyboard activation available for users navigating with a keyboard.
$("calendarDays").addEventListener("click", (event) => {
  if (event.detail !== 0) return;
  const dayButton = event.target.closest("button.calendar-day");
  if (dayButton) chooseCalendarDate(dayButton.dataset.date);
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

function setAmountInput() {
  $("amount").step = "0.01";
  $("amount").placeholder = "输入金额";
}

function formatMoney(amount) {
  const value = Number(amount || 0);
  return "¥" + value.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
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
  const todayExpenses = expenses.filter((item) => item.date === today);
  const now = new Date();
  $("currentMonthLabel").textContent = `${now.getFullYear()}年${now.getMonth() + 1}月`;
  $("todayTotal").textContent = formatMoney(total(todayExpenses));
  $("monthTotal").textContent = formatMoney(total(monthExpenses));
  $("yearTotal").textContent = formatMoney(total(yearExpenses));
  $("yearCaption").textContent = `${now.getFullYear()}年累计支出 · 查看月度明细`;
  $("todayCount").textContent = `${todayExpenses.length}笔记录`;
}

function renderCategoryTopStats() {
  const container = $("categoryTopStats");
  if (!container) return;
  container.replaceChildren();
  const totals = new Map();
  expenses.forEach((item) => {
    const category = normalizeCategory(item.category);
    totals.set(category, (totals.get(category) || 0) + Number(item.amount || 0));
  });
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1])[0];
  const card = document.createElement("article");
  card.className = "category-top-card cny";
  const label = document.createElement("span");
  label.className = "category-top-label";
  label.textContent = "花费最多的类别";
  const category = document.createElement("strong");
  category.className = "category-top-name";
  category.textContent = top ? top[0] : "暂无记录";
  const amount = document.createElement("span");
  amount.className = "category-top-amount";
  amount.textContent = formatMoney(top ? top[1] : 0);
  card.append(label, category, amount);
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
  const [year, month] = monthKey.split("-").map(Number);
  $("monthDialogTitle").textContent = `${year}年${month}月支出`;
  $("monthBreakdown").replaceChildren();
  const card = document.createElement("div");
  card.className = "breakdown-card cny";
  const label = document.createElement("span"); label.textContent = "人民币支出";
  const value = document.createElement("strong"); value.textContent = formatMoney(total(monthExpenses));
  card.append(label, value); $("monthBreakdown").append(card);
  renderDailyGroups($("monthHistoryList"), monthExpenses, "本月还没有支出记录。");
}

function renderYearDialog(year = Number(today.slice(0, 4))) {
  activeYear = year;
  $("yearDialogTitle").textContent = `${year}年月度支出`;
  $("backToPreviousYears").hidden = year === Number(today.slice(0, 4));
  const list = $("yearMonthList");
  list.replaceChildren();
  for (let month = 1; month <= 12; month += 1) {
    const monthKey = `${year}-${String(month).padStart(2, "0")}`;
    const monthExpenses = getMonthExpenses(monthKey);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "year-month-button";
    const title = document.createElement("span");
    title.className = "year-month-title";
    title.textContent = `${month}月`;
    const amount = document.createElement("strong");
    amount.className = "year-month-amount";
    amount.textContent = formatMoney(total(monthExpenses));
    const secondary = document.createElement("span");
    secondary.className = "year-month-secondary";
    secondary.textContent = `${monthExpenses.length}笔支出记录`;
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
  const years = [...new Set(expenses.map((item) => Number(item.date?.slice(0, 4)))
    .filter((year) => Number.isFinite(year) && year < currentYear))].sort((a, b) => b - a);
  const list = $("previousYearsList");
  list.replaceChildren();
  if (!years.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "暂无往年记录。";
    list.append(empty);
    return;
  }
  years.forEach((year) => {
    const yearExpenses = getYearExpenses(year);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "previous-year-button";
    const label = document.createElement("span"); label.textContent = `${year}年`;
    const amount = document.createElement("strong"); amount.textContent = formatMoney(total(yearExpenses));
    const count = document.createElement("span"); count.className = "previous-year-yuan"; count.textContent = `${yearExpenses.length}笔支出记录`;
    button.append(label, amount, count);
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
    const empty = document.createElement("div"); empty.className = "empty-state"; empty.textContent = emptyMessage; list.append(empty); return;
  }
  const groups = new Map();
  items.forEach((item) => { if (!groups.has(item.date)) groups.set(item.date, []); groups.get(item.date).push(item); });
  [...groups.entries()].sort(([a], [b]) => b.localeCompare(a)).forEach(([dateKey, dayItems]) => {
    const group = document.createElement("details"); group.className = "day-group";
    const summary = document.createElement("summary");
    const date = document.createElement("span"); date.className = "day-group-date";
    const [, month, day] = dateKey.split("-").map(Number); date.textContent = `${month}月${day}日`;
    const totals = document.createElement("span"); totals.className = "day-group-totals"; totals.textContent = formatMoney(total(dayItems));
    summary.append(date, totals);
    const dayList = document.createElement("div"); dayList.className = "day-group-list";
    renderHistoryList(dayList, dayItems, "这一天没有支出记录。");
    group.append(summary, dayList); list.append(group);
  });
}

function renderTodayDialog() {
  const todayExpenses = expenses.filter((item) => item.date === today).slice().sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
  const dateLabel = `${todayDate.getFullYear()}年${todayDate.getMonth() + 1}月${todayDate.getDate()}日`;
  $("todayDialogTitle").textContent = `${dateLabel}支出`;
  $("todayBreakdown").replaceChildren();
  const card = document.createElement("div"); card.className = "breakdown-card cny";
  const label = document.createElement("span"); label.textContent = "人民币支出";
  const value = document.createElement("strong"); value.textContent = formatMoney(total(todayExpenses));
  card.append(label, value); $("todayBreakdown").append(card);
  renderHistoryList($("todayHistoryList"), todayExpenses, "今天还没有支出记录。", { allowManage: true });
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
    const currency = document.createElement("span"); currency.className = "record-currency"; currency.textContent = "人民币";
    meta.append(category, currency, date);
    const note = document.createElement("span"); note.className = "history-note"; note.textContent = item.note || normalizeCategory(item.category);
    details.append(meta, note);
    const actions = document.createElement("div"); actions.className = "history-actions";
    const amount = document.createElement("strong"); amount.className = "history-amount"; amount.textContent = `− ${formatMoney(item.amount)}`;
    actions.append(amount);
    if (allowManage) {
      const manage = document.createElement("div"); manage.className = "history-manage-actions";
      const edit = document.createElement("button"); edit.type = "button"; edit.className = "history-action-button"; edit.textContent = "编辑";
      edit.setAttribute("aria-label", "编辑支出记录");
      edit.addEventListener("click", () => openEditDialog(item.id));
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "history-action-button delete"; remove.textContent = "删除";
      remove.setAttribute("aria-label", "删除支出记录");
      remove.addEventListener("click", () => deleteTodayExpense(item.id));
      manage.append(edit, remove);
      actions.append(manage);
    }
    row.append(details, actions); list.append(row);
  });
}

function openEditDialog(id) {
  const item = expenses.find((expense) => String(expense.id) === String(id));
  if (!item || item.date !== today) return;
  activeEditId = String(id);
  $("editAmount").value = item.amount;
  $("editDate").value = item.date;
  const categorySelect = $("editCategory");
  categorySelect.replaceChildren(...CATEGORIES.map((name) => {
    const option = document.createElement("option"); option.value = name; option.textContent = name; return option;
  }));
  categorySelect.value = normalizeCategory(item.category);
  $("editNote").value = item.note || "";
  $("editExpenseDialog").showModal();
}

async function deleteTodayExpense(id) {
  if (!window.confirm("确定删除这笔支出记录吗？")) return;
  const index = expenses.findIndex((item) => String(item.id) === String(id) && item.date === today);
  if (index < 0) return;
  expenses.splice(index, 1);
  await persist();
  showToast("已删除。");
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
    currency: "CNY",
    createdAt: Date.now()
  });
  await persist();
  form.reset();
  selectedDate = today;
  dateInput.value = today;
  visibleMonth = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
  setAmountInput();
  updateDateLabel();
  renderCalendar();
  $("formMessage").textContent = "支出记录保存成功。";
  showToast("保存成功！");
  $("amount").focus();
});

$("editExpenseForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const item = expenses.find((expense) => String(expense.id) === activeEditId);
  const amount = Number($("editAmount").value);
  const date = $("editDate").value;
  if (!item || item.date !== today || !Number.isFinite(amount) || amount <= 0 || !date) return;
  item.amount = amount;
  item.date = date;
  item.currency = "CNY";
  item.category = $("editCategory").value;
  item.note = $("editNote").value.trim();
  item.createdAt = Date.now();
  await persist();
  $("editExpenseDialog").close();
  activeEditId = null;
  showToast("已修改。");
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
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => $(button.dataset.close).close()));
  document.querySelectorAll("dialog.app-dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  }));
}


setAmountInput();
