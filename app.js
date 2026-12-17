import {
  store, PRESET_COLORS, toDateStr, parseDateStr, addDays,
  normalizeHabit, normalizeLog
} from "./store.js";

let activeTab = "daily";
let monthlyMode = "general"; // "general" | "detail"
let selectedDetailKey = null; // "habit:<id>" | "tag:<tagKey>"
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

// DOM Referansları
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
const monthlySubTabs = document.getElementById("monthlySubTabs");
const detailPanel = document.getElementById("detailPanel");
const detailPickerList = document.getElementById("detailPickerList");
const detailSummary = document.getElementById("detailSummary");
const detailChartCard = document.getElementById("detailChartCard");
const detailChartTitle = document.getElementById("detailChartTitle");
const detailChartStats = document.getElementById("detailChartStats");
const detailLineChart = document.getElementById("detailLineChart");
const testTagList = document.getElementById("testTagList");
const testDaysBox = document.getElementById("testDaysBox");
const undoToast = document.getElementById("undoToast");
const undoMsg = document.getElementById("undoMsg");
const undoBtn = document.getElementById("undoBtn");
const habitTypeSelect = document.getElementById("habitTypeSelect");
const numericFields = document.getElementById("numericFields");
const archivedHabitsBox = document.getElementById("archivedHabitsBox");

// Renk Yardımcıları (Isı Haritası için)
function hexToRgb(hex) {
  const clean = String(hex || "#FDE091").replace("#", "");
  const full = clean.length === 3
    ? clean.split("").map((c) => c + c).join("")
    : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function isLightColor({ r, g, b }) {
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function formatNum(n) {
  const rounded = Math.round(Number(n || 0) * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
}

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

// Anında Not Kaydı
async function flushPendingNote() {
  if (!pendingNote) return;
  const { dateStr, value } = pendingNote;
  pendingNote = null;
  clearTimeout(noteTimer);
  try {
    await store.saveNote(dateStr, value);
    if (selectedDate === dateStr) {
      noteStatus.innerText = store.isOnlineDb() ? "Kaydedildi" : "Yerelde kayıtlı";
    }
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

// Sekme & Gün Geçişleri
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
  if (tabName === "settings") {
    renderTagTester();
    renderArchivedHabits();
  }
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.onclick = () => switchTab(btn.dataset.tab);
});

monthlySubTabs.querySelectorAll(".sub-tab-btn").forEach((btn) => {
  btn.onclick = () => {
    monthlyMode = btn.dataset.mode;
    monthlySubTabs.querySelectorAll(".sub-tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === monthlyMode);
    });
    renderMonthly();
  };
});

function selectDay(dateStr) {
  flushPendingNote();
  selectedDate = dateStr;
  const d = parseDateStr(dateStr);
  viewMonthDate = new Date(d.getFullYear(), d.getMonth(), 1);
  renderAll();
}

document.getElementById("monthDivider").onclick = () => selectDay(toDateStr(new Date()));

// 3 Günlük Şerit Dokunmatik Kaydırma
let touchStartX = 0;
let touchStartY = 0;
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

// Profil Seçimi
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
    selectedDetailKey = null;
    store.setActiveUser(btn.dataset.user);
    renderProfileButtons();
  };
});

// Renk Paleti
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

// Düzenleme Paneli ve Şık / Etiket Ekleme
toggleManageBtn.onclick = () => {
  manageOpen = !manageOpen;
  managePanel.classList.toggle("open", manageOpen);
  toggleManageBtn.classList.toggle("active", manageOpen);
  toggleManageBtn.innerText = manageOpen ? "Tamam" : "Düzenle";
  renderHabits();
  renderExtras();
};

habitTypeSelect.onchange = () => {
  numericFields.classList.toggle("open", habitTypeSelect.value === "numeric");
};

