import {
  store, PRESET_COLORS, ALL_WEEKDAYS, CUSTOM_ICON_NAMES,
  toDateStr, parseDateStr, addDays, normalizeHabit, normalizeLog
} from "./store.js";

let activeTab = "daily";
let monthlyMode = "general";
let analyticsMode = "heatmap";
let selectedDetailKeys = [];
let selectedDate = toDateStr(new Date());
let viewMonthDate = parseDateStr(selectedDate);
viewMonthDate.setDate(1);
let selectedColor = PRESET_COLORS[0];
let selectedTestTagKey = null;
let manageOpen = false;
let editingHabitId = null;
let noteTimer = null;
let pendingNote = null;
let undoTimer = null;
let lastUndoAction = null;

// DOM Referansları
const threeDayStrip = document.getElementById("threeDayStrip");
const dailyMonthLabel = document.getElementById("dailyMonthLabel");
const dailyScoreVal = document.getElementById("dailyScoreVal");
const weeklyScoreVal = document.getElementById("weeklyScoreVal");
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
const selectAllDetailBtn = document.getElementById("selectAllDetailBtn");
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
const habitPolaritySelect = document.getElementById("habitPolaritySelect");
const numericFields = document.getElementById("numericFields");
const newHabitImportance = document.getElementById("newHabitImportance");
const newHabitImportanceVal = document.getElementById("newHabitImportanceVal");
const newHabitDays = document.getElementById("newHabitDays");
const newHabitIconPicker = document.getElementById("newHabitIconPicker");
const newHabitIconInput = document.getElementById("newHabitIconInput");
const archivedHabitsBox = document.getElementById("archivedHabitsBox");

// Modal DOM
const habitMetaModal = document.getElementById("habitMetaModal");
const editMetaTitle = document.getElementById("editMetaTitle");
const editPolaritySelect = document.getElementById("editPolaritySelect");
const editImportanceInput = document.getElementById("editImportanceInput");
const editImportanceVal = document.getElementById("editImportanceVal");
const editHabitDays = document.getElementById("editHabitDays");
const editHabitIconPicker = document.getElementById("editHabitIconPicker");
const editHabitIconInput = document.getElementById("editHabitIconInput");
const cancelMetaBtn = document.getElementById("cancelMetaBtn");
const saveMetaBtn = document.getElementById("saveMetaBtn");

// Analiz DOM
const analyticsSubTabs = document.getElementById("analyticsSubTabs");
const heatmapSection = document.getElementById("heatmapSection");
const wrappedSection = document.getElementById("wrappedSection");
const hmFilterSelect = document.getElementById("hmFilterSelect");
const hmRangeSelect = document.getElementById("hmRangeSelect");
const hmStatsText = document.getElementById("hmStatsText");
const heatmapGrid = document.getElementById("heatmapGrid");
const wrappedPeriodSelect = document.getElementById("wrappedPeriodSelect");
const wrappedCards = document.getElementById("wrappedCards");
const compareBox = document.getElementById("compareBox");

// Faz 6: Global Hata Yakalama
function setSyncState(state, text) {
  syncDot.className = "sync-dot " + state;
  syncText.innerText = text;
}

window.addEventListener("error", (e) => {
  setSyncState("err", `Hata: ${e.message || "Bilinmeyen"}`);
});
window.addEventListener("unhandledrejection", (e) => {
  const msg = e.reason?.message || String(e.reason || "İşlem hatası");
  setSyncState("err", `Hata: ${msg.slice(0, 36)}`);
});

// Yardımcılar
function normalizeHex(hex) {
  return String(hex || "").trim().toLowerCase();
}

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

function formatScore(n) {
  const val = Math.round(Number(n || 0) * 10) / 10;
  const text = Number.isInteger(val) ? String(val) : String(val).replace(".", ",");
  return val > 0 ? `+${text}` : text;
}

// Faz 5: Custom PNG İkon Seçici (habit1.png, habit2.png ...)
function buildIconPicker(container, inputEl) {
  container.innerHTML = "";

  const noneBtn = document.createElement("button");
  noneBtn.type = "button";
  noneBtn.className = "icon-pick-btn active";
  noneBtn.dataset.icon = "";
  noneBtn.innerText = "Kare";
  noneBtn.onclick = () => {
    inputEl.value = "";
    syncIconPickerActive(container, "");
  };
  container.appendChild(noneBtn);

  CUSTOM_ICON_NAMES.forEach((fname) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "icon-pick-btn";
    btn.dataset.icon = fname;
    btn.title = fname;

    const img = document.createElement("img");
    img.src = `./${fname}`;
    img.alt = fname;
    img.onerror = () => {
      // Dosya henüz repoya yüklenmediyse numarasını göster
      btn.innerText = fname.replace("habit", "").replace(".png", "");
    };
    btn.appendChild(img);

    btn.onclick = () => {
      inputEl.value = fname;
      syncIconPickerActive(container, fname);
    };
    container.appendChild(btn);
  });

  inputEl.oninput = () => syncIconPickerActive(container, inputEl.value.trim());
}

function syncIconPickerActive(container, currentVal) {
  container.querySelectorAll(".icon-pick-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.icon === currentVal);
  });
}

