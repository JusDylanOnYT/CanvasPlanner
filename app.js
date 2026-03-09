const STORAGE_KEY = "school-planner-events-v1";
const ASSIGNMENTS_STORAGE_KEY = "school-planner-canvas-assignments-v1";
const CANVAS_DOMAIN_KEY = "school-planner-canvas-domain-v1";
const THEME_STORAGE_KEY = "school-planner-theme-v1";

const DAY_ORDER = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const COLOR_OPTIONS = [
  { name: "Blue", hex: "#2d65ff" },
  { name: "Green", hex: "#1ca35e" },
  { name: "Orange", hex: "#f08d1f" },
  { name: "Red", hex: "#d84a4a" },
  { name: "Teal", hex: "#1a9ba8" },
  { name: "Pink", hex: "#d6518d" },
  { name: "Yellow", hex: "#d6b122" },
];

const form = document.getElementById("planner-form");
const scheduleEl = document.getElementById("schedule");
const paletteEl = document.getElementById("palette");
const entryTemplate = document.getElementById("entry-template");
const enableAlertsBtn = document.getElementById("enable-alerts");

const canvasForm = document.getElementById("canvas-form");
const canvasDomainInput = document.getElementById("canvas-domain");
const canvasTokenInput = document.getElementById("canvas-token");
const canvasIcsInput = document.getElementById("canvas-ics");
const canvasStatusEl = document.getElementById("canvas-status");
const assignmentListEl = document.getElementById("assignment-list");
const clearAssignmentsBtn = document.getElementById("clear-assignments");
const assignmentTabButtons = document.querySelectorAll(".tab-btn");
const activeAlarmsListEl = document.getElementById("active-alarms-list");
const calendarMonthLabelEl = document.getElementById("calendar-month-label");
const miniCalendarGridEl = document.getElementById("mini-calendar-grid");
const calendarPrevBtn = document.getElementById("calendar-prev");
const calendarNextBtn = document.getElementById("calendar-next");
const themeSwitchEl = document.getElementById("theme-switch");
const gpaFormEl = document.getElementById("gpa-form");
const gpaResultEl = document.getElementById("gpa-result");

let selectedColor = COLOR_OPTIONS[0].hex;
let events = loadEvents();
let assignments = loadAssignments();
let alarmCheckHandle = null;
let currentAssignmentTab = "active";
let activeRingingAlarms = new Map();
let audioContextRef = null;
let currentCalendarDate = new Date();
currentCalendarDate.setDate(1);

init();

function init() {
  applyTheme(loadThemePreference());
  renderPalette();
  renderSchedule();
  renderAssignments();
  renderActiveAlarms();
  renderMiniCalendar();
  startAlarmLoop();

  form.addEventListener("submit", onSubmit);
  enableAlertsBtn.addEventListener("click", requestNotificationPermission);

  canvasForm.addEventListener("submit", onCanvasSync);
  clearAssignmentsBtn.addEventListener("click", onClearAssignments);
  canvasIcsInput.addEventListener("change", onIcsImport);
  assignmentTabButtons.forEach((button) => {
    button.addEventListener("click", () => {
      currentAssignmentTab = button.dataset.tab;
      assignmentTabButtons.forEach((tabButton) => {
        tabButton.classList.toggle("active", tabButton === button);
        if (tabButton.dataset.tab === "active") {
          tabButton.textContent = "Late Work";
        }
      });
      renderAssignments();
    });
  });

  calendarPrevBtn.addEventListener("click", () => {
    changeMiniCalendarMonth(-1);
  });
  calendarNextBtn.addEventListener("click", () => {
    changeMiniCalendarMonth(1);
  });
  if (themeSwitchEl) {
    themeSwitchEl.addEventListener("change", () => {
      const nextTheme = themeSwitchEl.checked ? "dark" : "light";
      applyTheme(nextTheme);
      saveThemePreference(nextTheme);
    });
  }
  if (gpaFormEl) {
    gpaFormEl.addEventListener("submit", onGpaCalculate);
  }

  canvasDomainInput.value = loadCanvasDomain();
}