document.getElementById("addHabitBtn").onclick = async () => {
  const nameEl = document.getElementById("newHabitName");
  const name = nameEl.value.trim();
  if (!name) return;

  const type = habitTypeSelect.value;
  const unit = document.getElementById("newHabitUnit").value.trim();
  const target = document.getElementById("newHabitTarget").value;
  const step = document.getElementById("newHabitStep").value;

  await store.addHabit({ name, color: selectedColor, type, unit, target, step });

  nameEl.value = "";
  document.getElementById("newHabitUnit").value = "";
  document.getElementById("newHabitTarget").value = "";
  document.getElementById("newHabitStep").value = "";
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

// Aylık Gezinti
document.getElementById("prevMonthBtn").onclick = () => {
  viewMonthDate.setMonth(viewMonthDate.getMonth() - 1);
  renderMonthly();
};
document.getElementById("nextMonthBtn").onclick = () => {
  viewMonthDate.setMonth(viewMonthDate.getMonth() + 1);
  renderMonthly();
};

// JSON Yedekleme & Geri Yükleme
document.getElementById("exportJsonBtn").onclick = async () => {
  await flushPendingNote();
  const backup = {
    app: "Journey",
    version: "V0.4",
    user: store.getActiveUser(),
    exportedAt: new Date().toISOString(),
    habits: store.getHabits(),
    logs: store.getLogs()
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

// Ekran Çizim Fonksiyonları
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
    const dayValues = (allLogs[dStr] && allLogs[dStr].values) || {};

    const dayLabel = dt.toLocaleDateString("tr-TR", { weekday: isCenter ? "long" : "short" }).toLocaleUpperCase("tr-TR");
    const card = document.createElement("div");
    card.className = "day-card" + (isCenter ? " center-day" : "") + (dStr === today ? " is-today" : "");

    const sqHtml = habitKeys.map((id) => {
      const h = habits[id];
      const col = h.color || "#FDE091";
      let fill = 0;

      if (h.type === "numeric" && h.target > 0) {
        const pct = ((dayValues[id] || 0) / h.target) * 100;
        if (pct >= 100) fill = 100;
        else if (pct >= 75) fill = 75;
        else if (pct >= 50) fill = 50;
        else if (pct >= 25) fill = 25;
      } else {
        fill = dayChecks[id] ? 100 : 0;
      }

      return `<span class="habit-sq" style="--sq-color: ${col}; --sq-fill: ${fill}%;" title="${h.name}"></span>`;
    }).join("");

    const isPast = dStr < today;
    const hasAnyActivity = Object.values(dayChecks).some(Boolean)
      || Object.values(dayValues).some((v) => Number(v) > 0)
      || Boolean(allLogs[dStr]?.note?.trim())
      || Object.keys(allLogs[dStr]?.extras || {}).length > 0;

    card.innerHTML = `
      <div class="day-name">${dayLabel}</div>
      <div class="day-num">${dt.getDate()}</div>
      ${sqHtml ? `<div class="sq-wrap">${sqHtml}</div>` : ""}
      ${isPast && !hasAnyActivity ? `<div class="missing-dot" title="Eksik gün">·</div>` : ""}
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

  const dayLog = allLogs[selectedDate] || { checks: {}, values: {} };
  keys.forEach((id) => {
    const h = habits[id];
    const col = h.color || "#34C759";
    const checked = !!(dayLog.checks && dayLog.checks[id]);
    const val = (dayLog.values && dayLog.values[id]) || 0;

    const div = document.createElement("div");
    div.className = "habit-item" + (checked ? " checked" : "");

    let rightHtml = "";
    if (manageOpen) {
      rightHtml = `
        <div class="manage-actions">
          <button class="mini-act-btn up-btn" title="Yukarı">↑</button>
          <button class="mini-act-btn down-btn" title="Aşağı">↓</button>
          <button class="mini-act-btn arch-btn" title="Arşivle">Arşiv</button>
          <button class="del-btn" title="Sil">✕</button>
        </div>
      `;
    } else if (h.type === "numeric") {
      const targetStr = h.target ? `/${h.target}` : "";
      const unitStr = h.unit ? ` ${h.unit}` : "";
      rightHtml = `
        <div class="num-controls">
          <button class="num-btn minus">−</button>
          <span class="num-val">${val}${targetStr}${unitStr}</span>
          <button class="num-btn plus">+${h.step || 1}</button>
        </div>
      `;
    } else {
      rightHtml = `<div class="check-box">${checked ? "✓" : ""}</div>`;
    }

    div.innerHTML = `
      <div class="habit-left">
        <span class="color-badge" style="background: ${col};"></span>
        <span>${h.name}</span>
      </div>
      ${rightHtml}
    `;

    if (manageOpen) {
      div.querySelector(".up-btn").onclick = (e) => { e.stopPropagation(); store.moveHabit(id, -1); };
      div.querySelector(".down-btn").onclick = (e) => { e.stopPropagation(); store.moveHabit(id, 1); };
      div.querySelector(".arch-btn").onclick = (e) => { e.stopPropagation(); store.setHabitArchived(id, true); };
      div.querySelector(".del-btn").onclick = async (e) => {
        e.stopPropagation();
        const backupHabit = { ...h };
        await store.removeHabit(id);
        showUndo(`"${backupHabit.name}" silindi`, () => store.restoreHabit(id, backupHabit));
      };
    } else if (h.type === "numeric") {
      const step = h.step || 1;
      div.querySelector(".minus").onclick = (e) => {
        e.stopPropagation();
        store.updateNumericValue(selectedDate, id, val - step);
      };
      div.querySelector(".plus").onclick = (e) => {
        e.stopPropagation();
        store.updateNumericValue(selectedDate, id, val + step);
      };
      div.querySelector(".num-val").onclick = (e) => {
        e.stopPropagation();
        const input = prompt(`${h.name} (${h.unit || "değer"}) için yeni sayı gir:`, String(val));
        if (input === null) return;
        const parsed = parseFloat(input.replace(",", ".").trim());
        if (!Number.isNaN(parsed)) {
          store.updateNumericValue(selectedDate, id, parsed);
        }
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

// AYLIK GÖRÜNÜM & DETAYLI ISI HARİTASI + ÇİZGİ GRAFİĞİ
function getDetailItems() {
  const habits = store.getHabits();
  const items = store.getOrderedHabitIds().map((id) => ({
    key: `habit:${id}`,
    kind: "habit",
    id,
    label: habits[id].name,
    type: habits[id].type,
    unit: habits[id].unit || "",
    color: habits[id].color || "#FDE091"
  }));

  store.getAllTagStats().forEach((tag) => {
    items.push({
      key: `tag:${tag.tagKey}`,
      kind: "tag",
      tagKey: tag.tagKey,
      label: `#${tag.label}`,
      type: "boolean",
      unit: "",
      color: "#E6C265"
    });
  });

  return items;
}