buildIconPicker(newHabitIconPicker, newHabitIconInput);
buildIconPicker(editHabitIconPicker, editHabitIconInput);

// Gün & Önem Yardımcıları
function getSelectedDaysFromContainer(container) {
  return Array.from(container.querySelectorAll(".day-pill.active"))
    .map((btn) => Number(btn.dataset.day));
}

function bindWeekdayPicker(container) {
  container.querySelectorAll(".day-pill").forEach((btn) => {
    btn.onclick = () => btn.classList.toggle("active");
  });
}

bindWeekdayPicker(newHabitDays);
bindWeekdayPicker(editHabitDays);

newHabitImportance.oninput = () => { newHabitImportanceVal.innerText = newHabitImportance.value; };
editImportanceInput.oninput = () => { editImportanceVal.innerText = editImportanceInput.value; };

function openHabitMetaModal(habitId) {
  const h = store.getHabits()[habitId];
  if (!h) return;
  editingHabitId = habitId;
  editMetaTitle.innerText = `${h.name} — Ayarlar`;
  editPolaritySelect.value = h.polarity === "negative" ? "negative" : "positive";
  editImportanceInput.value = String(h.importance ?? 5);
  editImportanceVal.innerText = String(h.importance ?? 5);
  editHabitIconInput.value = h.icon || "";
  syncIconPickerActive(editHabitIconPicker, h.icon || "");

  const activeDays = Array.isArray(h.days) && h.days.length ? h.days : ALL_WEEKDAYS;
  editHabitDays.querySelectorAll(".day-pill").forEach((btn) => {
    btn.classList.toggle("active", activeDays.includes(Number(btn.dataset.day)));
  });

  habitMetaModal.style.display = "flex";
}

function closeHabitMetaModal() {
  editingHabitId = null;
  habitMetaModal.style.display = "none";
}

cancelMetaBtn.onclick = closeHabitMetaModal;
habitMetaModal.onclick = (e) => { if (e.target === habitMetaModal) closeHabitMetaModal(); };

saveMetaBtn.onclick = async () => {
  if (!editingHabitId) return;
  const days = getSelectedDaysFromContainer(editHabitDays);
  if (!days.length) {
    alert("En az 1 gün seçmelisin.");
    return;
  }
  await store.updateHabitMeta(editingHabitId, {
    days,
    importance: Number(editImportanceInput.value),
    polarity: editPolaritySelect.value,
    icon: editHabitIconInput.value.trim()
  });
  closeHabitMetaModal();
};

function getUsedHabitColors() {
  const habits = store.getHabits();
  const used = new Set();
  Object.values(habits).forEach((h) => {
    if (!h.archived && h.color) used.add(normalizeHex(h.color));
  });
  return used;
}

function pickAvailableColor(preferredHex = null) {
  const used = getUsedHabitColors();
  const pref = normalizeHex(preferredHex);
  if (pref && !used.has(pref)) return preferredHex;
  const freePreset = PRESET_COLORS.find((c) => !used.has(normalizeHex(c)));
  if (freePreset) return freePreset;
  for (let i = 0; i < 30; i++) {
    const rand = "#" + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");
    if (!used.has(rand)) return rand;
  }
  return PRESET_COLORS[0];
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
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPendingNote(); });
window.addEventListener("pagehide", () => flushPendingNote());
window.addEventListener("online", () => {
  if (store.isOnlineDb()) { setSyncState("ok", "Senkron"); flushPendingNote(); }
  else store.initFirebase();
});
window.addEventListener("offline", () => setSyncState("err", "Çevrimdışı (Yerel)"));

// Sekme Geçişleri
function switchTab(tabName) {
  flushPendingNote();
  activeTab = tabName;
  document.getElementById("viewDaily").classList.toggle("active", tabName === "daily");
  document.getElementById("viewMonthly").classList.toggle("active", tabName === "monthly");
  document.getElementById("viewAnalytics").classList.toggle("active", tabName === "analytics");
  document.getElementById("viewSettings").classList.toggle("active", tabName === "settings");
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  if (tabName === "monthly") renderMonthly();
  if (tabName === "analytics") renderAnalytics();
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

analyticsSubTabs.querySelectorAll(".sub-tab-btn").forEach((btn) => {
  btn.onclick = () => {
    analyticsMode = btn.dataset.amode;
    analyticsSubTabs.querySelectorAll(".sub-tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.amode === analyticsMode);
    });
    renderAnalytics();
  };
});

hmFilterSelect.onchange = () => renderHeatmap();
hmRangeSelect.onchange = () => renderHeatmap();
wrappedPeriodSelect.onchange = () => renderWrapped();

selectAllDetailBtn.onclick = () => {
  const items = getDetailItems();
  if (!items.length) return;
  const allKeys = items.map((it) => it.key);
  const isAllSelected = allKeys.every((k) => selectedDetailKeys.includes(k));
  selectedDetailKeys = isAllSelected ? [] : allKeys;
  renderMonthly();
};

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
    selectedDetailKeys = [];
    store.setActiveUser(btn.dataset.user);
    renderProfileButtons();
  };
});

// Renk Paleti
let customColorInputRef = null;

