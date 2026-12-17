import {
  store, PRESET_COLORS, toDateStr, parseDateStr, addDays,
  normalizeHabit, normalizeLog
} from "./store.js";

let activeTab = "daily";
let selectedDate = toDateStr(new Date());
let viewMonthDate = parseDateStr(selectedDate);
viewMonthDate.setDate(1);
let selectedColor = PRESET_COLORS[0];
let selectedTestTagKey = null;
let manageOpen = false;
let noteTimer = null;
let pendingNote = null;
let undoTimer = null;
let lastUndoAction = null;

const threeDayStrip = document.getElementById("threeDayStrip");
const dailyMonthLabel = document.getElementById("dailyMonthLabel");
const habitList = document.getElementById("habitList");
const extraChipsRow = document.getElementById("extraChipsRow");
const quickTagsRow = document.getElementById("quickTagsRow");
const noteInput = document.getElementById("noteInput");
const noteStatus = document.getElementById("noteStatus");
const syncText = document.getElementById("syncText");
const syncDot = document.getElementById("syncDot");
const colorPalette = document.getElementById("colorPalette");
const managePanel = document.getElementById("managePanel");
const toggleManageBtn = document.getElementById("toggleManageBtn");
const profileBar = document.getElementById("profileBar");
const cacheStatus = document.getElementById("cacheStatus");
const settingsUserLabel = document.getElementById("settingsUserLabel");
const monthlyTitle = document.getElementById("monthlyTitle");
const monthGrid = document.getElementById("monthGrid");
const testTagList = document.getElementById("testTagList");
const testDaysBox = document.getElementById("testDaysBox");
const undoToast = document.getElementById("undoToast");
const undoMsg = document.getElementById("undoMsg");
const undoBtn = document.getElementById("undoBtn");

function setSyncState(state, text) {
  syncDot.className = "sync-dot " + state;
  syncText.innerText = text;
}

function showUndo(message, restoreFn) {
  clearTimeout(undoTimer);
  lastUndoAction = restoreFn;
  undoMsg.innerText = message;
  undoToast.classList.add("show");
  undoTimer = setTimeout(() => {
    undoToast.classList.remove("show");
    lastUndoAction = null;
  }, 5000);
}

undoBtn.onclick = async () => {
  if (!lastUndoAction) return;
  const fn = lastUndoAction;
  lastUndoAction = null;
  clearTimeout(undoTimer);
  undoToast.classList.remove("show");
  try { await fn(); } catch (err) { console.error("Geri alma hatası:", err); }
};

async function flushPendingNote() {
  if (!pendingNote) return;
  const { dateStr, value } = pendingNote;
  pendingNote = null;
  clearTimeout(noteTimer);
  try {
    await store.saveNote(dateStr, value);
    if (selectedDate === dateStr) noteStatus.innerText = store.isOnlineDb() ? "Kaydedildi" : "Yerelde kayıtlı";
  } catch {
    if (selectedDate === dateStr) noteStatus.innerText = "Yerelde kayıtlı";
  }
}

noteInput.addEventListener("blur", () => flushPendingNote());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushPendingNote();
});
window.addEventListener("pagehide", () => flushPendingNote());
window.addEventListener("online", () => {
  if (store.isOnlineDb()) { setSyncState("ok", "Senkron"); flushPendingNote(); }
  else store.initFirebase();
});
window.addEventListener("offline", () => setSyncState("err", "Çevrimdışı (Yerel)"));

function switchTab(tabName) {
  flushPendingNote();
  activeTab = tabName;
  document.getElementById("viewDaily").classList.toggle("active", tabName === "daily");
  document.getElementById("viewMonthly").classList.toggle("active", tabName === "monthly");
  document.getElementById("viewSettings").classList.toggle("active", tabName === "settings");
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  if (tabName === "monthly") renderMonthly();
  if (tabName === "settings") renderTagTester();
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.onclick = () => switchTab(btn.dataset.tab);
});

function selectDay(dateStr) {
  flushPendingNote();
  selectedDate = dateStr;
  const d = parseDateStr(dateStr);
  viewMonthDate = new Date(d.getFullYear(), d.getMonth(), 1);
  renderAll();
}

document.getElementById("monthDivider").onclick = () => selectDay(toDateStr(new Date()));