function onGpaCalculate(event) {
  event.preventDefault();

  const currentGpa = Number(document.getElementById("current-gpa").value);
  const newClassGradePoints = Number(document.getElementById("new-class-grade").value);
  const classBonus = Number(document.getElementById("class-bonus").value);

  if (
    Number.isNaN(currentGpa) ||
    Number.isNaN(newClassGradePoints) ||
    Number.isNaN(classBonus)
  ) {
    renderGpaResult("Please enter valid GPA and class values.");
    return;
  }

  const weightedClassPoints = Math.min(5, newClassGradePoints + classBonus);
  const updatedGpa = (currentGpa + weightedClassPoints) / 2;
  const gpaChange = updatedGpa - currentGpa;

  renderGpaResult(
    `Estimated GPA after this class: ${updatedGpa.toFixed(3)}`,
    `Class points used: ${weightedClassPoints.toFixed(2)} (grade ${newClassGradePoints.toFixed(2)} + bonus ${classBonus.toFixed(2)})`,
    `Impact: ${gpaChange >= 0 ? "+" : ""}${gpaChange.toFixed(3)}`
  );
}

function renderGpaResult(line1, line2 = "", line3 = "") {
  if (!gpaResultEl) {
    return;
  }

  gpaResultEl.innerHTML = "";

  const first = document.createElement("p");
  first.innerHTML = `<span class="gpa-key">Result:</span> ${line1}`;
  gpaResultEl.appendChild(first);

  if (line2) {
    const second = document.createElement("p");
    second.innerHTML = `<span class="gpa-key">Impact:</span> ${line2}`;
    gpaResultEl.appendChild(second);
  }

  if (line3) {
    const third = document.createElement("p");
    third.innerHTML = `<span class="gpa-key">Total Credits:</span> ${line3}`;
    gpaResultEl.appendChild(third);
  }
}

function renderPalette() {
  paletteEl.innerHTML = "";

  COLOR_OPTIONS.forEach((color, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "color-option";
    button.style.background = color.hex;
    button.title = color.name;

    if (index === 0) {
      button.classList.add("selected");
    }

    button.addEventListener("click", () => {
      selectedColor = color.hex;
      document.querySelectorAll(".color-option").forEach((el) => el.classList.remove("selected"));
      button.classList.add("selected");
    });

    paletteEl.appendChild(button);
  });
}

function onSubmit(event) {
  event.preventDefault();

  const className = document.getElementById("class-name").value.trim();
  const day = form.day.value;
  const startTime = form.startTime.value;
  const endTime = form.endTime.value;
  const alarmOffset = Number(form.alarmOffset.value);

  if (!className || !day || !startTime || !endTime) {
    return;
  }

  if (endTime <= startTime) {
    alert("End time must be after start time.");
    return;
  }

  const newEvent = {
    id: crypto.randomUUID(),
    className,
    day,
    startTime,
    endTime,
    alarmOffset,
    color: selectedColor,
    lastAlarmAt: "",
    silencedAlarmAt: "",
  };

  events.push(newEvent);
  saveEvents();
  renderSchedule();
  renderMiniCalendar();
  form.reset();
  form.alarmOffset.value = "10";
  selectedColor = COLOR_OPTIONS[0].hex;

  const colorButtons = document.querySelectorAll(".color-option");
  colorButtons.forEach((button, idx) => {
    button.classList.toggle("selected", idx === 0);
  });
}