function buildColorPalette() {
  colorPalette.innerHTML = `<span class="color-row-label">Renk:</span>`;
  customColorInputRef = document.createElement("input");
  customColorInputRef.type = "color";

  customColorInputRef.oninput = (e) => {
    const chosen = e.target.value;
    if (getUsedHabitColors().has(normalizeHex(chosen))) {
      alert("Bu renk başka bir şıkta kullanılıyor. Başka bir renk seç.");
      e.target.value = selectedColor;
      return;
    }
    selectedColor = chosen;
    document.querySelectorAll(".swatch").forEach((el) => el.classList.remove("selected"));
  };

  PRESET_COLORS.forEach((hex) => {
    const sw = document.createElement("div");
    sw.className = "swatch";
    sw.style.background = hex;
    sw.dataset.hex = hex;
    sw.onclick = () => {
      if (sw.classList.contains("used")) return;
      selectedColor = hex;
      customColorInputRef.value = hex;
      syncColorPaletteState();
    };
    colorPalette.appendChild(sw);
  });

  colorPalette.appendChild(customColorInputRef);
  syncColorPaletteState();
}

function syncColorPaletteState() {
  if (!customColorInputRef) return;
  const used = getUsedHabitColors();
  if (used.has(normalizeHex(selectedColor))) selectedColor = pickAvailableColor();
  customColorInputRef.value = selectedColor;

  colorPalette.querySelectorAll(".swatch").forEach((sw) => {
    const hexNorm = normalizeHex(sw.dataset.hex);
    const isUsed = used.has(hexNorm);
    sw.classList.toggle("used", isUsed);
    sw.classList.toggle("selected", !isUsed && hexNorm === normalizeHex(selectedColor));
  });
}

buildColorPalette();

// Düzenleme Paneli
toggleManageBtn.onclick = () => {
  manageOpen = !manageOpen;
  managePanel.classList.toggle("open", manageOpen);
  toggleManageBtn.classList.toggle("active", manageOpen);
  toggleManageBtn.innerText = manageOpen ? "Tamam" : "Düzenle";
  if (manageOpen) syncColorPaletteState();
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

  const days = getSelectedDaysFromContainer(newHabitDays);
  if (!days.length) { alert("En az 1 gün seçmelisin."); return; }

  const colorToUse = pickAvailableColor(selectedColor);
  await store.addHabit({
    name,
    color: colorToUse,
    type: habitTypeSelect.value,
    polarity: habitPolaritySelect.value,
    importance: Number(newHabitImportance.value),
    unit: document.getElementById("newHabitUnit").value.trim(),
    target: document.getElementById("newHabitTarget").value,
    step: document.getElementById("newHabitStep").value,
    icon: newHabitIconInput.value.trim(),
    days
  });

  nameEl.value = "";
  document.getElementById("newHabitUnit").value = "";
  document.getElementById("newHabitTarget").value = "";
  document.getElementById("newHabitStep").value = "";
  newHabitIconInput.value = "";
  syncIconPickerActive(newHabitIconPicker, "");
  habitPolaritySelect.value = "positive";
  newHabitImportance.value = "5";
  newHabitImportanceVal.innerText = "5";
  newHabitDays.querySelectorAll(".day-pill").forEach((btn) => btn.classList.add("active"));
  selectedColor = pickAvailableColor();
  syncColorPaletteState();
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

// JSON Yedekleme
document.getElementById("exportJsonBtn").onclick = async () => {
  await flushPendingNote();
  const backup = {
    app: "Journey", version: "V1.0", user: store.getActiveUser(),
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
document.getElementById("importJsonBtn").onclick = () => { importJsonInput.value = ""; importJsonInput.click(); };
importJsonInput.onchange = async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== "object" || (!parsed.habits && !parsed.logs)) {
      alert("Geçerli bir Journey JSON yedeği değil."); return;
    }
    if (!confirm(`"${store.getActiveUser()}" profilinin verileri bu yedekle değiştirilsin mi?`)) return;
    const nextHabits = {};
    Object.entries(parsed.habits || {}).forEach(([id, val], idx) => { nextHabits[id] = normalizeHabit(val, idx); });
    const nextLogs = {};
    Object.entries(parsed.logs || {}).forEach(([dateKey, val]) => { nextLogs[dateKey] = normalizeLog(val); });
    await store.replaceAllUserData(nextHabits, nextLogs);
    setSyncState("ok", "Yedek Yüklendi");
  } catch (err) {
    alert("Yedek okunamadı: " + err.message);
  }
};

// Gün & Hafta Puanı
function renderScores() {
  const dScore = store.calculateDayScore(selectedDate);
  const wScore = store.calculateWeekScore(selectedDate);
  dailyScoreVal.innerText = formatScore(dScore);
  dailyScoreVal.className = "score-val" + (dScore > 0 ? " pos" : dScore < 0 ? " neg" : "");
  weeklyScoreVal.innerText = formatScore(wScore);
  weeklyScoreVal.className = "score-val" + (wScore > 0 ? " pos" : wScore < 0 ? " neg" : "");
}

