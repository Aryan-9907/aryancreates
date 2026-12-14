/* ==========================================================================
   DAYMARK — PLANNER LOGIC
   A small, local-first planner. No dependencies, no network calls, no account.
   Everything lives in localStorage under one key.

   Sections:
   1.  Constants and tiny helpers
   2.  Preferences, theme and sound
   3.  State and storage
   4.  Shared renderers
   5.  Today
   6.  Plan
   7.  Calendar
   8.  Rituals
   9.  Pages
   10. Task editor
   11. Data dialog, toast and undo
   12. Events
   13. Boot
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. Constants and tiny helpers
     ------------------------------------------------------------------------ */

  const STORAGE_KEY = "daymark.v1";
  const PREFS_KEY = "daymark.prefs";
  const VIEWS = ["today", "plan", "calendar", "rituals", "pages"];
  const AREA_LABELS = { work: "Work", home: "Home", health: "Health", self: "Self" };
  const AREAS = Object.keys(AREA_LABELS);

  const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DAY_INITIAL = ["S", "M", "T", "W", "T", "F", "S"];
  const MONTH_LONG = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const HABIT_SUGGESTIONS = [
    "Move for 20 minutes",
    "Read ten pages",
    "Tidy for ten minutes",
    "Lights out by 11"
  ];

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.prototype.slice.call((root || document).querySelectorAll(selector));

  const pad2 = (value) => String(value).padStart(2, "0");

  /** A local-date ISO key (YYYY-MM-DD), never shifted by timezone. */
  function iso(date) {
    return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
  }

  function parseISO(key) {
    const parts = String(key).split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function addDays(date, amount) {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    next.setDate(next.getDate() + amount);
    return next;
  }

  /** Monday-first week start. */
  function startOfWeek(date) {
    return addDays(date, -((date.getDay() + 6) % 7));
  }

  function firstOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  const todayKey = () => iso(new Date());

  function longDate(date) {
    return DAY_LONG[date.getDay()] + ", " + date.getDate() + " " + MONTH_LONG[date.getMonth()];
  }

  function fullDate(date) {
    return DAY_LONG[date.getDay()] + " · " + date.getDate() + " " + MONTH_LONG[date.getMonth()] + " " + date.getFullYear();
  }

  function shortDate(date) {
    return DAY_SHORT[date.getDay()] + " " + date.getDate();
  }

  function formatTime(value) {
    if (!value) return "";
    const bits = value.split(":");
    const hours = Number(bits[0]);
    const minutes = Number(bits[1]);
    if (Number.isNaN(hours) || Number.isNaN(minutes)) return value;
    const suffix = hours >= 12 ? "pm" : "am";
    return (hours % 12 || 12) + ":" + pad2(minutes) + " " + suffix;
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function wordCount(text) {
    const trimmed = String(text || "").trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }

  function isFuture(key) {
    return key > todayKey();
  }

  /* ------------------------------------------------------------------------
     2. Preferences, theme and sound
     ------------------------------------------------------------------------ */

  /* A tiny pencil for the edit affordance, drawn rather than typed. */
  const PENCIL_ICON =
    '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<path d="M10.9 2.2 13.8 5.1 5.6 13.3 2.2 13.8 2.7 10.4z"/>' +
      '<path d="M9.4 3.7 12.3 6.6"/>' +
    "</svg>";

  function readPrefs() {
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const fallback = { theme: prefersDark ? "dark" : "light", sound: true };

    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      return {
        theme: raw.theme === "dark" || raw.theme === "light" ? raw.theme : fallback.theme,
        sound: raw.sound !== false
      };
    } catch (error) {
      return fallback;
    }
  }

  const prefs = readPrefs();

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (error) {
      /* Preferences simply fall back to this session. */
    }
  }

  function applyTheme(theme, animate) {
    document.documentElement.dataset.theme = theme;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#171310" : "#f2e9d9");

    const button = $("#theme-btn");
    if (button) {
      const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
      button.setAttribute("aria-label", label);
      button.title = theme === "dark" ? "Light mode" : "Dark mode";
    }

    if (animate) {
      const root = document.documentElement;
      root.classList.add("is-theming");
      window.setTimeout(function () { root.classList.remove("is-theming"); }, 380);
    }
  }

  function applySound() {
    document.documentElement.dataset.sound = prefs.sound ? "on" : "off";

    const button = $("#sound-btn");
    if (button) {
      const label = prefs.sound ? "Turn sounds off" : "Turn sounds on";
      button.setAttribute("aria-label", label);
      button.title = prefs.sound ? "Sounds on" : "Sounds off";
    }
  }

  /*
     Synthesised, deliberately small sounds. No files, no network, no autoplay:
     the AudioContext is only created after a real press.
  */
  const sound = {
    ctx: null,

    ensure: function () {
      if (!this.ctx) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return null;
        try {
          this.ctx = new AudioCtor();
        } catch (error) {
          return null;
        }
      }

      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(function () {});
      }

      return this.ctx;
    },

    tone: function (frequency, duration, type, volume, delay, endFrequency) {
      const ctx = this.ctx;
      if (!ctx) return;

      const start = ctx.currentTime + (delay || 0);
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();

      oscillator.type = type || "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      if (endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, endFrequency), start + duration);
      }

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.03);
    },

    /* A short paper swish for navigation. */
    swish: function (duration, volume) {
      const ctx = this.ctx;
      if (!ctx) return;

      const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      for (let index = 0; index < length; index += 1) {
        data[index] = (Math.random() * 2 - 1) * (1 - index / length);
      }

      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      source.buffer = buffer;
      filter.type = "bandpass";
      filter.frequency.value = 1500;
      filter.Q.value = 0.7;
      gain.gain.value = volume;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    },

    play: function (kind) {
      if (!prefs.sound) return;
      if (!this.ensure()) return;

      switch (kind) {
        case "nav":
          this.swish(0.06, 0.016);
          this.tone(300, 0.05, "sine", 0.018);
          break;
        case "add":
          this.tone(660, 0.09, "sine", 0.045);
          this.tone(990, 0.11, "sine", 0.032, 0.055);
          break;
        case "toggle":
          this.tone(520, 0.06, "triangle", 0.04);
          this.tone(780, 0.09, "triangle", 0.03, 0.05);
          break;
        case "remove":
          this.tone(300, 0.12, "triangle", 0.045, 0, 150);
          break;
        case "switch":
          this.tone(440, 0.07, "sine", 0.035);
          this.tone(660, 0.09, "sine", 0.028, 0.05);
          break;
        case "undo":
          this.tone(780, 0.07, "sine", 0.035);
          this.tone(520, 0.1, "sine", 0.03, 0.06);
          break;
        case "error":
          this.tone(220, 0.14, "sawtooth", 0.03, 0, 180);
          break;
        default:
          this.tone(520, 0.045, "sine", 0.03, 0, 440);
          break;
      }
    }
  };

  function toggleTheme() {
    prefs.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    savePrefs();
    sound.play("switch");
    applyTheme(prefs.theme, true);
  }

  function toggleSound() {
    prefs.sound = !prefs.sound;
    savePrefs();
    applySound();

    /* Play the confirmation only after turning sound back on. */
    if (prefs.sound) sound.play("switch");
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /* ------------------------------------------------------------------------
     3. State and storage
     ------------------------------------------------------------------------ */

  let state = blankState();

  const ui = {
    view: "today",
    selected: todayKey(),
    calMonth: firstOfMonth(new Date()),
    noteId: null,
    loadedNoteId: null,
    pagesEditing: false,
    editingTaskId: null,
    percentShown: 0,
    resetArmed: false,
    resetTimer: null,
    saveTimer: null,
    noteListTimer: null,
    toastTimer: null,
    undo: null
  };

  function blankState() {
    return {
      version: 1,
      intention: "",
      keptLine: "",
      tasks: [],
      habits: [],
      notes: []
    };
  }

  function normalize(raw) {
    const clean = blankState();
    if (!raw || typeof raw !== "object") return clean;

    if (typeof raw.intention === "string") clean.intention = raw.intention.slice(0, 120);
    if (typeof raw.keptLine === "string") clean.keptLine = raw.keptLine.slice(0, 220);

    if (Array.isArray(raw.tasks)) {
      clean.tasks = raw.tasks
        .filter(function (task) {
          return task && typeof task.title === "string" && typeof task.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(task.date);
        })
        .map(function (task) {
          return {
            id: typeof task.id === "string" ? task.id : uid(),
            title: task.title.slice(0, 140),
            date: task.date,
            time: typeof task.time === "string" && /^\d{2}:\d{2}$/.test(task.time) ? task.time : "",
            area: AREAS.indexOf(task.area) >= 0 ? task.area : "",
            done: Boolean(task.done),
            createdAt: typeof task.createdAt === "number" ? task.createdAt : Date.now()
          };
        });
    }

    if (Array.isArray(raw.habits)) {
      clean.habits = raw.habits
        .filter(function (habit) {
          return habit && typeof habit.name === "string";
        })
        .map(function (habit) {
          const days = {};
          if (habit.days && typeof habit.days === "object") {
            Object.keys(habit.days).forEach(function (key) {
              if (/^\d{4}-\d{2}-\d{2}$/.test(key) && habit.days[key]) days[key] = true;
            });
          }
          return {
            id: typeof habit.id === "string" ? habit.id : uid(),
            name: habit.name.slice(0, 48),
            days: days,
            createdAt: typeof habit.createdAt === "number" ? habit.createdAt : Date.now()
          };
        });
    }

    if (Array.isArray(raw.notes)) {
      clean.notes = raw.notes
        .filter(function (note) {
          return note && typeof note.body === "string";
        })
        .map(function (note) {
          return {
            id: typeof note.id === "string" ? note.id : uid(),
            title: typeof note.title === "string" ? note.title.slice(0, 80) : "",
            body: note.body.slice(0, 20000),
            updatedAt: typeof note.updatedAt === "number" ? note.updatedAt : Date.now()
          };
        })
        .sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    }

    return clean;
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return blankState();
      return normalize(JSON.parse(saved));
    } catch (error) {
      return blankState();
    }
  }

  function setSaveState(saving) {
    $$("[data-save]").forEach(function (element) {
      element.classList.toggle("is-saving", saving);
      element.textContent = saving ? "saving…" : "saved in this page";
    });

    const status = $("#note-status");
    if (status) {
      status.classList.toggle("is-saving", saving);
      status.textContent = saving ? "saving…" : "saved";
    }
  }

  function save() {
    setSaveState(true);
    window.clearTimeout(ui.saveTimer);
    ui.saveTimer = window.setTimeout(function () {
      writeStorage();
    }, 180);
  }

  function saveNow() {
    window.clearTimeout(ui.saveTimer);
    writeStorage();
  }

  function writeStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setSaveState(false);
    } catch (error) {
      setSaveState(false);
      showToast("Could not save. Your browser storage may be full.");
    }
  }

  /* ------------------------------------------------------------------------
     4. Shared renderers
     ------------------------------------------------------------------------ */

  function sortedTasks(list) {
    return list.slice().sort(function (a, b) {
      const timeA = a.time || "99:99";
      const timeB = b.time || "99:99";
      if (timeA !== timeB) return timeA < timeB ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
  }

  function openTasksOn(key) {
    return state.tasks.filter(function (task) {
      return task.date === key && !task.done;
    });
  }

  function escapeTitle(title) {
    return escapeHTML(title || "Untitled page");
  }

  function emptyState(html) {
    return '<li class="empty-state">' + html + "</li>";
  }

  function taskRow(task, options) {
    const opts = options || {};
    const meta = [];

    if (task.area) {
      meta.push('<span class="area-tag" data-area="' + task.area + '">' + AREA_LABELS[task.area] + "</span>");
    }
    if (task.time) {
      meta.push('<span class="task-time">' + formatTime(task.time) + "</span>");
    }
    if (opts.carried) {
      meta.push("<span>from " + shortDate(parseISO(task.date)) + "</span>");
    }

    const carry = opts.carried
      ? '<button class="carry-btn" type="button" data-action="move-task" data-id="' + task.id + '">Bring to this day</button>'
      : "";

    return (
      '<li class="task' + (task.done ? " is-done" : "") + '" data-task-row="' + task.id + '">' +
        '<button class="check" type="button" role="checkbox" aria-checked="' + (task.done ? "true" : "false") +
          '" aria-label="Mark ' + escapeHTML(task.title) + ' as ' + (task.done ? "not done" : "done") +
          '" data-action="toggle-task" data-id="' + task.id + '">' +
          '<svg viewBox="0 0 12 10" aria-hidden="true"><path d="M1 5.2 4.4 8.6 11 1.5"/></svg>' +
        "</button>" +
        '<div class="task-copy">' +
          '<p class="task-title">' + escapeHTML(task.title) + "</p>" +
          (meta.length ? '<p class="task-meta">' + meta.join("") + "</p>" : "") +
          carry +
        "</div>" +
        '<span class="task-actions">' +
          '<button class="row-btn task-edit" type="button" aria-label="Edit ' + escapeHTML(task.title) +
            '" data-action="edit-task" data-id="' + task.id + '">' + PENCIL_ICON + "</button>" +
          '<button class="task-del" type="button" aria-label="Delete ' + escapeHTML(task.title) +
            '" data-action="delete-task" data-id="' + task.id + '">×</button>' +
        "</span>" +
      "</li>"
    );
  }

  function horizonRow(task) {
    return (
      '<button class="horizon-item" type="button" data-action="open-day" data-date="' + task.date + '">' +
        '<span class="date-chip">' + shortDate(parseISO(task.date)) + "</span>" +
        '<span class="horizon-title">' + escapeHTML(task.title) + "</span>" +
      "</button>"
    );
  }

  function renderWeekStrip(container, options) {
    if (!container) return;

    const start = startOfWeek(parseISO(options.date));
    const mode = options.mode;
    const today = todayKey();
    const cells = [];

    for (let index = 0; index < 7; index += 1) {
      const day = addDays(start, index);
      const key = iso(day);
      const count = openTasksOn(key).length;
      const classes = ["week-day"];

      if (key === today) classes.push("is-today");
      if (mode === "plan" && key === ui.selected) classes.push("is-selected");

      cells.push(
        '<button class="' + classes.join(" ") + '" type="button" data-action="week-day" data-date="' + key +
          '" data-mode="' + mode + '" aria-label="' + longDate(day) + ", " + count + " open task" + (count === 1 ? "" : "s") + '">' +
          '<span class="wd-name">' + DAY_SHORT[day.getDay()] + "</span>" +
          '<span class="wd-num">' + day.getDate() + "</span>" +
          '<span class="wd-count">' + (count ? count + " open" : "—") + "</span>" +
        "</button>"
      );
    }

    container.innerHTML = cells.join("");
  }

  function habitWeekCount(habit, start) {
    let count = 0;
    for (let index = 0; index < 7; index += 1) {
      if (habit.days[iso(addDays(start, index))]) count += 1;
    }
    return count;
  }

  function habitStreak(habit) {
    let cursor = new Date();
    if (!habit.days[iso(cursor)]) cursor = addDays(cursor, -1);

    let streak = 0;
    while (habit.days[iso(cursor)]) {
      streak += 1;
      cursor = addDays(cursor, -1);
      if (streak > 3650) break;
    }
    return streak;
  }

  function ritualRow(habit) {
    const today = todayKey();
    const weekStart = startOfWeek(new Date());
    const doneToday = Boolean(habit.days[today]);
    const streak = habitStreak(habit);
    const week = habitWeekCount(habit, weekStart);

    return (
      '<li class="ritual-row" data-habit-row="' + habit.id + '">' +
        '<button class="ritual-toggle" type="button" role="checkbox" aria-checked="' + (doneToday ? "true" : "false") +
          '" aria-label="Mark ' + escapeHTML(habit.name) + ' for today" data-action="toggle-habit" data-id="' + habit.id +
          '" data-date="' + today + '">' +
          '<svg viewBox="0 0 12 10" aria-hidden="true"><path d="M1 5.2 4.4 8.6 11 1.5"/></svg>' +
        "</button>" +
        '<span class="ritual-copy">' +
          '<span class="ritual-name">' + escapeHTML(habit.name) + "</span>" +
          '<span class="ritual-meta">' + (streak ? streak + " day streak" : "no streak yet") + " · " + week + "/7 this week</span>" +
        "</span>" +
        '<span class="ritual-end">' +
          '<span class="ritual-count">' + (doneToday ? "kept" : "—") + "</span>" +
          '<button class="row-btn" type="button" aria-label="Rename ' + escapeHTML(habit.name) +
            '" data-action="edit-habit" data-id="' + habit.id + '">' + PENCIL_ICON + "</button>" +
          '<button class="task-del" type="button" aria-label="Delete ' + escapeHTML(habit.name) +
            '" data-action="delete-habit" data-id="' + habit.id + '">×</button>' +
        "</span>" +
      "</li>"
    );
  }

  function renderBar() {
    const now = new Date();
    $("#bar-weekday").textContent = DAY_LONG[now.getDay()];
    $("#bar-date").textContent = now.getDate() + " " + MONTH_LONG[now.getMonth()] + " " + now.getFullYear();
    $("#bar-clock").textContent = pad2(now.getHours()) + ":" + pad2(now.getMinutes());
  }

  /* ------------------------------------------------------------------------
     5. Today
     ------------------------------------------------------------------------ */

  /* Count the percentage up rather than snapping, unless motion is reduced. */
  function animatePercent(target) {
    const element = $("#ring-percent");
    if (!element) return;

    if (prefersReducedMotion() || typeof window.requestAnimationFrame !== "function") {
      element.textContent = target + "%";
      ui.percentShown = target;
      return;
    }

    const from = ui.percentShown;
    if (from === target) {
      element.textContent = target + "%";
      return;
    }

    const started = performance.now();
    const duration = 420;

    function frame(now) {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = Math.round(from + (target - from) * eased) + "%";
      if (progress < 1) {
        window.requestAnimationFrame(frame);
      } else {
        ui.percentShown = target;
      }
    }

    window.requestAnimationFrame(frame);
  }

  function renderToday() {
    const now = new Date();
    const today = todayKey();
    const hour = now.getHours();
    const greeting = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";

    $("#today-eyebrow").textContent = fullDate(now);
    $("#greeting").innerHTML = "Good <em>" + greeting + "</em>.";

    const intention = $("#intention");
    if (document.activeElement !== intention) intention.value = state.intention;

    renderWeekStrip($("#today-week"), { date: today, mode: "today" });

    /* Today's tasks */
    const tasks = sortedTasks(state.tasks.filter(function (task) { return task.date === today; }));
    const open = tasks.filter(function (task) { return !task.done; });
    $("#today-task-count").textContent = open.length + " open";
    $("#today-tasks").innerHTML = tasks.length
      ? tasks.map(function (task) { return taskRow(task); }).join("")
      : emptyState("Nothing written yet. The page is yours.");

    /* Today's rituals */
    const ritualsDone = state.habits.filter(function (habit) { return habit.days[today]; }).length;
    $("#today-rituals").innerHTML = state.habits.length
      ? state.habits.map(ritualRow).join("")
      : emptyState('No rituals yet. <a href="#rituals">Name one small thing →</a>');

    /* The next seven days */
    const horizonEnd = iso(addDays(now, 7));
    const horizon = state.tasks
      .filter(function (task) { return !task.done && task.date > today && task.date <= horizonEnd; })
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return (a.time || "99:99") < (b.time || "99:99") ? -1 : 1;
      })
      .slice(0, 5);

    $("#horizon-list").innerHTML = horizon.length
      ? horizon.map(horizonRow).join("")
      : emptyState("Nothing on the horizon. Keep it clear, or plan ahead.");

    /* The kept line */
    const kept = $("#kept-line");
    if (document.activeElement !== kept) kept.value = state.keptLine;

    /* Progress ring */
    const total = tasks.length + state.habits.length;
    const done = tasks.filter(function (task) { return task.done; }).length + ritualsDone;
    const percent = total ? Math.round((done / total) * 100) : 0;
    const circumference = 2 * Math.PI * 51;
    const ring = $("#ring-progress");

    ring.style.strokeDasharray = String(circumference);
    ring.style.strokeDashoffset = String(circumference - (circumference * percent) / 100);

    animatePercent(percent);
    $("#legend-tasks").textContent = tasks.filter(function (task) { return task.done; }).length + " of " + tasks.length + " tasks";
    $("#legend-rituals").textContent = ritualsDone + " of " + state.habits.length + " rituals";

    if (!total) {
      $("#score-detail").textContent = "A fresh page.";
    } else if (done === total) {
      $("#score-detail").textContent = "Everything kept.";
    } else {
      const left = total - done;
      $("#score-detail").textContent = left + (left === 1 ? " thing" : " things") + " left.";
    }
  }

  /* ------------------------------------------------------------------------
     6. Plan
     ------------------------------------------------------------------------ */

  function renderPlan() {
    const selected = parseISO(ui.selected);
    const tasks = sortedTasks(state.tasks.filter(function (task) { return task.date === ui.selected; }));
    const open = tasks.filter(function (task) { return !task.done; });
    const done = tasks.filter(function (task) { return task.done; });

    $("#plan-eyebrow").textContent = "The plan · " + selected.getFullYear();
    $("#plan-title").innerHTML = DAY_LONG[selected.getDay()] + ', <em>' + selected.getDate() + " " + MONTH_LONG[selected.getMonth()] + "</em>";

    renderWeekStrip($("#plan-week"), { date: ui.selected, mode: "plan" });

    $("#plan-count").textContent = open.length + " open";
    $("#plan-tasks").innerHTML = open.length
      ? open.map(function (task) { return taskRow(task); }).join("")
      : emptyState("A clear page. Add the first thing.");

    $("#done-section").hidden = done.length === 0;
    $("#plan-done").innerHTML = done.map(function (task) { return taskRow(task); }).join("");

    /* Anything unfinished from the last fourteen days. */
    const windowStart = iso(addDays(selected, -14));
    const carried = state.tasks
      .filter(function (task) {
        return !task.done && task.date < ui.selected && task.date >= windowStart;
      })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });

    $("#carried-section").hidden = carried.length === 0;
    $("#carried-list").innerHTML = carried.map(function (task) {
      return taskRow(task, { carried: true });
    }).join("");

    /* The seven days after the selected day. */
    const end = iso(addDays(selected, 7));
    const upcoming = state.tasks
      .filter(function (task) { return !task.done && task.date > ui.selected && task.date <= end; })
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return (a.time || "99:99") < (b.time || "99:99") ? -1 : 1;
      })
      .slice(0, 6);

    $("#plan-next").innerHTML = upcoming.length
      ? upcoming.map(horizonRow).join("")
      : emptyState("Nothing planned past this page.");
  }

  /* ------------------------------------------------------------------------
     7. Calendar
     ------------------------------------------------------------------------ */

  function renderCalendar() {
    const year = ui.calMonth.getFullYear();
    const month = ui.calMonth.getMonth();
    const first = new Date(year, month, 1);
    const gridStart = startOfWeek(first);
    const today = todayKey();

    $("#cal-label").textContent = MONTH_LONG[month] + " " + year;

    const cells = [];
    for (let index = 0; index < 42; index += 1) {
      const day = addDays(gridStart, index);
      const key = iso(day);
      const tasks = state.tasks.filter(function (task) { return task.date === key && !task.done; });
      const count = tasks.length;
      const classes = ["cal-cell"];

      if (day.getMonth() !== month) classes.push("is-outside");
      if (key === today) classes.push("is-today");
      if (key === ui.selected) classes.push("is-selected");

      const preview = tasks.slice(0, 2).map(function (task) {
        return "<span>" + escapeHTML(task.title) + "</span>";
      }).join("");

      const more = count > 2 ? '<span class="cal-more">+' + (count - 2) + " more</span>" : "";

      cells.push(
        '<button class="' + classes.join(" ") + '" type="button" data-action="cal-day" data-date="' + key +
          '" aria-pressed="' + (key === ui.selected ? "true" : "false") +
          '" aria-label="' + longDate(day) + ", " + count + " open task" + (count === 1 ? "" : "s") + '">' +
          '<span class="cal-num">' + day.getDate() + "</span>" +
          '<span class="cal-events">' + preview + "</span>" +
          more +
        "</button>"
      );
    }

    $("#cal-grid").innerHTML = cells.join("");

    const selected = parseISO(ui.selected);
    const dayTasks = sortedTasks(state.tasks.filter(function (task) { return task.date === ui.selected; }));
    $("#cal-day-title").textContent = longDate(selected);
    $("#cal-day-tasks").innerHTML = dayTasks.length
      ? dayTasks.map(function (task) { return taskRow(task); }).join("")
      : emptyState("No lines for this day.");
  }

  /* ------------------------------------------------------------------------
     8. Rituals
     ------------------------------------------------------------------------ */

  function renderRituals() {
    const weekStart = startOfWeek(new Date());
    const weekEnd = addDays(weekStart, 6);
    const today = todayKey();

    $("#ritual-range").textContent =
      weekStart.getDate() + " " + MONTH_SHORT[weekStart.getMonth()] + " – " +
      weekEnd.getDate() + " " + MONTH_SHORT[weekEnd.getMonth()];

    if (!state.habits.length) {
      $("#habit-table").innerHTML =
        '<div class="empty-state">No rituals yet. Start smaller than you think you should.' +
          '<div class="suggestions">' +
            HABIT_SUGGESTIONS.map(function (name) {
              return '<button class="suggestion" type="button" data-action="suggest-habit" data-name="' + escapeHTML(name) + '">' +
                escapeHTML(name) + "</button>";
            }).join("") +
          "</div>" +
        "</div>";
      return;
    }

    $("#habit-table").innerHTML = state.habits.map(function (habit) {
      const days = [];

      for (let index = 0; index < 7; index += 1) {
        const day = addDays(weekStart, index);
        const key = iso(day);
        const checked = Boolean(habit.days[key]);
        const classes = ["habit-day"];

        if (key === today) classes.push("is-today");

        days.push(
          '<button class="' + classes.join(" ") + '" type="button" aria-pressed="' + (checked ? "true" : "false") +
            '" aria-label="Mark ' + escapeHTML(habit.name) + " on " + longDate(day) + '"' +
            ' data-action="toggle-habit" data-id="' + habit.id + '" data-date="' + key + '"' +
            (isFuture(key) ? " disabled" : "") + ">" +
            '<span class="hd-letter">' + DAY_INITIAL[day.getDay()] + "</span>" +
            '<span class="hd-num">' + day.getDate() + "</span>" +
          "</button>"
        );
      }

      const streak = habitStreak(habit);
      const week = habitWeekCount(habit, weekStart);

      return (
        '<div class="ritual-table-row" data-habit-row="' + habit.id + '">' +
          '<div class="habit-copy">' +
            '<p class="habit-name">' + escapeHTML(habit.name) + "</p>" +
            '<p class="habit-meta">' + (streak ? streak + " day streak" : "no streak yet") + " · " + week + "/7 this week</p>" +
          "</div>" +
          '<div class="habit-days">' + days.join("") + "</div>" +
          '<div class="habit-actions">' +
            '<button class="row-btn" type="button" aria-label="Rename ' + escapeHTML(habit.name) +
              '" data-action="edit-habit" data-id="' + habit.id + '">' + PENCIL_ICON + "</button>" +
            '<button class="habit-delete" type="button" aria-label="Delete ' + escapeHTML(habit.name) +
              '" data-action="delete-habit" data-id="' + habit.id + '">×</button>' +
          "</div>" +
        "</div>"
      );
    }).join("");
  }

  /* ------------------------------------------------------------------------
     9. Pages
     ------------------------------------------------------------------------ */

  function sortedNotes() {
    return state.notes.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; });
  }

  function noteItem(note, index) {
    const title = note.title.trim() || "Untitled page";
    const words = wordCount(note.body);
    const date = new Date(note.updatedAt);
    const snippet = note.body.replace(/\s+/g, " ").trim().slice(0, 110);
    const active = note.id === ui.noteId ? " is-active" : "";

    return (
      "<li>" +
        '<button class="note-item' + active + '" type="button" data-action="open-note" data-id="' + note.id + '">' +
          '<span class="note-index">' + pad2(index + 1) + "</span>" +
          '<span class="note-item-body">' +
            '<span class="note-item-title">' + escapeTitle(title) + "</span>" +
            '<span class="note-item-meta">' + date.getDate() + " " + MONTH_SHORT[date.getMonth()] + " · " +
              words + " word" + (words === 1 ? "" : "s") + "</span>" +
            '<span class="note-item-snippet">' + (snippet ? escapeHTML(snippet) : "Empty page") + "</span>" +
          "</span>" +
        "</button>" +
      "</li>"
    );
  }

  function renderNotesList() {
    const notes = sortedNotes();
    $("#notes-count").textContent = String(notes.length);
    $("#notes-list").innerHTML = notes.map(noteItem).join("");
  }

  function renderPages() {
    const notes = sortedNotes();
    const wrap = $("#pages-wrap");

    wrap.classList.toggle("is-empty", notes.length === 0);
    wrap.classList.toggle("is-editing", ui.pagesEditing);

    $("#notes-count").textContent = String(notes.length);

    if (!notes.length) {
      $("#note-editor").hidden = true;
      $("#pages-empty").hidden = false;
      $("#notes-list").innerHTML = "";
      ui.noteId = null;
      ui.loadedNoteId = null;
      return;
    }

    $("#pages-empty").hidden = true;
    $("#note-editor").hidden = false;

    if (!notes.some(function (note) { return note.id === ui.noteId; })) {
      ui.noteId = notes[0].id;
    }

    renderNotesList();

    const note = state.notes.find(function (entry) { return entry.id === ui.noteId; });
    if (!note) return;

    const title = $("#note-title");
    const body = $("#note-body");

    /* When the open page changes, always overwrite the fields — even if one
       of them still has focus — so an undo or delete can never leave the
       previous page's title in the editor. */
    if (ui.loadedNoteId !== note.id) {
      title.value = note.title;
      body.value = note.body;
      ui.loadedNoteId = note.id;
    } else {
      if (document.activeElement !== title) title.value = note.title;
      if (document.activeElement !== body) body.value = note.body;
    }

    const words = wordCount(note.body);
    $("#note-count").textContent = words + " word" + (words === 1 ? "" : "s");
  }

  /* ------------------------------------------------------------------------
     10. Task editor and ritual renaming
     ------------------------------------------------------------------------ */

  function openTaskEditor(id) {
    const task = state.tasks.find(function (entry) { return entry.id === id; });
    if (!task) return;

    ui.editingTaskId = id;
    $("#edit-task-title").value = task.title;
    $("#edit-task-date").value = task.date;
    $("#edit-task-time").value = task.time;
    $("#edit-task-area").value = task.area;
    $("#task-edit-msg").textContent = "";

    const dialog = $("#task-dialog");
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }

    window.requestAnimationFrame(function () {
      const input = $("#edit-task-title");
      if (input) {
        input.focus();
        input.select();
      }
    });
  }

  function closeTaskEditor() {
    const dialog = $("#task-dialog");
    if (dialog.open) dialog.close();
    ui.editingTaskId = null;
  }

  function saveTaskEdit(event) {
    event.preventDefault();

    const task = state.tasks.find(function (entry) { return entry.id === ui.editingTaskId; });
    if (!task) {
      closeTaskEditor();
      return;
    }

    const title = $("#edit-task-title").value.trim();
    if (!title) {
      $("#task-edit-msg").textContent = "Give the line a few words first.";
      $("#edit-task-title").focus();
      sound.play("error");
      return;
    }

    const date = $("#edit-task-date").value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      $("#task-edit-msg").textContent = "Choose a valid date.";
      $("#edit-task-date").focus();
      sound.play("error");
      return;
    }

    const area = $("#edit-task-area").value;
    const before = { title: task.title, date: task.date, time: task.time, area: task.area };

    task.title = title.slice(0, 140);
    task.date = date;
    task.time = $("#edit-task-time").value || "";
    task.area = AREAS.indexOf(area) >= 0 ? area : "";

    save();
    renderAll();
    closeTaskEditor();

    showToast("Line updated.", "Undo", function () {
      if (state.tasks.indexOf(task) < 0) return;
      Object.assign(task, before);
      save();
      renderAll();
    });
  }

  function deleteEditingTask() {
    const id = ui.editingTaskId;
    if (!id) return;
    closeTaskEditor();
    removeTask(id);
  }

  /* Rename a ritual in place, on Today or in the weekly table. */
  function beginHabitEdit(id) {
    const habit = state.habits.find(function (entry) { return entry.id === id; });
    if (!habit) return;

    const scope = $("#view-" + ui.view) || document;
    const row = scope.querySelector('[data-habit-row="' + id + '"]');
    if (!row) return;

    const name = row.querySelector(".ritual-name, .habit-name");
    if (!name || row.querySelector(".inline-name-input")) return;

    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 48;
    input.className = "inline-name-input";
    input.value = habit.name;
    input.setAttribute("aria-label", "Rename ritual");

    name.replaceWith(input);
    input.focus();
    input.select();

    let finished = false;

    function finish(commit, refocus) {
      if (finished) return;
      finished = true;

      if (commit) {
        const value = input.value.trim();
        if (value && value !== habit.name) {
          habit.name = value.slice(0, 48);
          save();
        }
      }

      renderAll();

      if (refocus) {
        window.requestAnimationFrame(function () {
          const button = $('#view-' + ui.view + ' [data-action="edit-habit"][data-id="' + id + '"]');
          if (button) button.focus({ preventScroll: true });
        });
      }
    }

    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        finish(true, true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        finish(false, false);
      }
    });

    /* Wait a breath so a click on another control lands before re-rendering. */
    input.addEventListener("blur", function () {
      window.setTimeout(function () { finish(true, false); }, 90);
    });
  }

  /* ------------------------------------------------------------------------
     11. Data dialog, toast and undo
     ------------------------------------------------------------------------ */

  function updateDataCounts() {
    $("#count-tasks").textContent = String(state.tasks.length);
    $("#count-habits").textContent = String(state.habits.length);
    $("#count-notes").textContent = String(state.notes.length);
  }

  function disarmReset() {
    ui.resetArmed = false;
    window.clearTimeout(ui.resetTimer);
    const button = $("#reset-btn");
    if (button) {
      button.textContent = "Erase everything";
      button.classList.remove("is-armed");
    }
  }

  function openDataDialog() {
    updateDataCounts();
    $("#data-msg").textContent = "";
    disarmReset();
    $("#data-dialog").showModal();
  }

  function exportData() {
    const payload = {
      app: "daymark",
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "daymark-" + todayKey() + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    $("#data-msg").textContent = "A copy was downloaded.";
  }

  function importData(file) {
    const reader = new FileReader();

    reader.onload = function () {
      try {
        const parsed = JSON.parse(String(reader.result));
        const raw = parsed && parsed.data ? parsed.data : parsed;

        if (!raw || !Array.isArray(raw.tasks) || !Array.isArray(raw.habits) || !Array.isArray(raw.notes)) {
          throw new Error("Not a daymark backup");
        }

        const previous = state;
        const previousNote = ui.noteId;

        state = normalize(raw);
        ui.noteId = state.notes[0] ? state.notes[0].id : null;
        ui.pagesEditing = false;
        saveNow();
        renderAll();
        updateDataCounts();

        $("#data-msg").textContent = "Your planner was replaced with the imported copy.";

        showToast("Planner imported.", "Undo", function () {
          state = previous;
          ui.noteId = previousNote;
          saveNow();
          renderAll();
          updateDataCounts();
        });
      } catch (error) {
        $("#data-msg").textContent = "That file did not look like a daymark backup.";
      }
    };

    reader.readAsText(file);
  }

  function resetPlanner() {
    const previous = state;

    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* Nothing to clear, or storage is unavailable. */
    }

    state = blankState();
    ui.selected = todayKey();
    ui.calMonth = firstOfMonth(new Date());
    ui.noteId = null;
    ui.pagesEditing = false;
    saveNow();
    renderAll();
    updateDataCounts();
    $("#data-dialog").close();
    showToast("A fresh page.", "Undo", function () {
      state = previous;
      saveNow();
      renderAll();
      updateDataCounts();
    });
  }

  function showToast(message, actionLabel, action) {
    const toast = $("#toast");
    const text = $("#toast-msg");
    const button = $("#toast-action");

    window.clearTimeout(ui.toastTimer);
    ui.undo = action || null;
    text.textContent = message;

    if (actionLabel && action) {
      button.hidden = false;
      button.textContent = actionLabel;
    } else {
      button.hidden = true;
    }

    toast.hidden = false;
    toast.style.animation = "none";
    void toast.offsetWidth;
    toast.style.animation = "";

    ui.toastTimer = window.setTimeout(hideToast, 6000);
  }

  function hideToast() {
    $("#toast").hidden = true;
    ui.undo = null;
  }

  /* ------------------------------------------------------------------------
     12. Events
     ------------------------------------------------------------------------ */

  function refocusTask(id) {
    window.requestAnimationFrame(function () {
      const target = $('#view-' + ui.view + ' [data-action="toggle-task"][data-id="' + id + '"]');
      if (target) target.focus({ preventScroll: true });
    });
  }

  function refocusHabit(id, date) {
    window.requestAnimationFrame(function () {
      const target = $('#view-' + ui.view + ' [data-action="toggle-habit"][data-id="' + id + '"][data-date="' + date + '"]');
      if (target) target.focus({ preventScroll: true });
    });
  }

  function addTask(title, date, time, area) {
    const clean = String(title || "").trim();
    if (!clean) return false;

    state.tasks.push({
      id: uid(),
      title: clean.slice(0, 140),
      date: date,
      time: time || "",
      area: AREAS.indexOf(area) >= 0 ? area : "",
      done: false,
      createdAt: Date.now()
    });

    save();
    renderAll();
    return true;
  }

  function addHabit(name) {
    const clean = String(name || "").trim();
    if (!clean) return false;

    state.habits.push({
      id: uid(),
      name: clean.slice(0, 48),
      days: {},
      createdAt: Date.now()
    });

    save();
    renderAll();
    return true;
  }

  function toggleTask(id) {
    const task = state.tasks.find(function (entry) { return entry.id === id; });
    if (!task) return;

    task.done = !task.done;
    save();
    renderAll();
    refocusTask(id);
  }

  function removeTask(id) {
    const index = state.tasks.findIndex(function (entry) { return entry.id === id; });
    if (index < 0) return;

    const removed = state.tasks.splice(index, 1)[0];
    save();
    renderAll();

    showToast("Task removed.", "Undo", function () {
      state.tasks.push(removed);
      save();
      renderAll();
    });
  }

  function moveTaskToSelected(id) {
    const task = state.tasks.find(function (entry) { return entry.id === id; });
    if (!task) return;

    task.date = ui.selected;
    save();
    renderAll();
    showToast("Moved to this day.");
  }

  function toggleHabit(id, date) {
    const habit = state.habits.find(function (entry) { return entry.id === id; });
    if (!habit || isFuture(date)) return;

    if (habit.days[date]) {
      delete habit.days[date];
    } else {
      habit.days[date] = true;
    }

    save();
    renderAll();
    refocusHabit(id, date);
  }

  function removeHabit(id) {
    const index = state.habits.findIndex(function (entry) { return entry.id === id; });
    if (index < 0) return;

    const removed = state.habits.splice(index, 1)[0];
    save();
    renderAll();

    showToast("Ritual removed.", "Undo", function () {
      state.habits.push(removed);
      save();
      renderAll();
    });
  }

  function clearDone() {
    const done = state.tasks.filter(function (task) {
      return task.date === ui.selected && task.done;
    });

    if (!done.length) return;

    state.tasks = state.tasks.filter(function (task) {
      return !(task.date === ui.selected && task.done);
    });

    save();
    renderAll();

    showToast("Cleared " + done.length + " done task" + (done.length === 1 ? "." : "s."), "Undo", function () {
      state.tasks = state.tasks.concat(done);
      save();
      renderAll();
    });
  }

  function newNote() {
    const note = {
      id: uid(),
      title: "",
      body: "",
      updatedAt: Date.now()
    };

    state.notes.push(note);
    ui.noteId = note.id;
    ui.pagesEditing = true;
    save();
    renderAll();

    window.requestAnimationFrame(function () {
      const title = $("#note-title");
      if (title) title.focus();
    });
  }

  function openNote(id) {
    ui.noteId = id;
    ui.pagesEditing = true;
    renderPages();
  }

  function deleteNote() {
    if (!ui.noteId) return;

    const index = state.notes.findIndex(function (note) { return note.id === ui.noteId; });
    if (index < 0) return;

    const removed = state.notes.splice(index, 1)[0];
    const remaining = sortedNotes();

    ui.noteId = remaining[0] ? remaining[0].id : null;
    if (!remaining.length) ui.pagesEditing = false;

    save();
    renderAll();

    showToast("Page removed.", "Undo", function () {
      state.notes.push(removed);
      ui.noteId = removed.id;
      ui.pagesEditing = true;
      save();
      renderAll();
    });
  }

  function updateNote(field, value) {
    const note = state.notes.find(function (entry) { return entry.id === ui.noteId; });
    if (!note) return;

    if (field === "title") note.title = String(value).slice(0, 80);
    if (field === "body") note.body = String(value).slice(0, 20000);

    note.updatedAt = Date.now();
    save();

    if (field === "body") {
      const words = wordCount(note.body);
      $("#note-count").textContent = words + " word" + (words === 1 ? "" : "s");
    }

    window.clearTimeout(ui.noteListTimer);
    ui.noteListTimer = window.setTimeout(function () {
      if (ui.view === "pages" && state.notes.length) renderNotesList();
    }, 260);
  }

  function toggleReset() {
    if (ui.resetArmed) {
      resetPlanner();
      return;
    }

    ui.resetArmed = true;
    const button = $("#reset-btn");
    button.textContent = "Click again to erase";
    button.classList.add("is-armed");

    ui.resetTimer = window.setTimeout(disarmReset, 4000);
  }

  function renderAll() {
    renderBar();
    renderToday();
    renderPlan();
    renderCalendar();
    renderRituals();
    renderPages();
  }

  function switchView(view, options) {
    const settings = options || {};

    if (VIEWS.indexOf(view) < 0) view = "today";
    ui.view = view;

    $$("[data-view-panel]").forEach(function (panel) {
      panel.hidden = panel.dataset.viewPanel !== view;
    });

    $$("[data-view-link]").forEach(function (link) {
      if (link.dataset.viewLink === view) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });

    if (settings.updateHash !== false && window.location.hash !== "#" + view) {
      window.location.hash = view;
    }

    renderAll();

    if (settings.scroll !== false) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  function handleAction(action, trigger) {
    const id = trigger.dataset.id;
    const date = trigger.dataset.date;
    let cue = "press";

    switch (action) {
      case "open-data":
        openDataDialog();
        break;

      case "close-data":
        $("#data-dialog").close();
        break;

      case "toggle-theme":
        cue = null;
        toggleTheme();
        break;

      case "toggle-sound":
        cue = null;
        toggleSound();
        break;

      case "edit-task":
        openTaskEditor(id);
        break;

      case "close-task":
        closeTaskEditor();
        break;

      case "delete-task-edit":
        cue = "remove";
        deleteEditingTask();
        break;

      case "edit-habit":
        beginHabitEdit(id);
        break;

      case "print":
        window.print();
        break;

      case "toggle-task":
        cue = "toggle";
        toggleTask(id);
        break;

      case "delete-task":
        cue = "remove";
        removeTask(id);
        break;

      case "move-task":
        cue = "add";
        moveTaskToSelected(id);
        break;

      case "clear-done":
        cue = "remove";
        clearDone();
        break;

      case "prev-day":
        cue = "nav";
        ui.selected = iso(addDays(parseISO(ui.selected), -1));
        ui.calMonth = firstOfMonth(parseISO(ui.selected));
        renderAll();
        break;

      case "next-day":
        cue = "nav";
        ui.selected = iso(addDays(parseISO(ui.selected), 1));
        ui.calMonth = firstOfMonth(parseISO(ui.selected));
        renderAll();
        break;

      case "today":
        cue = "nav";
        ui.selected = todayKey();
        ui.calMonth = firstOfMonth(new Date());
        renderAll();
        break;

      case "week-day":
        cue = "nav";
        ui.selected = date;
        ui.calMonth = firstOfMonth(parseISO(date));
        if (trigger.dataset.mode === "today") {
          switchView("plan");
        } else {
          renderAll();
        }
        break;

      case "prev-month":
        cue = "nav";
        ui.calMonth = new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() - 1, 1);
        renderCalendar();
        break;

      case "next-month":
        cue = "nav";
        ui.calMonth = new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() + 1, 1);
        renderCalendar();
        break;

      case "this-month":
        cue = "nav";
        ui.calMonth = firstOfMonth(new Date());
        ui.selected = todayKey();
        renderCalendar();
        break;

      case "cal-day":
        cue = "nav";
        ui.selected = date;
        ui.calMonth = firstOfMonth(parseISO(date));
        renderAll();
        break;

      case "open-plan-day":
        cue = "nav";
        switchView("plan");
        break;

      case "open-day":
        cue = "nav";
        ui.selected = date;
        ui.calMonth = firstOfMonth(parseISO(date));
        switchView("plan");
        break;

      case "toggle-habit":
        cue = "toggle";
        toggleHabit(id, date);
        break;

      case "delete-habit":
        cue = "remove";
        removeHabit(id);
        break;

      case "suggest-habit":
        cue = "add";
        addHabit(trigger.dataset.name);
        break;

      case "new-note":
        cue = "add";
        newNote();
        break;

      case "open-note":
        cue = "nav";
        openNote(id);
        break;

      case "notes-back":
        cue = "nav";
        ui.pagesEditing = false;
        renderPages();
        break;

      case "delete-note":
        cue = "remove";
        deleteNote();
        break;

      case "export":
        cue = "add";
        exportData();
        break;

      case "import":
        $("#import-input").click();
        break;

      case "reset":
        toggleReset();
        break;

      default:
        break;
    }

    if (cue) sound.play(cue);
  }

  /* ------------------------------------------------------------------------
     13. Boot
     ------------------------------------------------------------------------ */

  function bindEvents() {
    /* One delegated click handler keeps every dynamic list simple. */
    document.addEventListener("click", function (event) {
      const trigger = event.target.closest("[data-action]");
      if (!trigger) return;
      handleAction(trigger.dataset.action, trigger);
    });

    /* A paper tick for ordinary presses; semantic sounds come from actions. */
    document.addEventListener("pointerdown", function (event) {
      if (event.button > 0) return;
      const press = event.target.closest("button, a, [role='checkbox']");
      if (!press) return;
      if (press.closest("[data-action]")) return;
      sound.play("press");
    }, { passive: true });

    /* Navigation anchors set the hash; the hashchange event renders the view. */
    window.addEventListener("hashchange", function () {
      const view = window.location.hash.replace("#", "");
      if (VIEWS.indexOf(view) >= 0) {
        ui.pagesEditing = view === "pages" ? ui.pagesEditing : false;
        switchView(view, { updateHash: false, scroll: true });
      }
    });

    $("#today-add").addEventListener("submit", function (event) {
      event.preventDefault();
      const input = $("#today-task-input");

      if (addTask(input.value, todayKey(), $("#today-time").value, $("#today-area").value)) {
        sound.play("add");
        input.value = "";
        $("#today-time").value = "";
        input.focus();
      }
    });

    $("#plan-add").addEventListener("submit", function (event) {
      event.preventDefault();
      const input = $("#plan-task-input");

      if (addTask(input.value, ui.selected, $("#plan-time").value, $("#plan-area").value)) {
        sound.play("add");
        input.value = "";
        $("#plan-time").value = "";
        input.focus();
      }
    });

    $("#cal-add").addEventListener("submit", function (event) {
      event.preventDefault();
      const input = $("#cal-task-input");

      if (addTask(input.value, ui.selected, $("#cal-time").value, "")) {
        sound.play("add");
        input.value = "";
        $("#cal-time").value = "";
        input.focus();
      }
    });

    $("#habit-add").addEventListener("submit", function (event) {
      event.preventDefault();
      const input = $("#habit-input");

      if (addHabit(input.value)) {
        sound.play("add");
        input.value = "";
        input.focus();
      }
    });

    $("#intention").addEventListener("input", function (event) {
      state.intention = event.target.value.slice(0, 120);
      save();
    });

    $("#kept-line").addEventListener("input", function (event) {
      state.keptLine = event.target.value.slice(0, 220);
      save();
    });

    $("#note-title").addEventListener("input", function (event) {
      updateNote("title", event.target.value);
    });

    $("#note-body").addEventListener("input", function (event) {
      updateNote("body", event.target.value);
    });

    $("#import-input").addEventListener("change", function (event) {
      const file = event.target.files && event.target.files[0];
      event.target.value = "";
      if (file) importData(file);
    });

    /* The small editor for a single line. */
    $("#task-edit-form").addEventListener("submit", saveTaskEdit);

    const taskDialog = $("#task-dialog");
    taskDialog.addEventListener("click", function (event) {
      if (event.target === taskDialog) closeTaskEditor();
    });
    taskDialog.addEventListener("close", function () {
      ui.editingTaskId = null;
    });

    $("#toast-action").addEventListener("click", function () {
      const undo = ui.undo;
      sound.play("undo");
      hideToast();
      if (typeof undo === "function") undo();
    });

    /* Clicking the dimmed area outside the dialog closes it. */
    const dialog = $("#data-dialog");
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", disarmReset);

    /* Flush the last edit if the tab is hidden or closed. */
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") saveNow();
    });
    window.addEventListener("pagehide", saveNow);

    /* 1–5 switch sections; T and S are the two small conveniences. */
    document.addEventListener("keydown", function (event) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement.isContentEditable) return;
      if ($("#data-dialog").open || $("#task-dialog").open) return;

      if (event.key === "t" || event.key === "T") {
        event.preventDefault();
        toggleTheme();
        return;
      }

      if (event.key === "s" || event.key === "S") {
        event.preventDefault();
        toggleSound();
        return;
      }

      const index = Number(event.key);
      if (index >= 1 && index <= VIEWS.length) {
        switchView(VIEWS[index - 1]);
      }
    });

    /* Keep the bar clock fresh, and refresh the whole page at midnight. */
    let lastKnownDay = todayKey();
    window.setInterval(function () {
      renderBar();
      const currentDay = todayKey();
      if (currentDay !== lastKnownDay) {
        lastKnownDay = currentDay;
        ui.selected = currentDay;
        ui.calMonth = firstOfMonth(new Date());
        renderAll();
      }
    }, 30000);
  }

  function boot() {
    state = loadState();
    ui.noteId = state.notes[0] ? state.notes[0].id : null;

    applyTheme(prefs.theme, false);
    applySound();

    const hash = window.location.hash.replace("#", "");
    const initial = VIEWS.indexOf(hash) >= 0 ? hash : "today";

    if (!window.location.hash) {
      history.replaceState(null, "", "#today");
    }

    renderAll();
    switchView(initial, { updateHash: false, scroll: false });
    bindEvents();
    setSaveState(false);
  }

  boot();
})();