function renderSchedule() {
  scheduleEl.innerHTML = "";
  const weekDates = getCurrentWeekDates();
  const dueThisWeekByDay = getDueThisWeekAssignmentsByDay(weekDates);

  DAY_ORDER.forEach((day) => {
    const block = document.createElement("section");
    block.className = "day-block";

    const heading = document.createElement("h3");
    heading.textContent = `${day} (${formatShortDate(weekDates[day])})`;
    block.appendChild(heading);

    const dayEvents = events
      .filter((item) => item.day === day)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    const dayAssignments = dueThisWeekByDay[day] || [];

    if (dayEvents.length === 0 && dayAssignments.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No classes or due assignments.";
      block.appendChild(empty);
    }

    dayEvents.forEach((entry) => {
      const node = entryTemplate.content.firstElementChild.cloneNode(true);
      node.style.borderLeftColor = entry.color;
      node.querySelector(".entry-title").textContent = entry.className;
      node.querySelector(".entry-time").textContent = `${entry.startTime} - ${entry.endTime}`;
      node.querySelector(".entry-alarm").textContent = `Alarm: ${entry.alarmOffset} minute(s) before`;

      const deleteBtn = node.querySelector(".delete-btn");
      deleteBtn.addEventListener("click", () => {
        stopAlarmsForEntry(entry.id);
        events = events.filter((item) => item.id !== entry.id);
        saveEvents();
        renderSchedule();
        renderMiniCalendar();
      });

      block.appendChild(node);
    });

    if (dayAssignments.length > 0) {
      const dueHeading = document.createElement("p");
      dueHeading.className = "due-heading";
      dueHeading.textContent = "Assignments Due";
      block.appendChild(dueHeading);

      dayAssignments.forEach((assignment) => {
        const dueItem = document.createElement("article");
        dueItem.className = "due-assignment";

        const title = document.createElement("h4");
        title.textContent = assignment.title;
        dueItem.appendChild(title);

        const meta = document.createElement("p");
        meta.className = "assignment-meta";
        meta.textContent = `${assignment.courseName} | Due ${formatDueDate(assignment.dueAt)}`;
        dueItem.appendChild(meta);

        const actions = document.createElement("div");
        actions.className = "assignment-actions";

        const completeBtn = document.createElement("button");
        completeBtn.type = "button";
        completeBtn.className = "mark-complete-btn";
        completeBtn.textContent = "Mark Completed";
        completeBtn.addEventListener("click", () => {
          setAssignmentCompleted(assignment.id, assignment.dueAt, true);
        });
        actions.appendChild(completeBtn);

        dueItem.appendChild(actions);
        block.appendChild(dueItem);
      });
    }

    scheduleEl.appendChild(block);
  });
}

function loadEvents() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("Failed to load saved events", error);
    return [];
  }
}

function saveEvents() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
}