// 3 Günlük Şerit (Custom PNG İkon & Silüet + Fallback)
function buildHabitMarkerEl(h, fill) {
  const col = h.color || "#FDE091";
  if (h.icon) {
    const box = document.createElement("span");
    box.className = "habit-icon-box";
    box.title = h.name;
    const iconUrl = `./${h.icon}`;

    if (fill === 0) {
      const sil = document.createElement("span");
      sil.className = "habit-icon-sil";
      sil.style.setProperty("--sq-color", col);
      sil.style.setProperty("--icon-url", `url("${iconUrl}")`);
      box.appendChild(sil);

      // Görsel yüklenemezse otomatik kareye düş
      const probe = new Image();
      probe.onerror = () => {
        box.innerHTML = `<span class="habit-sq" style="--sq-color:${col}; --sq-fill:0%;"></span>`;
      };
      probe.src = iconUrl;
    } else {
      const img = document.createElement("img");
      img.className = "habit-icon-img " + (fill >= 100 ? "done" : "partial");
      img.src = iconUrl;
      img.alt = h.name;
      img.onerror = () => {
        box.innerHTML = `<span class="habit-sq" style="--sq-color:${col}; --sq-fill:${fill}%;"></span>`;
      };
      box.appendChild(img);
    }
    return box;
  }

  const sq = document.createElement("span");
  sq.className = "habit-sq";
  sq.style.setProperty("--sq-color", col);
  sq.style.setProperty("--sq-fill", `${fill}%`);
  sq.title = h.name;
  return sq;
}

function renderThreeDays() {
  threeDayStrip.innerHTML = "";
  const today = toDateStr(new Date());
  const centerDt = parseDateStr(selectedDate);
  dailyMonthLabel.innerText = centerDt.toLocaleDateString("tr-TR", { month: "long" }).toLocaleUpperCase("tr-TR");

  const habits = store.getHabits();
  const allLogs = store.getLogs();
  const allHabitKeys = store.getOrderedHabitIds();

  [-1, 0, 1].forEach((offset) => {
    const dStr = addDays(selectedDate, offset);
    const dt = parseDateStr(dStr);
    const isCenter = offset === 0;
    const dayChecks = (allLogs[dStr] && allLogs[dStr].checks) || {};
    const dayValues = (allLogs[dStr] && allLogs[dStr].values) || {};
    const activeKeys = allHabitKeys.filter((id) => store.isHabitActiveOnDate(habits[id], dStr));

    const dayLabel = dt.toLocaleDateString("tr-TR", { weekday: isCenter ? "long" : "short" }).toLocaleUpperCase("tr-TR");
    const card = document.createElement("div");
    card.className = "day-card" + (isCenter ? " center-day" : "") + (dStr === today ? " is-today" : "");

    const nameEl = document.createElement("div");
    nameEl.className = "day-name";
    nameEl.innerText = dayLabel;
    const numEl = document.createElement("div");
    numEl.className = "day-num";
    numEl.innerText = dt.getDate();
    card.appendChild(nameEl);
    card.appendChild(numEl);

    if (activeKeys.length) {
      const wrap = document.createElement("div");
      wrap.className = "sq-wrap";
      activeKeys.forEach((id) => {
        const h = habits[id];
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
        wrap.appendChild(buildHabitMarkerEl(h, fill));
      });
      card.appendChild(wrap);
    }

    const isPast = dStr < today;
    const hasAnyActivity = Object.values(dayChecks).some(Boolean)
      || Object.values(dayValues).some((v) => Number(v) > 0)
      || Boolean(allLogs[dStr]?.note?.trim())
      || Object.keys(allLogs[dStr]?.extras || {}).length > 0;

    if (isPast && !hasAnyActivity) {
      const miss = document.createElement("div");
      miss.className = "missing-dot";
      miss.title = "Eksik gün";
      miss.innerText = "·";
      card.appendChild(miss);
    }

    if (!isCenter) card.onclick = () => selectDay(dStr);
    threeDayStrip.appendChild(card);
  });
}

