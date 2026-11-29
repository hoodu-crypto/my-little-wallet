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
  "房租": "기타",
  "管理费": "기타",
  "월세": "기타",
  "관리비": "기타",
  "其他": "기타"
};
const normalizeCategory = (category) => LEGACY_CATEGORY_LABELS[category] || category || "기타";
// Treat every saved amount as Korean won.
const expenses = loadExpenses().map((item) => ({ ...item, category: normalizeCategory(item.category), currency: "KRW" }));
let selectedCategory = null;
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

// Handle the chosen day on click so closing the calendar cannot pass the same
// touch through to a category button underneath it on mobile Safari.
$("calendarDays").addEventListener("click", (event) => {
  const dayButton = event.target.closest("button.calendar-day");
  if (!dayButton) return;
  event.preventDefault();
  event.stopPropagation();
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

function formatMoney(amount) {
  const value = Number(amount || 0);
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
  const todayKrw = total(todayExpenses);
  const monthKrw = total(monthExpenses);
  const yearKrw = total(yearExpenses);
  const now = new Date();
  $("currentMonthLabel").textContent = `${now.getFullYear()}년 ${now.getMonth() + 1}월`;
  $("todayKrwTotal").textContent = formatMoney(todayKrw);
  $("monthKrwTotal").textContent = formatMoney(monthKrw);
  $("yearKrwTotal").textContent = formatMoney(yearKrw);
  $("yearCaption").textContent = `${now.getFullYear()}년 누적 지출 · 월별 내역 보기`;
  $("todayCount").textContent = `기록 ${todayExpenses.length}건`;
}

function renderCategoryTopStats() {
  const container = $("categoryTopStats");
  if (!container) return;
  container.replaceChildren();
  const colors = ["#efd9d5", "#f0e0c8", "#dfe8d2", "#d4e6e4", "#ded9ec", "#f2dce5", "#d9e4f1", "#ebe2d3", "#f0edcf", "#e1e3df"];
  const categoryTotals = CATEGORIES.map((category, index) => ({
    category,
    amount: expenses
      .filter((item) => normalizeCategory(item.category) === category)
      .reduce((sum, item) => sum + Number(item.amount || 0), 0),
    color: colors[index % colors.length]
  }));
  const grandTotal = categoryTotals.reduce((sum, item) => sum + item.amount, 0);
  const card = document.createElement("article");
  card.className = "category-top-card";
  const heading = document.createElement("h3");
  heading.className = "category-chart-title";
  heading.textContent = `카테고리별 지출 비율 · 합계 ${formatMoney(grandTotal)}`;

  const layout = document.createElement("div");
  layout.className = "category-chart-layout";
  const pie = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  pie.classList.add("category-pie");
  pie.setAttribute("viewBox", "0 0 420 420");
  pie.setAttribute("role", "img");
  pie.setAttribute("aria-label", heading.textContent);
  const svgElement = (name, attrs = {}) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
    return element;
  };
  const plotted = categoryTotals.filter((item) => item.amount > 0);
  if (!plotted.length) {
    pie.append(svgElement("circle", { cx: 210, cy: 210, r: 202, fill: "#f0e9e3", stroke: "#fffefa", "stroke-width": 3 }));
    const emptyLabel = svgElement("text", { x: 210, y: 216, "text-anchor": "middle", class: "category-pie-empty" });
    emptyLabel.textContent = "아직 지출이 없어요";
    pie.append(emptyLabel);
  } else {
    let angle = -90;
    plotted.forEach((item) => {
      const portion = item.amount / grandTotal;
      const sliceAngle = portion * 360;
      const start = angle * Math.PI / 180;
      const end = (angle + sliceAngle) * Math.PI / 180;
      const radius = 202;
      const x1 = 210 + radius * Math.cos(start);
      const y1 = 210 + radius * Math.sin(start);
      const x2 = 210 + radius * Math.cos(end);
      const y2 = 210 + radius * Math.sin(end);
      const path = plotted.length === 1
        ? svgElement("circle", { cx: 210, cy: 210, r: radius, fill: item.color, stroke: "#fffefa", "stroke-width": 3 })
        : svgElement("path", {
          d: `M 210 210 L ${x1} ${y1} A ${radius} ${radius} 0 ${sliceAngle > 180 ? 1 : 0} 1 ${x2} ${y2} Z`,
          fill: item.color,
          stroke: "#fffefa",
          "stroke-width": 3,
          "stroke-linejoin": "round"
        });
      const title = svgElement("title");
      title.textContent = `${item.category}: ${(portion * 100).toFixed(1)}%, ${formatMoney(item.amount)}`;
      path.append(title);
      pie.append(path);

      const mid = (angle + sliceAngle / 2) * Math.PI / 180;
      const labelRadius = radius * (sliceAngle < 22 ? 0.76 : 0.64);
      const labelX = 210 + labelRadius * Math.cos(mid);
      const labelY = 210 + labelRadius * Math.sin(mid);
      const chordWidth = Math.max(26, 2 * labelRadius * Math.sin(Math.min(Math.PI, sliceAngle * Math.PI / 360)) * 0.82);
      const labelLines = [item.category, `${(portion * 100).toFixed(1)}%`, formatMoney(item.amount)];
      const estimatedTextWidth = (text) => [...text].reduce((width, character) => width + (/[^\u0000-\u00ff]/.test(character) ? 1 : 0.62), 0);
      const longestLineWidth = Math.max(...labelLines.map(estimatedTextWidth));
      const fontSize = Math.min(12, chordWidth / longestLineWidth);
      const label = svgElement("text", {
        x: labelX,
        y: labelY - fontSize,
        "text-anchor": "middle",
        class: "category-pie-label",
        "font-size": fontSize
      });
      labelLines.forEach((text, index) => {
        const line = svgElement("tspan", { x: labelX, dy: index === 0 ? 0 : fontSize * 1.12 });
        line.textContent = text;
        label.append(line);
      });
      pie.append(label);
      angle += sliceAngle;
    });
  }
  layout.append(pie);
  card.append(heading, layout);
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
  const monthKrw = total(monthExpenses);
  const [year, month] = monthKey.split("-").map(Number);
  $("monthDialogTitle").textContent = `${year}년 ${month}월 지출`;
  $("monthBreakdown").replaceChildren();
  const card = document.createElement("div");
  card.className = "breakdown-card";
  const label = document.createElement("span"); label.textContent = "원화 지출";
  const value = document.createElement("strong"); value.textContent = formatMoney(monthKrw);
  card.append(label, value);
  $("monthBreakdown").append(card);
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
    const won = total(monthExpenses);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "year-month-button";
    const title = document.createElement("span");
    title.className = "year-month-title";
    title.textContent = `${month}월`;
    const amount = document.createElement("strong");
    amount.className = "year-month-amount";
    amount.textContent = formatMoney(won);
    button.append(title, amount);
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
    won.textContent = formatMoney(total(yearExpenses));
    button.append(label, won);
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
    totals.textContent = formatMoney(total(dayItems));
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
  const dateLabel = `${todayDate.getFullYear()}년 ${todayDate.getMonth() + 1}월 ${todayDate.getDate()}일`;
  $("todayDialogTitle").textContent = `${dateLabel} 지출`;
  $("todayBreakdown").replaceChildren();
  const card = document.createElement("div");
  card.className = "breakdown-card";
  const label = document.createElement("span"); label.textContent = "원화 지출";
  const value = document.createElement("strong"); value.textContent = formatMoney(total(todayExpenses));
  card.append(label, value);
  $("todayBreakdown").append(card);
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
    meta.append(category, date);
    const note = document.createElement("span"); note.className = "history-note"; note.textContent = item.note || normalizeCategory(item.category);
    details.append(meta, note);
    const actions = document.createElement("div"); actions.className = "history-actions";
    const amount = document.createElement("strong"); amount.className = "history-amount"; amount.textContent = `− ${formatMoney(item.amount)}`;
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
  if (!selectedCategory) {
    $("formMessage").textContent = "카테고리를 선택해 주세요.";
    showToast("카테고리를 선택해 주세요.");
    return;
  }
  const amount = Number($("amount").value);
  if (!Number.isFinite(amount) || amount <= 0) { $("amount").focus(); return; }
  expenses.push({
    id: globalThis.crypto?.randomUUID?.() || String(Date.now() + Math.random()),
    amount,
    date: dateInput.value || today,
    note: $("note").value.trim(),
    category: selectedCategory,
    currency: "KRW",
    createdAt: Date.now()
  });
  selectedCategory = null;
  await persist();
  form.reset();
  selectedDate = today;
  dateInput.value = today;
  visibleMonth = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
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
  item.currency = "KRW";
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


async function restoreSession() {
  try {
    if (!(await cloudReady)) {
      $("accountButton").disabled = true;
      $("accountButton").textContent = "연결 오류";
      return;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) await syncForUser(session.user, false);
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
      ...item, category: normalizeCategory(item.category), currency: "KRW"
    }));
    const merged = new Map(cloudRows.map((item) => [item.id, item]));
    expenses.forEach((item) => { if (!merged.has(item.id)) merged.set(item.id, item); });
    expenses.splice(0, expenses.length, ...merged.values());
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