function renderMonthly() {
  monthGrid.innerHTML = "";
  const year = viewMonthDate.getFullYear();
  const month = viewMonthDate.getMonth();
  const today = toDateStr(new Date());
  const habits = store.getHabits();
  const allLogs = store.getLogs();
  const habitKeys = store.getOrderedHabitIds();

  monthlyTitle.innerText = viewMonthDate
    .toLocaleDateString("tr-TR", { month: "long", year: "numeric" })
    .toLocaleUpperCase("tr-TR");

  const firstDay = new Date(year, month, 1).getDay();
  const startOffset = firstDay === 0 ? 6 : firstDay - 1;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Detaylı görünüm seçimi hazırla
  let selectedItem = null;
  let monthValues = [];
  let maxMonthVal = 0;

  if (monthlyMode === "detail") {
    detailPanel.style.display = "block";
    const items = getDetailItems();
    if (!items.length) {
      detailPickerList.innerHTML = `<div class="settings-meta" style="margin:0;">Henüz şık veya etiket yok.</div>`;
      detailSummary.innerText = "";
      detailChartCard.style.display = "none";
    } else {
      if (!selectedDetailKey || !items.some((it) => it.key === selectedDetailKey)) {
        selectedDetailKey = items[0].key;
      }
      selectedItem = items.find((it) => it.key === selectedDetailKey);

      detailPickerList.innerHTML = "";
      items.forEach((it) => {
        const pill = document.createElement("button");
        pill.className = "detail-pill" + (it.key === selectedDetailKey ? " active" : "");
        pill.innerHTML = `<span class="detail-pill-dot" style="background:${it.color};"></span><span>${it.label}</span>`;
        pill.onclick = () => {
          selectedDetailKey = it.key;
          renderMonthly();
        };
        detailPickerList.appendChild(pill);
      });

      // Sayısal ise o ayın tüm gün değerlerini ve maks değerini hesapla (hedeften bağımsız)
      if (selectedItem.type === "numeric") {
        for (let day = 1; day <= daysInMonth; day++) {
          const dStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const v = Number(allLogs[dStr]?.values?.[selectedItem.id] || 0);
          monthValues.push({ day, dStr, val: v });
          if (v > maxMonthVal) maxMonthVal = v;
        }
      }
    }
  } else {
    detailPanel.style.display = "none";
  }

  for (let i = 0; i < startOffset; i++) {
    const empty = document.createElement("div");
    empty.className = "cal-cell empty";
    monthGrid.appendChild(empty);
  }

  let doneCount = 0;
  const tagDaysSet = selectedItem?.kind === "tag"
    ? new Set(store.getDaysByTag(selectedItem.tagKey))
    : null;

  for (let day = 1; day <= daysInMonth; day++) {
    const dStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const cell = document.createElement("div");
    cell.className = "cal-cell" + (dStr === today ? " is-today" : "");

    if (monthlyMode === "detail" && selectedItem) {
      cell.classList.add("heat-cell");
      const rawColor = selectedItem.color.toLowerCase() === "#6d0e09" ? "#FDE091" : selectedItem.color;
      const rgb = hexToRgb(rawColor);

      if (selectedItem.type === "numeric") {
        const val = monthValues[day - 1]?.val || 0;
        if (val > 0 && maxMonthVal > 0) {
          doneCount++;
          const ratio = val / maxMonthVal;
          const alpha = 0.22 + ratio * 0.76;
          cell.style.background = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha.toFixed(2)})`;
          cell.style.borderColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.min(1, alpha + 0.15).toFixed(2)})`;
          cell.style.color = alpha > 0.55 && isLightColor(rgb) ? "var(--ink)" : "var(--cream)";
        }
        cell.innerHTML = `
          <div class="cal-num" style="margin-bottom:${val > 0 ? "2px" : "0"};">${day}</div>
          ${val > 0 ? `<div class="cal-val">${formatNum(val)}</div>` : ""}
        `;
      } else {
        const isDone = selectedItem.kind === "tag"
          ? tagDaysSet.has(dStr)
          : Boolean(allLogs[dStr]?.checks?.[selectedItem.id]);
        if (isDone) {
          doneCount++;
          cell.style.background = rawColor;
          cell.style.borderColor = rawColor;
          cell.style.color = isLightColor(rgb) ? "var(--ink)" : "var(--cream)";
        }
        cell.innerHTML = `<div class="cal-num" style="margin:0;">${day}</div>`;
      }
    } else {
      if (dStr === selectedDate) cell.classList.add("is-selected");
      const dayChecks = (allLogs[dStr] && allLogs[dStr].checks) || {};
      const doneDots = habitKeys
        .filter((id) => !!dayChecks[id])
        .map((id) => `<span class="cal-dot" style="--dot-color: ${habits[id].color || "#FDE091"};"></span>`)
        .join("");
      cell.innerHTML = `<div class="cal-num">${day}</div><div class="cal-dots">${doneDots}</div>`;
    }

    cell.onclick = () => { selectDay(dStr); switchTab("daily"); };
    monthGrid.appendChild(cell);
  }

  // Detaylı görünüm özet & çizgi grafiği
  if (monthlyMode === "detail" && selectedItem) {
    if (selectedItem.type === "numeric") {
      const total = monthValues.reduce((s, p) => s + p.val, 0);
      const unitTxt = selectedItem.unit ? ` ${selectedItem.unit}` : "";
      detailSummary.innerText = `Bu ay ${doneCount} günde kayıt var • Toplam: ${formatNum(total)}${unitTxt} • En yüksek: ${formatNum(maxMonthVal)}${unitTxt}`;
      detailChartCard.style.display = "block";
      detailChartTitle.innerText = `${selectedItem.label.toLocaleUpperCase("tr-TR")} GRAFİĞİ`;
      detailChartStats.innerText = `Maks: ${formatNum(maxMonthVal)}${unitTxt}`;
      renderLineChart(monthValues, maxMonthVal, selectedItem.color);
    } else {
      detailSummary.innerText = `Bu ay: ${doneCount} / ${daysInMonth} gün`;
      detailChartCard.style.display = "none";
    }
  }
}