function renderHabits() {
  habitList.innerHTML = "";
  const habits = store.getHabits();
  const allLogs = store.getLogs();
  const allKeys = store.getOrderedHabitIds();

  if (!allKeys.length) {
    habitList.innerHTML = `<div class="empty-hint">Henüz sabit şık yok. "Düzenle" ile ekleyebilirsin.</div>`;
    return;
  }

  const visibleKeys = manageOpen
    ? allKeys
    : allKeys.filter((id) => store.isHabitActiveOnDate(habits[id], selectedDate));

  if (!visibleKeys.length) {
    habitList.innerHTML = `<div class="empty-hint">Bugün için aktif şık yok. "Düzenle" ile günleri değiştirebilirsin.</div>`;
    return;
  }

  const dayLog = allLogs[selectedDate] || { checks: {}, values: {} };
  visibleKeys.forEach((id) => {
    const h = habits[id];
    const col = h.color || "#34C759";
    const checked = !!(dayLog.checks && dayLog.checks[id]);
    const val = (dayLog.values && dayLog.values[id]) || 0;
    const isNeg = h.polarity === "negative";
    const streak = store.getHabitStreak(id, selectedDate);
    const metaBadge = `<span class="habit-meta-tag${isNeg ? " neg" : ""}">${isNeg ? "−" : "+"}${h.importance ?? 5}</span>`;
    const streakBadge = streak.current > 0
      ? `<span class="streak-badge" title="Rekor: ${streak.longest}">🔥${streak.current}</span>`
      : "";

    const div = document.createElement("div");
    div.className = "habit-item" + (checked ? " checked" : "");

    let rightHtml = "";
    if (manageOpen) {
      rightHtml = `
        <div class="manage-actions">
          <button class="mini-act-btn meta-btn" title="Gün / Önem / Yön / İkon">Ayar</button>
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
        ${metaBadge}
        ${streakBadge}
      </div>
      ${rightHtml}
    `;

    if (manageOpen) {
      div.querySelector(".meta-btn").onclick = (e) => { e.stopPropagation(); openHabitMetaModal(id); };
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
      div.querySelector(".minus").onclick = (e) => { e.stopPropagation(); store.updateNumericValue(selectedDate, id, val - step); };
      div.querySelector(".plus").onclick = (e) => { e.stopPropagation(); store.updateNumericValue(selectedDate, id, val + step); };
      div.querySelector(".num-val").onclick = (e) => {
        e.stopPropagation();
        const input = prompt(`${h.name} (${h.unit || "değer"}) için yeni sayı gir:`, String(val));
        if (input === null) return;
        const parsed = parseFloat(input.replace(",", ".").trim());
        if (!Number.isNaN(parsed)) store.updateNumericValue(selectedDate, id, parsed);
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

// AYLIK GÖRÜNÜM
function getDetailItems() {
  const habits = store.getHabits();
  const items = store.getOrderedHabitIds().map((id) => ({
    key: `habit:${id}`, kind: "habit", id,
    label: habits[id].name, type: habits[id].type,
    unit: habits[id].unit || "", color: habits[id].color || "#FDE091"
  }));
  store.getAllTagStats().forEach((tag) => {
    items.push({
      key: `tag:${tag.tagKey}`, kind: "tag", tagKey: tag.tagKey,
      label: `#${tag.label}`, type: "boolean", unit: "", color: "#E6C265"
    });
  });
  return items;
}

function buildItemMonthSeries(item, year, month, daysInMonth, allLogs) {
  const points = [];
  let maxVal = 0, activeDays = 0, totalVal = 0;
  const tagDaysSet = item.kind === "tag" ? new Set(store.getDaysByTag(item.tagKey)) : null;

  for (let day = 1; day <= daysInMonth; day++) {
    const dStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    let val = 0, done = false;
    if (item.type === "numeric") {
      val = Number(allLogs[dStr]?.values?.[item.id] || 0);
      done = val > 0;
    } else if (item.kind === "tag") {
      done = tagDaysSet.has(dStr);
      val = done ? 1 : 0;
    } else {
      done = Boolean(allLogs[dStr]?.checks?.[item.id]);
      val = done ? 1 : 0;
    }
    if (done) activeDays++;
    totalVal += val;
    if (val > maxVal) maxVal = val;
    points.push({ day, dStr, val, done });
  }
  return { item, points, maxVal, activeDays, totalVal };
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

  let seriesList = [];
  if (monthlyMode === "detail") {
    detailPanel.style.display = "block";
    const items = getDetailItems();
    if (!items.length) {
      selectAllDetailBtn.style.display = "none";
      detailPickerList.innerHTML = `<div class="settings-meta" style="margin:0;">Henüz şık veya etiket yok.</div>`;
      detailSummary.innerText = "";
      detailChartCard.style.display = "none";
    } else {
      selectAllDetailBtn.style.display = "inline-flex";
      const validKeys = new Set(items.map((it) => it.key));
      selectedDetailKeys = selectedDetailKeys.filter((k) => validKeys.has(k));
      if (!selectedDetailKeys.length) selectedDetailKeys = [items[0].key];

      const isAllSelected = items.every((it) => selectedDetailKeys.includes(it.key));
      selectAllDetailBtn.classList.toggle("active", isAllSelected);
      selectAllDetailBtn.innerText = isAllSelected ? "Seçimi Temizle" : "Hepsini Seç";

      const selectedItems = items.filter((it) => selectedDetailKeys.includes(it.key));
      seriesList = selectedItems.map((it) => buildItemMonthSeries(it, year, month, daysInMonth, allLogs));

      detailPickerList.innerHTML = "";
      items.forEach((it) => {
        const pill = document.createElement("button");
        pill.className = "detail-pill" + (selectedDetailKeys.includes(it.key) ? " active" : "");
        pill.innerHTML = `<span class="detail-pill-dot" style="background:${it.color};"></span><span>${it.label}</span>`;
        pill.onclick = () => {
          selectedDetailKeys = selectedDetailKeys.includes(it.key)
            ? selectedDetailKeys.filter((k) => k !== it.key)
            : [...selectedDetailKeys, it.key];
          renderMonthly();
        };
        detailPickerList.appendChild(pill);
      });
    }
  } else {
    detailPanel.style.display = "none";
  }

  for (let i = 0; i < startOffset; i++) {
    const empty = document.createElement("div");
    empty.className = "cal-cell empty";
    monthGrid.appendChild(empty);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const cell = document.createElement("div");
    cell.className = "cal-cell" + (dStr === today ? " is-today" : "");

    if (monthlyMode === "detail" && seriesList.length === 1) {
      const s = seriesList[0];
      const pt = s.points[day - 1];
      cell.classList.add("heat-cell");
      const rawColor = s.item.color.toLowerCase() === "#6d0e09" ? "#FDE091" : s.item.color;
      const rgb = hexToRgb(rawColor);

      if (s.item.type === "numeric") {
        if (pt.val > 0 && s.maxVal > 0) {
          const alpha = 0.22 + (pt.val / s.maxVal) * 0.76;
          cell.style.background = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha.toFixed(2)})`;
          cell.style.borderColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.min(1, alpha + 0.15).toFixed(2)})`;
          cell.style.color = alpha > 0.55 && isLightColor(rgb) ? "var(--ink)" : "var(--cream)";
        }
        cell.innerHTML = `<div class="cal-num" style="margin-bottom:${pt.val > 0 ? "2px" : "0"};">${day}</div>${pt.val > 0 ? `<div class="cal-val">${formatNum(pt.val)}</div>` : ""}`;
      } else {
        if (pt.done) {
          cell.style.background = rawColor;
          cell.style.borderColor = rawColor;
          cell.style.color = isLightColor(rgb) ? "var(--ink)" : "var(--cream)";
        }
        cell.innerHTML = `<div class="cal-num" style="margin:0;">${day}</div>`;
      }
    } else if (monthlyMode === "detail" && seriesList.length > 1) {
      const barsHtml = seriesList.map((s) => {
        const pt = s.points[day - 1];
        const rawColor = s.item.color.toLowerCase() === "#6d0e09" ? "#FDE091" : s.item.color;
        const pct = s.item.type === "numeric"
          ? (s.maxVal > 0 ? Math.max(0, Math.min(100, (pt.val / s.maxVal) * 100)) : 0)
          : (pt.done ? 100 : 0);
        return `<div class="cal-multi-bar"><span class="cal-multi-fill" style="width:${pct.toFixed(0)}%; background:${rawColor};"></span></div>`;
      }).join("");
      cell.innerHTML = `<div class="cal-num" style="margin-bottom:3px;">${day}</div><div class="cal-multi-bars">${barsHtml}</div>`;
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

  if (monthlyMode === "detail" && seriesList.length > 0) {
    if (seriesList.length === 1) {
      const s = seriesList[0];
      const unitTxt = s.item.unit ? ` ${s.item.unit}` : "";
      detailSummary.innerText = s.item.type === "numeric"
        ? `Bu ay ${s.activeDays} günde kayıt • Toplam: ${formatNum(s.totalVal)}${unitTxt} • En yüksek: ${formatNum(s.maxVal)}${unitTxt}`
        : `Bu ay: ${s.activeDays} / ${daysInMonth} gün`;
    } else {
      detailSummary.innerText = `${seriesList.length} öğe seçili`;
    }
    detailChartCard.style.display = "block";
    detailChartTitle.innerText = seriesList.length === 1
      ? `${seriesList[0].item.label.toLocaleUpperCase("tr-TR")} GRAFİĞİ`
      : `SEÇİLİ ${seriesList.length} ÖĞE GRAFİĞİ`;
    detailChartStats.innerText = `${daysInMonth} gün`;
    renderMultiLineChart(seriesList, daysInMonth);
  }
}

function renderMultiLineChart(seriesList, daysCount) {
  const W = 340, H = 186, padL = 36, padR = 12, padT = 14, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const isSingleNumeric = seriesList.length === 1 && seriesList[0].item.type === "numeric";
  const singleMax = isSingleNumeric ? (seriesList[0].maxVal > 0 ? seriesList[0].maxVal : 1) : 1;

  let gridHtml = "";
  for (let i = 0; i <= 3; i++) {
    const ratio = i / 3;
    const y = padT + plotH - ratio * plotH;
    const labelText = isSingleNumeric ? formatNum(singleMax * ratio) : `%${Math.round(ratio * 100)}`;
    gridHtml += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(253,224,145,0.16)" stroke-dasharray="${i === 0 ? "0" : "3,3"}" stroke-width="1" /><text x="${padL - 5}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="rgba(253,224,145,0.75)" font-size="9" font-family="Montserrat, sans-serif">${labelText}</text>`;
  }

  const xTicks = [1, 5, 10, 15, 20, 25, daysCount].filter((d, idx, arr) => d <= daysCount && arr.indexOf(d) === idx);
  const xLabelsHtml = xTicks.map((d) => {
    const x = padL + (daysCount > 1 ? ((d - 1) / (daysCount - 1)) * plotW : 0);
    return `<text x="${x.toFixed(1)}" y="${H - 7}" text-anchor="middle" fill="rgba(253,224,145,0.75)" font-size="9" font-family="Montserrat, sans-serif">${d}</text>`;
  }).join("");

  const linesHtml = seriesList.map((s) => {
    const lineCol = s.item.color.toLowerCase() === "#6d0e09" ? "#FDE091" : s.item.color;
    const denom = s.maxVal > 0 ? s.maxVal : 1;
    const coords = s.points.map((pt, i) => {
      const clamped = Math.max(0, Math.min(1, isSingleNumeric ? (pt.val / singleMax) : (pt.val / denom)));
      return {
        ...pt,
        x: padL + (daysCount > 1 ? (i / (daysCount - 1)) * plotW : 0),
        y: padT + plotH - clamped * plotH
      };
    });
    const polyPts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
    const dots = coords.filter((c) => c.val > 0).map((c) =>
      `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3" fill="${lineCol}" stroke="#540A06" stroke-width="1.3"></circle>`
    ).join("");
    return `<polyline points="${polyPts}" fill="none" stroke="${lineCol}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />${dots}`;
  }).join("");

  const legendHtml = seriesList.map((s) => {
    const lineCol = s.item.color.toLowerCase() === "#6d0e09" ? "#FDE091" : s.item.color;
    const info = s.item.type === "numeric"
      ? `Top: ${formatNum(s.totalVal)}${s.item.unit ? " " + s.item.unit : ""}`
      : `${s.activeDays}/${daysCount} gün`;
    return `<span class="chart-legend-item"><span class="chart-legend-swatch" style="background:${lineCol};"></span><span><strong>${s.item.label}</strong> (${info})</span></span>`;
  }).join("");

  detailLineChart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${gridHtml}${xLabelsHtml}${linesHtml}</svg><div class="chart-legend">${legendHtml}</div>`;
}

// FAZ 8 & 9: BAĞIMSIZ ISI HARİTASI + WRAPPED & KARŞILAŞTIRMA
function renderAnalytics() {
  heatmapSection.style.display = analyticsMode === "heatmap" ? "block" : "none";
  wrappedSection.style.display = analyticsMode === "wrapped" ? "block" : "none";
  if (analyticsMode === "heatmap") renderHeatmap();
  else renderWrapped();
}

function renderHeatmap() {
  const habits = store.getHabits();
  const allLogs = store.getLogs();
  const prevVal = hmFilterSelect.value || "all";

  hmFilterSelect.innerHTML = `<option value="all">Tüm Aktivite (Gün Puanı)</option>`;
  store.getOrderedHabitIds().forEach((id) => {
    const opt = document.createElement("option");
    opt.value = `habit:${id}`;
    opt.innerText = habits[id].name;
    hmFilterSelect.appendChild(opt);
  });
  store.getAllTagStats().forEach((tag) => {
    const opt = document.createElement("option");
    opt.value = `tag:${tag.tagKey}`;
    opt.innerText = `#${tag.label}`;
    hmFilterSelect.appendChild(opt);
  });
  if (Array.from(hmFilterSelect.options).some((o) => o.value === prevVal)) {
    hmFilterSelect.value = prevVal;
  }

  const filter = hmFilterSelect.value;
  const daysBack = Number(hmRangeSelect.value) || 90;
  const todayStr = toDateStr(new Date());
  const startStr = addDays(todayStr, -(daysBack - 1));

  const values = [];
  let maxV = 0;
  let activeCount = 0;
  const tagSet = filter.startsWith("tag:") ? new Set(store.getDaysByTag(filter.slice(4))) : null;

  for (let i = 0; i < daysBack; i++) {
    const dStr = addDays(startStr, i);
    let v = 0;
    if (filter === "all") {
      v = Math.max(0, store.calculateDayScore(dStr));
    } else if (filter.startsWith("habit:")) {
      const id = filter.slice(6);
      const h = habits[id];
      const log = allLogs[dStr];
      if (h && log) {
        v = h.type === "numeric" ? Number(log.values?.[id] || 0) : (log.checks?.[id] ? 1 : 0);
      }
    } else if (tagSet) {
      v = tagSet.has(dStr) ? 1 : 0;
    }
    if (v > 0) activeCount++;
    if (v > maxV) maxV = v;
    values.push({ dStr, v });
  }

  const baseHex = filter.startsWith("habit:") && habits[filter.slice(6)]?.color
    ? habits[filter.slice(6)].color
    : "#FDE091";
  const rgb = hexToRgb(baseHex.toLowerCase() === "#6d0e09" ? "#FDE091" : baseHex);

  heatmapGrid.innerHTML = "";
  values.forEach(({ dStr, v }) => {
    const cell = document.createElement("div");
    cell.className = "hm-cell";
    cell.title = `${dStr}: ${formatNum(v)}`;
    if (v > 0 && maxV > 0) {
      const alpha = 0.25 + (v / maxV) * 0.75;
      cell.style.background = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha.toFixed(2)})`;
    }
    cell.onclick = () => { selectDay(dStr); switchTab("daily"); };
    heatmapGrid.appendChild(cell);
  });

  hmStatsText.innerText = `Son ${daysBack} günde ${activeCount} aktif gün • En yüksek: ${formatNum(maxV)}`;
}

function computeWrappedStats(hMap, lMap, period) {
  const todayStr = toDateStr(new Date());
  const prefix = period === "month" ? todayStr.slice(0, 7) : period === "year" ? todayStr.slice(0, 4) : "";
  const dates = Object.keys(lMap).filter((d) => !prefix || d.startsWith(prefix)).sort();
  const ids = store.getOrderedHabitIds(hMap);

  let totalScore = 0;
  let bestDay = { date: "-", score: -Infinity };
  dates.forEach((d) => {
    const sc = store.calculateDayScore(d, hMap, lMap);
    totalScore += sc;
    if (sc > bestDay.score) bestDay = { date: d, score: sc };
  });

  let topStreak = { name: "-", val: 0 };
  let topHabit = { name: "-", count: 0 };
  ids.forEach((id) => {
    const st = store.getHabitStreak(id, todayStr, hMap, lMap);
    if (st.longest > topStreak.val) topStreak = { name: hMap[id].name, val: st.longest };

    let c = 0;
    dates.forEach((d) => {
      if (store.isHabitActiveOnDate(hMap[id], d) && store.isHabitCompletedOnDate(id, hMap[id], lMap[d])) c++;
    });
    if (c > topHabit.count) topHabit = { name: hMap[id].name, count: c };
  });

  const tags = store.getAllTagStats(lMap);
  return {
    activeDays: dates.length,
    totalScore: Math.round(totalScore * 10) / 10,
    bestDay: bestDay.score > -Infinity ? bestDay : { date: "-", score: 0 },
    topStreak,
    topHabit,
    topTag: tags[0] ? `#${tags[0].label} (${tags[0].dates.length})` : "Yok"
  };
}

async function renderWrapped() {
  const period = wrappedPeriodSelect.value;
  const stats = computeWrappedStats(store.getHabits(), store.getLogs(), period);

  wrappedCards.innerHTML = `
    <div class="wrapped-card">
      <div class="wrapped-kicker">TOPLAM PUAN</div>
      <div class="wrapped-val">${formatScore(stats.totalScore)}</div>
      <div class="wrapped-sub">${stats.activeDays} kayıtlı gün</div>
    </div>
    <div class="wrapped-card">
      <div class="wrapped-kicker">REKOR SERİ</div>
      <div class="wrapped-val">🔥 ${stats.topStreak.val} gün</div>
      <div class="wrapped-sub">${stats.topStreak.name}</div>
    </div>
    <div class="wrapped-card">
      <div class="wrapped-kicker">EN İSTİKRARLI</div>
      <div class="wrapped-val">${stats.topHabit.name}</div>
      <div class="wrapped-sub">${stats.topHabit.count} gün tamamlandı</div>
    </div>
    <div class="wrapped-card">
      <div class="wrapped-kicker">EN İYİ GÜN</div>
      <div class="wrapped-val">${formatScore(stats.bestDay.score)}</div>
      <div class="wrapped-sub">${stats.bestDay.date}</div>
    </div>
    <div class="wrapped-card wide">
      <div class="wrapped-kicker">ÖNE ÇIKAN ETİKET</div>
      <div class="wrapped-val">${stats.topTag}</div>
    </div>
  `;

  compareBox.innerHTML = `<div class="settings-meta" style="margin:0;">Karşılaştırılıyor...</div>`;
  const [demirSnap, gokceSnap] = await Promise.all([
    store.fetchUserSnapshot("demir"),
    store.fetchUserSnapshot("gokce")
  ]);
  const dStats = computeWrappedStats(demirSnap.habits, demirSnap.logs, period);
  const gStats = computeWrappedStats(gokceSnap.habits, gokceSnap.logs, period);

  compareBox.innerHTML = `
    <div class="compare-col">
      <div class="compare-name">DEMİR</div>
      <div class="compare-row"><span>Puan</span><strong>${formatScore(dStats.totalScore)}</strong></div>
      <div class="compare-row"><span>Rekor</span><strong>🔥 ${dStats.topStreak.val}</strong></div>
      <div class="compare-row"><span>Kayıt</span><strong>${dStats.activeDays} gün</strong></div>
    </div>
    <div class="compare-col">
      <div class="compare-name">GÖKÇE</div>
      <div class="compare-row"><span>Puan</span><strong>${formatScore(gStats.totalScore)}</strong></div>
      <div class="compare-row"><span>Rekor</span><strong>🔥 ${gStats.topStreak.val}</strong></div>
      <div class="compare-row"><span>Kayıt</span><strong>${gStats.activeDays} gün</strong></div>
    </div>
  `;
}

function renderTagTester() {
  testTagList.innerHTML = "";
  testDaysBox.innerHTML = "";
  const stats = store.getAllTagStats();
  if (!stats.length) {
    testDaysBox.innerHTML = `<div class="settings-meta" style="margin:0;">Henüz "Bugüne Özel" etiketi eklenmemiş.</div>`;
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
  syncColorPaletteState();
  renderProfileButtons();
  renderThreeDays();
  renderScores();
  renderHabits();
  renderExtras();
  renderNote();
  if (activeTab === "monthly") renderMonthly();
  if (activeTab === "analytics") renderAnalytics();
  if (activeTab === "settings") {
    renderTagTester();
    renderArchivedHabits();
  }
}

store.init({
  onChange: () => renderAll(),
  onSync: (state, text) => setSyncState(state, text),
  onCache: (text) => { cacheStatus.innerText = text; }
});