let touchStartX = 0, touchStartY = 0;
threeDayStrip.addEventListener("touchstart", (e) => {
  touchStartX = e.changedTouches[0].clientX;
  touchStartY = e.changedTouches[0].clientY;
}, { passive: true });
threeDayStrip.addEventListener("touchend", (e) => {
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
    selectDay(addDays(selectedDate, dx < 0 ? 1 : -1));
  }
}, { passive: true });

function renderProfileButtons() {
  const user = store.getActiveUser();
  profileBar.querySelectorAll(".profile-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.user === user);
  });
  settingsUserLabel.innerText = user;
}

profileBar.querySelectorAll(".profile-btn").forEach((btn) => {
  btn.onclick = async () => {
    await flushPendingNote();
    selectedTestTagKey = null;
    store.setActiveUser(btn.dataset.user);
    renderProfileButtons();
  };
});

function buildColorPalette() {
  const customColorInput = document.createElement("input");
  customColorInput.type = "color";
  customColorInput.value = selectedColor;
  customColorInput.oninput = (e) => {
    selectedColor = e.target.value;
    document.querySelectorAll(".swatch").forEach((el) => el.classList.remove("selected"));
  };

  PRESET_COLORS.forEach((hex) => {
    const sw = document.createElement("div");
    sw.className = "swatch" + (hex === selectedColor ? " selected" : "");
    sw.style.background = hex;
    sw.onclick = () => {
      selectedColor = hex;
      customColorInput.value = hex;
      document.querySelectorAll(".swatch").forEach((el) => el.classList.remove("selected"));
      sw.classList.add("selected");
    };
    colorPalette.appendChild(sw);
  });
  colorPalette.appendChild(customColorInput);
}
buildColorPalette();

toggleManageBtn.onclick = () => {
  manageOpen = !manageOpen;
  managePanel.classList.toggle("open", manageOpen);
  toggleManageBtn.classList.toggle("active", manageOpen);
  toggleManageBtn.innerText = manageOpen ? "Tamam" : "Düzenle";
  renderHabits();
  renderExtras();
};

document.getElementById("addHabitBtn").onclick = async () => {
  const nameEl = document.getElementById("newHabitName");
  const name = nameEl.value.trim();
  if (!name) return;
  await store.addHabit({ name, color: selectedColor });
  nameEl.value = "";
};

document.getElementById("addExtraBtn").onclick = async () => {
  const el = document.getElementById("newExtraInput");
  const text = el.value.trim();
  if (!text) return;
  await store.addExtra(selectedDate, text);
  el.value = "";
};

noteInput.addEventListener("input", () => {
  noteStatus.innerText = "Kaydediliyor...";
  clearTimeout(noteTimer);
  pendingNote = { dateStr: selectedDate, value: noteInput.value };
  noteTimer = setTimeout(() => flushPendingNote(), 450);
});

document.getElementById("prevMonthBtn").onclick = () => {
  viewMonthDate.setMonth(viewMonthDate.getMonth() - 1);
  renderMonthly();
};
document.getElementById("nextMonthBtn").onclick = () => {
  viewMonthDate.setMonth(viewMonthDate.getMonth() + 1);
  renderMonthly();
};