function loadAssignments() {
  try {
    const raw = localStorage.getItem(ASSIGNMENTS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("Failed to load assignments", error);
    return [];
  }
}

function saveAssignments() {
  localStorage.setItem(ASSIGNMENTS_STORAGE_KEY, JSON.stringify(assignments));
}

function loadCanvasDomain() {
  return localStorage.getItem(CANVAS_DOMAIN_KEY) || "";
}

function saveCanvasDomain(domain) {
  localStorage.setItem(CANVAS_DOMAIN_KEY, domain);
}


function loadThemePreference() {
  const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  return storedTheme === "dark" ? "dark" : "light";
}

function saveThemePreference(theme) {
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}

function applyTheme(theme) {
  const finalTheme = theme === "dark" ? "dark" : "light";
  document.body.setAttribute("data-theme", finalTheme);
  if (themeSwitchEl) {
    themeSwitchEl.checked = finalTheme === "dark";
  }
}
function renderAssignments() {
  assignmentListEl.innerHTML = "";

  const filtered =
    currentAssignmentTab === "completed"
      ? assignments.filter((item) => item.completed)
      : assignments.filter((item) => isAssignmentLate(item));

  const sorted = [...filtered].sort((a, b) => {
    if (!a.dueAt && !b.dueAt) {
      return 0;
    }
    if (!a.dueAt) {
      return 1;
    }
    if (!b.dueAt) {
      return -1;
    }
    return new Date(a.dueAt) - new Date(b.dueAt);
  });

  if (sorted.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent =
      currentAssignmentTab === "completed"
        ? "No completed assignments yet."
        : "No late assignments right now.";
    assignmentListEl.appendChild(empty);
    return;
  }

  sorted.forEach((item) => {
    const card = document.createElement("article");
    card.className = "assignment-card";

    const title = document.createElement("h3");
    title.textContent = item.title;
    card.appendChild(title);

    const meta = document.createElement("p");
    meta.className = "assignment-meta";
    meta.textContent = `${item.courseName} | Due: ${formatDueDate(item.dueAt)}`;
    card.appendChild(meta);

    if (item.htmlUrl) {
      const link = document.createElement("a");
      link.className = "assignment-link";
      link.href = item.htmlUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Open in Canvas";
      card.appendChild(link);
    }

    const actions = document.createElement("div");
    actions.className = "assignment-actions";

    const completeBtn = document.createElement("button");
    completeBtn.type = "button";
    completeBtn.className = "mark-complete-btn";
    completeBtn.textContent = item.completed ? "Mark Active" : "Mark Completed";
    completeBtn.addEventListener("click", () => {
      setAssignmentCompleted(item.id, item.dueAt, !item.completed);
    });
    actions.appendChild(completeBtn);

    if (item.completed) {
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "remove-assignment-btn";
      removeBtn.textContent = "Remove";
      removeBtn.addEventListener("click", () => {
        removeAssignment(item.id, item.dueAt);
      });
      actions.appendChild(removeBtn);
    }

    card.appendChild(actions);

    assignmentListEl.appendChild(card);
  });
}

function formatDueDate(isoDate) {
  if (!isoDate) {
    return "No due date";
  }

  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return "No due date";
  }

  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

async function onCanvasSync(event) {
  event.preventDefault();

  const rawDomain = canvasDomainInput.value.trim();
  const token = canvasTokenInput.value.trim();

  if (!rawDomain || !token) {
    setCanvasStatus("Canvas domain and token are required.", true);
    return;
  }

  const domain = normalizeCanvasDomain(rawDomain);
  if (!domain) {
    setCanvasStatus("Enter a valid Canvas domain URL.", true);
    return;
  }

  setCanvasStatus("Syncing Canvas To-Do assignments...", false);
  saveCanvasDomain(domain);

  try {
    const todoItems = await fetchCanvasTodoItems(domain, token);
    const previousStatusById = new Map();
    assignments.forEach((item) => {
      previousStatusById.set(item.id, Boolean(item.completed));
    });

    assignments = todoItems.map((item) => {
      const assignment = item.assignment || {};
      const id = `${item.assignment_id || assignment.id || item.id || crypto.randomUUID()}`;
      return {
        id,
        title: assignment.name || item.assignment_name || item.title || "Untitled assignment",
        courseName: item.context_name || "Course",
        dueAt: assignment.due_at || item.todo_date || "",
        htmlUrl: item.html_url || assignment.html_url || "",
        completed: previousStatusById.get(id) || false,
      };
    });

    const unique = new Map();
    assignments.forEach((item) => {
      unique.set(`${item.id}|${item.dueAt}`, item);
    });
    assignments = [...unique.values()];

    saveAssignments();
    renderAssignments();
    renderSchedule();
    renderMiniCalendar();
    setCanvasStatus(`Synced ${assignments.length} assignment(s) from Canvas.`, false);
    canvasTokenInput.value = "";
  } catch (error) {
    if (error instanceof TypeError) {
      setCanvasStatus("Unable to reach the local proxy. Start this app with: node server.js", true);
      return;
    }

    const message = error && error.message ? error.message : "Canvas sync failed.";
    setCanvasStatus(message, true);
  }
}

function onClearAssignments() {
  assignments = [];
  saveAssignments();
  renderAssignments();
  renderSchedule();
  renderMiniCalendar();
  setCanvasStatus("Imported assignments cleared.", false);
}

async function onIcsImport(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const imported = parseIcsAssignments(text);
    if (imported.length === 0) {
      setCanvasStatus("No assignments found in this .ics file.", true);
      return;
    }

    const merged = new Map();
    assignments.forEach((item) => {
      merged.set(`${item.id}|${item.dueAt}`, item);
    });
    imported.forEach((item) => {
      merged.set(`${item.id}|${item.dueAt}`, item);
    });

    assignments = [...merged.values()];
    saveAssignments();
    renderAssignments();
    renderSchedule();
    renderMiniCalendar();
    setCanvasStatus(`Imported ${imported.length} item(s) from .ics file.`, false);
  } catch (error) {
    setCanvasStatus("Could not read .ics file. Please export again from Canvas and retry.", true);
  } finally {
    canvasIcsInput.value = "";
  }
}

async function fetchCanvasTodoItems(domain, token) {
  const response = await fetch("/api/canvas/todo", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ domain, token }),
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch (error) {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload && typeof payload.error === "string"
        ? payload.error
        : `Canvas sync failed with status ${response.status}.`;
    throw new Error(message);
  }

  if (!payload || !Array.isArray(payload.items)) {
    return [];
  }

  return payload.items;
}