function renderLineChart(points, maxVal, color) {
  const daysCount = points.length;
  const W = 340;
  const H = 176;
  const padL = 40;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const yMax = maxVal > 0 ? maxVal : 1;
  const lineCol = color.toLowerCase() === "#6d0e09" ? "#FDE091" : color;

  const coords = points.map((p, i) => {
    const x = padL + (daysCount > 1 ? (i / (daysCount - 1)) * plotW : 0);
    const y = padT + plotH - (p.val / yMax) * plotH;
    return { ...p, x, y };
  });

  // Y ekseni çizgileri ve sayıları
  const ySteps = 3;
  let gridHtml = "";
  for (let i = 0; i <= ySteps; i++) {
    const ratio = i / ySteps;
    const val = yMax * ratio;
    const y = padT + plotH - ratio * plotH;
    gridHtml += `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"
            stroke="rgba(253,224,145,0.16)" stroke-dasharray="${i === 0 ? "0" : "3,3"}" stroke-width="1" />
      <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end"
            fill="rgba(253,224,145,0.75)" font-size="9.5" font-family="Montserrat, sans-serif">${formatNum(val)}</text>
    `;
  }

  // X ekseni gün etiketleri (1, 5, 10, 15, 20, 25, son gün)
  const xTicks = [1, 5, 10, 15, 20, 25, daysCount].filter((d, idx, arr) => d <= daysCount && arr.indexOf(d) === idx);
  let xLabelsHtml = "";
  xTicks.forEach((d) => {
    const pt = coords[d - 1];
    if (!pt) return;
    xLabelsHtml += `
      <text x="${pt.x.toFixed(1)}" y="${H - 7}" text-anchor="middle"
            fill="rgba(253,224,145,0.75)" font-size="9.5" font-family="Montserrat, sans-serif">${d}</text>
    `;
  });

  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaPoints = `${padL},${padT + plotH} ${linePoints} ${(padL + plotW).toFixed(1)},${padT + plotH}`;

  const dotsHtml = coords
    .filter((c) => c.val > 0)
    .map((c) => `
      <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.2"
              fill="${lineCol}" stroke="#540A06" stroke-width="1.4">
        <title>${c.day}. gün: ${formatNum(c.val)}</title>
      </circle>
    `).join("");

  detailLineChart.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${lineCol}" stop-opacity="0.32" />
          <stop offset="100%" stop-color="${lineCol}" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${gridHtml}
      ${xLabelsHtml}
      <polygon points="${areaPoints}" fill="url(#chartGrad)" />
      <polyline points="${linePoints}" fill="none" stroke="${lineCol}" stroke-width="2.3"
                stroke-linecap="round" stroke-linejoin="round" />
      ${dotsHtml}
    </svg>
  `;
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

function renderArchivedHabits() {
  archivedHabitsBox.innerHTML = "";
  const habits = store.getHabits();
  const ids = store.getArchivedHabitIds();
  if (!ids.length) {
    archivedHabitsBox.innerHTML = `<div class="settings-meta" style="margin:0;">Arşivlenmiş şık yok.</div>`;
    return;
  }
  ids.forEach((id) => {
    const h = habits[id];
    const row = document.createElement("div");
    row.className = "test-day-row";
    row.innerHTML = `<span>${h.name}</span><span style="opacity:0.85;">Geri Al ↺</span>`;
    row.onclick = () => store.setHabitArchived(id, false);
    archivedHabitsBox.appendChild(row);
  });
}

function renderAll() {
  renderProfileButtons();
  renderThreeDays();
  renderHabits();
  renderExtras();
  renderNote();
  if (activeTab === "monthly") renderMonthly();
  if (activeTab === "settings") {
    renderTagTester();
    renderArchivedHabits();
  }
}

// Başlatma
store.init({
  onChange: () => renderAll(),
  onSync: (state, text) => setSyncState(state, text),
  onCache: (text) => { cacheStatus.innerText = text; }
});