document.getElementById("exportJsonBtn").onclick = async () => {
  await flushPendingNote();
  const backup = {
    app: "Journey", version: "V0.2.1", user: store.getActiveUser(),
    exportedAt: new Date().toISOString(), habits: store.getHabits(), logs: store.getLogs()
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `journey-${store.getActiveUser()}-${toDateStr(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

const importJsonInput = document.getElementById("importJsonInput");
document.getElementById("importJsonBtn").onclick = () => {
  importJsonInput.value = "";
  importJsonInput.click();
};
importJsonInput.onchange = async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== "object" || (!parsed.habits && !parsed.logs)) {
      alert("Geçerli bir Journey JSON yedeği değil.");
      return;
    }
    if (!confirm(`"${store.getActiveUser()}" profilinin verileri bu yedekle değiştirilsin mi?`)) return;
    const nextHabits = {};
    Object.entries(parsed.habits || {}).forEach(([id, val], idx) => {
      nextHabits[id] = normalizeHabit(val, idx);
    });
    const nextLogs = {};
    Object.entries(parsed.logs || {}).forEach(([dateKey, val]) => {
      nextLogs[dateKey] = normalizeLog(val);
    });
    await store.replaceAllUserData(nextHabits, nextLogs);
    setSyncState("ok", "Yedek Yüklendi");
  } catch (err) {
    alert("Yedek okunamadı: " + err.message);
  }
};

function renderThreeDays() {
  threeDayStrip.innerHTML = "";
  const today = toDateStr(new Date());
  const centerDt = parseDateStr(selectedDate);
  dailyMonthLabel.innerText = centerDt.toLocaleDateString("tr-TR", { month: "long" }).toLocaleUpperCase("tr-TR");

  const habits = store.getHabits();
  const allLogs = store.getLogs();
  const habitKeys = store.getOrderedHabitIds();

  [-1, 0, 1].forEach((offset) => {
    const dStr = addDays(selectedDate, offset);
    const dt = parseDateStr(dStr);
    const isCenter = offset === 0;
    const dayChecks = (allLogs[dStr] && allLogs[dStr].checks) || {};

    const dayLabel = dt.toLocaleDateString("tr-TR", { weekday: isCenter ? "long" : "short" }).toLocaleUpperCase("tr-TR");
    const card = document.createElement("div");
    card.className = "day-card" + (isCenter ? " center-day" : "") + (dStr === today ? " is-today" : "");

    const sqHtml = habitKeys.map((id) => {
      const col = habits[id].color || "#FDE091";
      const done = !!dayChecks[id];
      return `<span class="habit-sq ${done ? "done" : ""}" style="--sq-color: ${col};" title="${habits[id].name}"></span>`;
    }).join("");

    card.innerHTML = `
      <div class="day-name">${dayLabel}</div>
      <div class="day-num">${dt.getDate()}</div>
      <div class="sq-wrap">${sqHtml}</div>
    `;
    if (!isCenter) card.onclick = () => selectDay(dStr);
    threeDayStrip.appendChild(card);
  });
}

function renderHabits() {
  habitList.innerHTML = "";
  const habits = store.getHabits();
  const allLogs = store.getLogs();
  const keys = store.getOrderedHabitIds();
  if (!keys.length) {
    habitList.innerHTML = `<div class="empty-hint">Henüz sabit şık yok. "Düzenle" ile ekleyebilirsin.</div>`;
    return;
  }
  const dayChecks = (allLogs[selectedDate] && allLogs[selectedDate].checks) || {};
  keys.forEach((id) => {
    const h = habits[id];
    const col = h.color || "#34C759";
    const checked = !!dayChecks[id];

    const div = document.createElement("div");
    div.className = "habit-item" + (checked ? " checked" : "");
    div.innerHTML = `
      <div class="habit-left">
        <span class="color-badge" style="background: ${col};"></span>
        <span>${h.name}</span>
      </div>
      ${manageOpen ? `<button class="del-btn" title="Sil">✕</button>` : `<div class="check-box">${checked ? "✓" : ""}</div>`}
    `;

    if (manageOpen) {
      div.querySelector(".del-btn").onclick = async (e) => {
        e.stopPropagation();
        const backupHabit = { ...h };
        await store.removeHabit(id);
        showUndo(`"${backupHabit.name}" silindi`, () => store.restoreHabit(id, backupHabit));
      };
    } else {
      div.onclick = () => store.toggleHabitCheck(selectedDate, id, !checked);
    }
    habitList.appendChild(div);
  });
}

function renderExtras() {
  extraChipsRow.innerHTML = "";
  const allLogs = store.getLogs();
  const extras = (allLogs[selectedDate] && allLogs[selectedDate].extras) || {};
  const entries = Object.entries(extras);
  extraChipsRow.style.display = entries.length ? "flex" : "none";

  entries.forEach(([id, item]) => {
    const chip = document.createElement("span");
    chip.className = "tag-chip";
    chip.innerHTML = `<span>#${item.text}</span>${manageOpen ? `<button title="Sil">✕</button>` : ""}`;
    if (manageOpen) {
      chip.querySelector("button").onclick = async () => {
        const targetDate = selectedDate;
        const backupExtra = { ...item };
        await store.removeExtra(targetDate, id);
        showUndo(`"${backupExtra.text}" silindi`, () => store.restoreExtra(targetDate, id, backupExtra));
      };
    }
    extraChipsRow.appendChild(chip);
  });

  quickTagsRow.innerHTML = "";
  const existingKeys = new Set(entries.map(([, ex]) => ex.tagKey));
  store.getAllTagStats().filter((t) => !existingKeys.has(t.tagKey)).slice(0, 8).forEach((tag) => {
    const btn = document.createElement("button");
    btn.className = "quick-tag-btn";
    btn.innerText = `+ ${tag.label}`;
    btn.onclick = () => store.addExtra(selectedDate, tag.label);
    quickTagsRow.appendChild(btn);
  });
}