function normalizeCanvasDomain(rawDomain) {
  try {
    const url = new URL(rawDomain);
    return `${url.protocol}//${url.host}`;
  } catch (error) {
    return "";
  }
}

function setCanvasStatus(message, isError) {
  canvasStatusEl.textContent = message;
  canvasStatusEl.classList.toggle("error", Boolean(isError));
}

function isAssignmentLate(item) {
  if (item.completed || !item.dueAt) {
    return false;
  }

  const dueDate = new Date(item.dueAt);
  if (Number.isNaN(dueDate.getTime())) {
    return false;
  }

  return dueDate.getTime() < Date.now();
}

function getDueThisWeekAssignmentsByDay(weekDates) {
  const monday = new Date(weekDates.Monday);
  monday.setHours(0, 0, 0, 0);
  const nextMonday = new Date(monday);
  nextMonday.setDate(monday.getDate() + 7);

  const byDay = {};
  DAY_ORDER.forEach((day) => {
    byDay[day] = [];
  });

  assignments.forEach((item) => {
    if (item.completed || !item.dueAt || isAssignmentLate(item)) {
      return;
    }

    const due = new Date(item.dueAt);
    if (Number.isNaN(due.getTime())) {
      return;
    }

    if (due < monday || due >= nextMonday) {
      return;
    }

    const dayName = DAY_ORDER[(due.getDay() + 6) % 7];
    byDay[dayName].push(item);
  });

  DAY_ORDER.forEach((day) => {
    byDay[day].sort((a, b) => {
      if (!a.dueAt && !b.dueAt) return 0;
      if (!a.dueAt) return 1;
      if (!b.dueAt) return -1;
      return new Date(a.dueAt) - new Date(b.dueAt);
    });
  });

  return byDay;
}

function setAssignmentCompleted(id, dueAt, completed) {
  assignments = assignments.map((entry) => {
    if (entry.id === id && entry.dueAt === dueAt) {
      return { ...entry, completed: Boolean(completed) };
    }
    return entry;
  });
  saveAssignments();
  renderAssignments();
  renderSchedule();
  renderMiniCalendar();
}

function removeAssignment(id, dueAt) {
  assignments = assignments.filter((entry) => !(entry.id === id && entry.dueAt === dueAt));
  saveAssignments();
  renderAssignments();
  renderSchedule();
  renderMiniCalendar();
}

function parseIcsAssignments(icsText) {
  if (!icsText || typeof icsText !== "string") {
    return [];
  }

  const unfoldedLines = icsText
    .replace(/\r\n/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");

  const items = [];
  let currentEvent = null;

  unfoldedLines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      return;
    }

    if (line === "BEGIN:VEVENT") {
      currentEvent = {};
      return;
    }

    if (line === "END:VEVENT") {
      if (currentEvent) {
        const id = currentEvent.UID || crypto.randomUUID();
        const title = currentEvent.SUMMARY || "Untitled assignment";
        const dueRaw = currentEvent.DUE || currentEvent.DTSTART || "";
        const dueAt = parseIcsDate(dueRaw);
        const courseName = currentEvent.CATEGORIES || "Canvas";
        const htmlUrl = currentEvent.URL || "";

        items.push({
          id,
          title,
          courseName,
          dueAt,
          htmlUrl,
          completed: false,
        });
      }
      currentEvent = null;
      return;
    }

    if (!currentEvent) {
      return;
    }

    const separatorIndex = line.indexOf(":");
    if (separatorIndex === -1) {
      return;
    }

    const keyPart = line.slice(0, separatorIndex);
    const value = line.slice(separatorIndex + 1).trim();
    const key = keyPart.split(";")[0];
    currentEvent[key] = value;
  });

  return items;
}

function parseIcsDate(value) {
  if (!value) {
    return "";
  }

  const utcMatch = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, m, d, hh, mm, ss] = utcMatch;
    return `${y}-${m}-${d}T${hh}:${mm}:${ss}Z`;
  }

  const localMatch = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (localMatch) {
    const [, y, m, d, hh, mm, ss] = localMatch;
    return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
  }

  const dayMatch = value.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dayMatch) {
    const [, y, m, d] = dayMatch;
    return `${y}-${m}-${d}T23:59:00`;
  }

  return "";
}

