const STORAGE_KEY = "school-planner-events-v1";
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

let selectedColor = COLOR_OPTIONS[0].hex;
let events = loadEvents();
let alarmCheckHandle = null;

init();

function init() {
  renderPalette();
  renderSchedule();
  startAlarmLoop();

  form.addEventListener("submit", onSubmit);
  enableAlertsBtn.addEventListener("click", requestNotificationPermission);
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
  };

  events.push(newEvent);
  saveEvents();
  renderSchedule();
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

  DAY_ORDER.forEach((day) => {
    const block = document.createElement("section");
    block.className = "day-block";

    const heading = document.createElement("h3");
    heading.textContent = day;
    block.appendChild(heading);

    const dayEvents = events
      .filter((item) => item.day === day)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    if (dayEvents.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No classes yet.";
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
        events = events.filter((item) => item.id !== entry.id);
        saveEvents();
        renderSchedule();
      });

      block.appendChild(node);
    });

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
  alarmCheckHandle = setInterval(checkAndTriggerAlarms, 30_000);
}

function checkAndTriggerAlarms() {
  const now = new Date();
  const jsDay = now.getDay();
  const dayName = DAY_ORDER[(jsDay + 6) % 7];

  events.forEach((entry) => {
    if (entry.day !== dayName) {
      return;
    }

    const [hours, minutes] = entry.startTime.split(":").map(Number);
    const classStart = new Date(now);
    classStart.setHours(hours, minutes, 0, 0);

    const alarmTime = new Date(classStart.getTime() - entry.alarmOffset * 60_000);
    const isWithinWindow = now >= alarmTime && now < new Date(alarmTime.getTime() + 30_000);

    if (!isWithinWindow) {
      return;
    }

    const alarmStamp = alarmTime.toISOString().slice(0, 16);
    if (entry.lastAlarmAt === alarmStamp) {
      return;
    }

    triggerAlarm(entry);
    entry.lastAlarmAt = alarmStamp;
    saveEvents();
  });
}

function triggerAlarm(entry) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("Class Reminder", {
      body: `${entry.className} starts at ${entry.startTime}.`,
    });
  }

  playBeep();
  alert(`Reminder: ${entry.className} starts at ${entry.startTime}.`);
}

function playBeep() {
  const audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const oscillator = audioContext.createOscillator();
  const gainNode = audioContext.createGain();

  oscillator.type = "sine";
  oscillator.frequency.value = 880;
  gainNode.gain.value = 0.12;

  oscillator.connect(gainNode);
  gainNode.connect(audioContext.destination);

  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.3);
}