function renderNote() {
  const allLogs = store.getLogs();
  const saved = (allLogs[selectedDate] && allLogs[selectedDate].note) || "";
  if (document.activeElement !== noteInput) noteInput.value = saved;
  if (!pendingNote) noteStatus.innerText = "";
}

function renderMonthly() {
  monthGrid.innerHTML = "";
  const year = viewMonthDate.getFullYear();
  const month = viewMonthDate.getMonth();
  const today = toDateStr(new Date());
  const habits = store.getHabits();
  const allLogs = store.getLogs();
  const habitKeys = store.getOrderedHabitIds();

  monthlyTitle.innerText = viewMonthDate.toLocaleDateString("tr-TR", { month: "long", year: "numeric" }).toLocaleUpperCase("tr-TR");

  const firstDay = new Date(year, month, 1).getDay();
  const startOffset = firstDay === 0 ? 6 : firstDay - 1;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  for (let i = 0; i < startOffset; i++) {
    const empty = document.createElement("div");
    empty.className = "cal-cell empty";
    monthGrid.appendChild(empty);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dayChecks = (allLogs[dStr] && allLogs[dStr].checks) || {};
    const doneDots = habitKeys
      .filter((id) => !!dayChecks[id])
      .map((id) => `<span class="cal-dot" style="--dot-color: ${habits[id].color || "#FDE091"};"></span>`)
      .join("");

    const cell = document.createElement("div");
    cell.className = "cal-cell" + (dStr === today ? " is-today" : "") + (dStr === selectedDate ? " is-selected" : "");
    cell.innerHTML = `<div class="cal-num">${day}</div><div class="cal-dots">${doneDots}</div>`;
    cell.onclick = () => { selectDay(dStr); switchTab("daily"); };
    monthGrid.appendChild(cell);
  }
}

function renderTagTester() {
  testTagList.innerHTML = "";
  testDaysBox.innerHTML = "";
  const stats = store.getAllTagStats();
  if (!stats.length) {
    testDaysBox.innerHTML = `<div class="settings-meta" style="margin:0;">Henüz "Bugüne Özel" etiketi eklenmemiş. Günlük ekranda <strong>Düzenle</strong>'ye basıp bir madde ekleyerek test edebilirsin.</div>`;
    return;
  }

  if (!selectedTestTagKey || !stats.some((s) => s.tagKey === selectedTestTagKey)) {
    selectedTestTagKey = stats[0].tagKey;
  }

  stats.forEach((tag) => {
    const pill = document.createElement("button");
    pill.className = "test-tag-pill" + (tag.tagKey === selectedTestTagKey ? " active" : "");
    pill.innerText = `#${tag.label} (${tag.dates.length})`;
    pill.onclick = () => { selectedTestTagKey = tag.tagKey; renderTagTester(); };
    testTagList.appendChild(pill);
  });

  store.getDaysByTag(selectedTestTagKey).forEach((dStr) => {
    const dt = parseDateStr(dStr);
    const label = dt.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", weekday: "short" });
    const row = document.createElement("div");
    row.className = "test-day-row";
    row.innerHTML = `<span>${label}</span><span style="opacity:0.7;">Güne git ›</span>`;
    row.onclick = () => { selectDay(dStr); switchTab("daily"); };
    testDaysBox.appendChild(row);
  });
}

function renderAll() {
  renderProfileButtons();
  renderThreeDays();
  renderHabits();
  renderExtras();
  renderNote();
  if (activeTab === "monthly") renderMonthly();
  if (activeTab === "settings") renderTagTester();
}

store.init({
  onChange: () => renderAll(),
  onSync: (state, text) => setSyncState(state, text),
  onCache: (text) => { cacheStatus.innerText = text; }
});