function getCurrentWeekDates() {
  const today = new Date();
  const monday = new Date(today);
  const dayIndex = (today.getDay() + 6) % 7;
  monday.setDate(today.getDate() - dayIndex);
  monday.setHours(0, 0, 0, 0);

  const dates = {};
  DAY_ORDER.forEach((day, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    dates[day] = date;
  });

  return dates;
}

function formatShortDate(date) {
  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}

function changeMiniCalendarMonth(step) {
  currentCalendarDate = new Date(
    currentCalendarDate.getFullYear(),
    currentCalendarDate.getMonth() + step,
    1
  );
  renderMiniCalendar();
}

function renderMiniCalendar() {
  if (!calendarMonthLabelEl || !miniCalendarGridEl) {
    return;
  }

  const year = currentCalendarDate.getFullYear();
  const month = currentCalendarDate.getMonth();
  calendarMonthLabelEl.textContent = currentCalendarDate.toLocaleDateString([], {
    month: "long",
    year: "numeric",
  });

  const firstDayOfMonth = new Date(year, month, 1);
  const startWeekday = firstDayOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();
  const today = new Date();

  miniCalendarGridEl.innerHTML = "";

  for (let i = 0; i < 42; i += 1) {
    const cell = document.createElement("div");
    cell.className = "mini-day";

    let dayNumber = 0;
    let cellMonth = month;
    let cellYear = year;

    if (i < startWeekday) {
      dayNumber = daysInPrevMonth - startWeekday + i + 1;
      cellMonth = month - 1;
      if (cellMonth < 0) {
        cellMonth = 11;
        cellYear = year - 1;
      }
      cell.classList.add("outside-month");
    } else if (i >= startWeekday + daysInMonth) {
      dayNumber = i - (startWeekday + daysInMonth) + 1;
      cellMonth = month + 1;
      if (cellMonth > 11) {
        cellMonth = 0;
        cellYear = year + 1;
      }
      cell.classList.add("outside-month");
    } else {
      dayNumber = i - startWeekday + 1;
    }

    const isToday =
      dayNumber === today.getDate() &&
      cellMonth === today.getMonth() &&
      cellYear === today.getFullYear();
    const cellDate = new Date(cellYear, cellMonth, dayNumber);
    const hasWork = hasWorkForDate(cellDate);

    if (hasWork) {
      cell.classList.add("has-work");
    }

    if (isToday) {
      cell.classList.add("today");
    }

    cell.textContent = `${dayNumber}`;
    miniCalendarGridEl.appendChild(cell);
  }
}

function hasWorkForDate(date) {
  const dayName = DAY_ORDER[(date.getDay() + 6) % 7];
  const hasClass = events.some((entry) => entry.day === dayName);
  if (hasClass) {
    return true;
  }

  return assignments.some((item) => {
    if (item.completed || !item.dueAt) {
      return false;
    }
    const due = new Date(item.dueAt);
    if (Number.isNaN(due.getTime())) {
      return false;
    }
    return (
      due.getFullYear() === date.getFullYear() &&
      due.getMonth() === date.getMonth() &&
      due.getDate() === date.getDate()
    );
  });
}

function requestNotificationPermission() {
  if (!("Notification" in window)) {
    alert("This browser does not support notifications.");
    return;
  }

  Notification.requestPermission().then((result) => {
    if (result === "granted") {
      alert("Notifications enabled.");
    }
  });
}

function startAlarmLoop() {
  if (alarmCheckHandle) {
    clearInterval(alarmCheckHandle);
  }

  checkAndTriggerAlarms();
  alarmCheckHandle = setInterval(checkAndTriggerAlarms, 5_000);
}

function checkAndTriggerAlarms() {
  const now = new Date();
  const jsDay = now.getDay();
  const dayName = DAY_ORDER[(jsDay + 6) % 7];

  cleanupEndedActiveAlarms(now);

  events.forEach((entry) => {
    if (entry.day !== dayName) {
      return;
    }

    const session = buildAlarmSession(entry, now);
    const shouldRing = now >= session.alarmTime && now < session.classEnd;

    if (!shouldRing) {
      return;
    }

    if (entry.silencedAlarmAt === session.alarmStamp) {
      return;
    }

    if (activeRingingAlarms.has(session.key)) {
      return;
    }

    triggerAlarm(entry, session);
    entry.lastAlarmAt = session.alarmStamp;
    saveEvents();
  });
}

function triggerAlarm(entry, session) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("Class Reminder", {
      body: `${entry.className} started alarm at ${entry.startTime}.`,
    });
  }

  playBeep();
  const intervalHandle = setInterval(playBeep, 1_500);
  activeRingingAlarms.set(session.key, {
    key: session.key,
    entryId: entry.id,
    className: entry.className,
    endTime: entry.endTime,
    alarmStamp: session.alarmStamp,
    classEndMs: session.classEnd.getTime(),
    intervalHandle,
  });
  renderActiveAlarms();
}

function stopAlarmsForEntry(entryId) {
  const matchingKeys = [];
  activeRingingAlarms.forEach((value, key) => {
    if (value.entryId === entryId) {
      matchingKeys.push(key);
    }
  });
  matchingKeys.forEach((key) => stopAlarmRingByKey(key));
}

function stopAlarmRingByKey(key, markSilenced = false) {
  const active = activeRingingAlarms.get(key);
  if (!active) {
    return;
  }

  clearInterval(active.intervalHandle);
  activeRingingAlarms.delete(key);

  if (markSilenced) {
    events = events.map((entry) => {
      if (entry.id === active.entryId) {
        return { ...entry, silencedAlarmAt: active.alarmStamp };
      }
      return entry;
    });
    saveEvents();
  }

  renderActiveAlarms();
}

function cleanupEndedActiveAlarms(now) {
  const keysToStop = [];
  activeRingingAlarms.forEach((active, key) => {
    if (now.getTime() >= active.classEndMs) {
      keysToStop.push(key);
    }
  });
  keysToStop.forEach((key) => stopAlarmRingByKey(key));
}

function buildAlarmSession(entry, now) {
  const [startHour, startMinute] = entry.startTime.split(":").map(Number);
  const [endHour, endMinute] = entry.endTime.split(":").map(Number);
  const classStart = new Date(now);
  classStart.setHours(startHour, startMinute, 0, 0);
  const classEnd = new Date(now);
  classEnd.setHours(endHour, endMinute, 0, 0);
  const alarmTime = new Date(classStart.getTime() - entry.alarmOffset * 60_000);
  const alarmStamp = classStart.toISOString().slice(0, 16);
  const key = `${entry.id}|${alarmStamp}`;

  return { classStart, classEnd, alarmTime, alarmStamp, key };
}

function renderActiveAlarms() {
  if (!activeAlarmsListEl) {
    return;
  }

  activeAlarmsListEl.innerHTML = "";

  if (activeRingingAlarms.size === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No active alarms right now.";
    activeAlarmsListEl.appendChild(empty);
    return;
  }

  activeRingingAlarms.forEach((active, key) => {
    const item = document.createElement("article");
    item.className = "alarm-item";

    const text = document.createElement("p");
    text.textContent = `${active.className} ringing until ${active.endTime}`;
    item.appendChild(text);

    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.className = "alarm-stop-btn";
    stopBtn.textContent = "Turn Off";
    stopBtn.addEventListener("click", () => {
      stopAlarmRingByKey(key, true);
    });
    item.appendChild(stopBtn);

    activeAlarmsListEl.appendChild(item);
  });
}

function playBeep() {
  if (!audioContextRef) {
    audioContextRef = new (window.AudioContext || window.webkitAudioContext)();
  }

  if (audioContextRef.state === "suspended") {
    audioContextRef.resume();
  }

  const oscillator = audioContextRef.createOscillator();
  const gainNode = audioContextRef.createGain();

  oscillator.type = "sine";
  oscillator.frequency.value = 880;
  gainNode.gain.value = 0.12;

  oscillator.connect(gainNode);
  gainNode.connect(audioContextRef.destination);

  oscillator.start();
  oscillator.stop(audioContextRef.currentTime + 0.3);
}
