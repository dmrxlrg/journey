const firebaseConfig = {
  apiKey: "AIzaSyDQaPmma7Em8VaqUPwd-MDSeNfN8LnOOLk",
  authDomain: "journey-v1-2.firebaseapp.com",
  databaseURL: "https://journey-v1-2-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "journey-v1-2",
  storageBucket: "journey-v1-2.firebasestorage.app",
  messagingSenderId: "998919702910",
  appId: "1:998919702910:web:7762e650a4fe667bf88b2f",
  measurementId: "G-XS1368F2M5"
};

export const PRESET_COLORS = [
  "#34C759", "#0A84FF", "#FF9F0A", "#BF5AF2",
  "#FF375F", "#FFD60A", "#64D2FF", "#6D0E09"
];

export const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0]; // Pzt=1 ... Cmt=6, Paz=0
export const CUSTOM_ICON_NAMES = Array.from({ length: 12 }, (_, i) => `habit${i + 1}.png`);

const DEFAULT_USER = "demir";
const ACTIVE_USER_KEY = "journey_v1_2_active_user";

export const normalizeUsername = (raw) => {
  const cleaned = String(raw || DEFAULT_USER).trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return cleaned || DEFAULT_USER;
};

export const normalizeTagKey = (raw) => {
  const trMap = { "ç": "c", "ğ": "g", "ı": "i", "İ": "i", "ö": "o", "ş": "s", "ü": "u" };
  return String(raw || "")
    .trim()
    .replace(/[çğıİöşü]/g, (ch) => trMap[ch] || ch)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
};

export const toDateStr = (dt) => {
  const d = new Date(dt);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const parseDateStr = (str) => {
  const [y, m, d] = String(str).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

export const addDays = (str, delta) => {
  const d = parseDateStr(str);
  d.setDate(d.getDate() + delta);
  return toDateStr(d);
};

export const normalizeHabit = (raw, index = 0) => {
  const item = raw && typeof raw === "object" ? raw : {};
  const rawDays = Array.isArray(item.days)
    ? item.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    : ALL_WEEKDAYS;
  const importance = Number.isFinite(Number(item.importance))
    ? Math.min(10, Math.max(0, Number(item.importance)))
    : 5;

  return {
    name: String(item.name || "").trim(),
    color: item.color || PRESET_COLORS[0],
    type: item.type === "numeric" ? "numeric" : "boolean",
    unit: typeof item.unit === "string" ? item.unit : "",
    target: typeof item.target === "number" ? item.target : null,
    step: typeof item.step === "number" && item.step > 0 ? item.step : 1,
    icon: typeof item.icon === "string" ? item.icon.trim() : "",
    days: rawDays.length ? Array.from(new Set(rawDays)) : [...ALL_WEEKDAYS],
    importance,
    polarity: item.polarity === "negative" ? "negative" : "positive",
    order: typeof item.order === "number" ? item.order : index,
    archived: Boolean(item.archived),
    createdAt: typeof item.createdAt === "number" ? item.createdAt : 0
  };
};

export const normalizeExtra = (raw) => {
  const item = raw && typeof raw === "object" ? raw : { text: String(raw || "") };
  const text = String(item.text || "").trim();
  return {
    text,
    tagKey: item.tagKey || normalizeTagKey(text),
    createdAt: typeof item.createdAt === "number" ? item.createdAt : 0
  };
};

export const normalizeLog = (raw) => {
  const item = raw && typeof raw === "object" ? raw : {};
  const normExtras = {};
  if (item.extras && typeof item.extras === "object") {
    Object.entries(item.extras).forEach(([id, val]) => {
      const ex = normalizeExtra(val);
      if (ex.text) normExtras[id] = ex;
    });
  }
  return {
    checks: item.checks && typeof item.checks === "object" ? item.checks : {},
    values: item.values && typeof item.values === "object" ? item.values : {},
    extras: normExtras,
    note: typeof item.note === "string" ? item.note : "",
    updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : 0
  };
};

const makeLocalId = () => `loc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

let activeUser = (() => {
  try { return normalizeUsername(localStorage.getItem(ACTIVE_USER_KEY) || DEFAULT_USER); }
  catch { return DEFAULT_USER; }
})();

let habits = {};
let allLogs = {};
let db = null;
let fb = null;
let unsubscribeUser = null;
let callbacks = { onChange: () => {}, onSync: () => {}, onCache: () => {} };

export const store = {
  getActiveUser: () => activeUser,
  getHabits: () => habits,
  getLogs: () => allLogs,
  isOnlineDb: () => Boolean(db && fb),

  init(cbs) {
    callbacks = { ...callbacks, ...cbs };
    this.connectActiveUser();
    this.initFirebase();
  },

  async initFirebase() {
    callbacks.onSync("", "Bağlanıyor...");
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (!db || !fb) callbacks.onSync("err", "Çevrimdışı (Yerel)");
    }, 6000);

    try {
      const [{ initializeApp }, dbMod] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js")
      ]);
      clearTimeout(timer);
      const app = initializeApp(firebaseConfig);
      db = dbMod.getDatabase(app);
      fb = dbMod;
      this.connectActiveUser();
    } catch (err) {
      clearTimeout(timer);
      console.error("Firebase yükleme hatası:", err);
      if (!timedOut) callbacks.onSync("err", "Çevrimdışı (Yerel)");
    }
  },

  setActiveUser(nextUser) {
    const clean = normalizeUsername(nextUser);
    if (clean === activeUser) return;
    activeUser = clean;
    try { localStorage.setItem(ACTIVE_USER_KEY, activeUser); } catch {}
    this.connectActiveUser();
  },

  getUserPath(subPath = "", user = activeUser) {
    const cleanSub = String(subPath).replace(/^\/+|\/+$/g, "");
    const u = normalizeUsername(user);
    return cleanSub ? `users/${u}/${cleanSub}` : `users/${u}`;
  },

  getCacheKey(user = activeUser) {
    return `journey_v1_2_${normalizeUsername(user)}`;
  },

  saveCache() {
    try {
      const payload = { user: activeUser, habits, logs: allLogs, cachedAt: Date.now() };
      localStorage.setItem(this.getCacheKey(), JSON.stringify(payload));
      const t = new Date(payload.cachedAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
      callbacks.onCache(`Son yerel önbellek: ${t}`);
    } catch {
      callbacks.onCache("Yerel önbellek yazılamadı");
    }
  },

  loadCache() {
    try {
      const raw = localStorage.getItem(this.getCacheKey());
      if (!raw) {
        habits = {};
        allLogs = {};
        callbacks.onCache("Yerel önbellek boş");
        return false;
      }
      const parsed = JSON.parse(raw);
      const nextHabits = {};
      Object.entries(parsed.habits || {}).forEach(([id, val], idx) => {
        nextHabits[id] = normalizeHabit(val, idx);
      });
      const nextLogs = {};
      Object.entries(parsed.logs || {}).forEach(([dateKey, val]) => {
        nextLogs[dateKey] = normalizeLog(val);
      });
      habits = nextHabits;
      allLogs = nextLogs;
      callbacks.onCache("Yerel önbellekten yüklendi");
      return true;
    } catch {
      habits = {};
      allLogs = {};
      return false;
    }
  },

  async fetchUserSnapshot(username) {
    const u = normalizeUsername(username);
    if (u === activeUser) return { habits, logs: allLogs };
    if (db && fb) {
      try {
        const snap = await fb.get(fb.ref(db, this.getUserPath("", u)));
        const val = snap.val() || {};
        const hMap = {};
        Object.entries(val.habits || {}).forEach(([id, item], idx) => {
          hMap[id] = normalizeHabit(item, idx);
        });
        const lMap = {};
        Object.entries(val.logs || {}).forEach(([d, item]) => {
          lMap[d] = normalizeLog(item);
        });
        return { habits: hMap, logs: lMap };
      } catch {}
    }
    try {
      const raw = localStorage.getItem(this.getCacheKey(u));
      if (raw) {
        const parsed = JSON.parse(raw);
        return { habits: parsed.habits || {}, logs: parsed.logs || {} };
      }
    } catch {}
    return { habits: {}, logs: {} };
  },

  ref(subPath = "") {
    if (!db || !fb) return null;
    return fb.ref(db, this.getUserPath(subPath));
  },

  connectActiveUser() {
    if (unsubscribeUser) { unsubscribeUser(); unsubscribeUser = null; }
    this.loadCache();
    callbacks.onChange();

    if (!db || !fb) {
      callbacks.onSync("err", "Yerel mod");
      return;
    }
    callbacks.onSync("", "Bağlanıyor...");

    const unsubHabits = fb.onValue(this.ref("habits"), (snap) => {
      const rawMap = snap.val() || {};
      const nextHabits = {};
      Object.entries(rawMap).forEach(([id, val], idx) => {
        nextHabits[id] = normalizeHabit(val, idx);
      });
      habits = nextHabits;
      this.saveCache();
      callbacks.onSync("ok", "Senkron");
      callbacks.onChange();
    }, () => callbacks.onSync("err", "Çevrimdışı / Hata"));

    const unsubLogs = fb.onValue(this.ref("logs"), (snap) => {
      const rawMap = snap.val() || {};
      const nextLogs = {};
      Object.entries(rawMap).forEach(([dateKey, val]) => {
        nextLogs[dateKey] = normalizeLog(val);
      });
      allLogs = nextLogs;
      this.saveCache();
      callbacks.onSync("ok", "Senkron");
      callbacks.onChange();
    }, () => callbacks.onSync("err", "Çevrimdışı / Hata"));

    unsubscribeUser = () => { unsubHabits(); unsubLogs(); };
  },

  ensureLocalLog(dateStr) {
    if (!allLogs[dateStr]) allLogs[dateStr] = normalizeLog({});
    return allLogs[dateStr];
  },

  getOrderedHabitIds(hMap = habits) {
    return Object.keys(hMap)
      .filter((id) => !hMap[id].archived)
      .sort((a, b) => (hMap[a].order ?? 0) - (hMap[b].order ?? 0) || (hMap[a].createdAt ?? 0) - (hMap[b].createdAt ?? 0));
  },

  getArchivedHabitIds() {
    return Object.keys(habits)
      .filter((id) => habits[id].archived)
      .sort((a, b) => (habits[a].order ?? 0) - (habits[b].order ?? 0));
  },

  isHabitActiveOnDate(habit, dateStr) {
    if (!habit) return false;
    const days = Array.isArray(habit.days) && habit.days.length ? habit.days : ALL_WEEKDAYS;
    const dow = parseDateStr(dateStr).getDay();
    return days.includes(dow);
  },

  isHabitCompletedOnDate(habitId, habit, log) {
    if (!habit) return false;
    const isNeg = habit.polarity === "negative";
    if (habit.type === "numeric") {
      const x = Number(log?.values?.[habitId] || 0);
      const T = Number(habit.target || 0);
      if (isNeg) return T > 0 ? x < T : x === 0;
      return T > 0 ? x >= T : x > 0;
    }
    const checked = Boolean(log?.checks?.[habitId]);
    return isNeg ? !checked : checked;
  },

   getHabitStreak(habitId, refDateStr = toDateStr(new Date()), hMap = habits, lMap = allLogs) {
    const h = hMap[habitId];
    if (!h) return { current: 0, longest: 0 };

    const todayStr = toDateStr(new Date());
    const logDates = Object.keys(lMap).sort();
    const earliestLog = logDates[0] || todayStr;
    const createdStr = h.createdAt ? toDateStr(new Date(h.createdAt)) : earliestLog;
    const startStr = createdStr < earliestLog ? createdStr : earliestLog;

    // En uzun seri (rekor) — yalnızca bugüne kadar olan günler
    let longest = 0;
    let run = 0;
    let walk = startStr;
    for (let guard = 0; guard < 1500 && walk <= todayStr; guard++) {
      if (this.isHabitActiveOnDate(h, walk)) {
        const log = lMap[walk];
        const done = log ? this.isHabitCompletedOnDate(habitId, h, log) : false;
        if (done) {
          run++;
          if (run > longest) longest = run;
        } else {
          run = 0;
        }
      }
      walk = addDays(walk, 1);
    }

    // Gelecek günlerde güncel seri gösterme
    if (refDateStr > todayStr) {
      return { current: 0, longest };
    }

    // Güncel seri (seçili günden geriye doğru aktif günler)
    let current = 0;
    let cursor = refDateStr;
    for (let guard = 0; guard < 730; guard++) {
      if (cursor < startStr && !lMap[cursor]) break;
      if (this.isHabitActiveOnDate(h, cursor)) {
        const log = lMap[cursor];
        const done = log ? this.isHabitCompletedOnDate(habitId, h, log) : false;
        if (done) {
          current++;
        } else if (cursor === todayStr) {
          // Sadece gerçek bugünde henüz yapılmadıysa dünkü seriyi koru
        } else {
          break;
        }
      }
      cursor = addDays(cursor, -1);
    }

    if (current > longest) longest = current;
    return { current, longest };
  },

    // En uzun seri (rekor)
    let longest = current;
    let run = 0;
    let walk = startStr;
    for (let guard = 0; guard < 1500 && walk <= refDateStr; guard++) {
      if (this.isHabitActiveOnDate(h, walk)) {
        const log = lMap[walk];
        const done = log ? this.isHabitCompletedOnDate(habitId, h, log) : false;
        if (done) {
          run++;
          if (run > longest) longest = run;
        } else {
          run = 0;
        }
      }
      walk = addDays(walk, 1);
    }

    return { current, longest };
  },

  calculateHabitDayScore(habitId, habit, log) {
    const w = Number(habit?.importance) || 0;
    if (w <= 0) return 0;

    const sign = habit.polarity === "negative" ? -1 : 1;

    if (habit.type === "numeric") {
      const x = Math.max(0, Number(log?.values?.[habitId]) || 0);
      const T = Number(habit.target) || 0;
      if (T <= 0 || x === 0) return 0;
      const base = 10 * w * (x / T);
      const bonus = x >= T ? 2 * w : 0;
      return sign * (base + bonus);
    }

    const checked = Boolean(log?.checks?.[habitId]);
    return checked ? sign * 10 * w : 0;
  },

  calculateDayScore(dateStr, hMap = habits, lMap = allLogs) {
    const log = lMap[dateStr] || {};
    let total = 0;

    this.getOrderedHabitIds(hMap).forEach((id) => {
      const h = hMap[id];
      if (!this.isHabitActiveOnDate(h, dateStr)) return;
      total += this.calculateHabitDayScore(id, h, log);
    });

    return Math.round(total * 10) / 10;
  },

  calculateWeekScore(anyDateStr, hMap = habits, lMap = allLogs) {
    const dt = parseDateStr(anyDateStr);
    const dow = dt.getDay();
    const diffToMonday = dow === 0 ? -6 : 1 - dow;
    const mondayStr = addDays(anyDateStr, diffToMonday);

    let total = 0;
    for (let i = 0; i < 7; i++) {
      total += this.calculateDayScore(addDays(mondayStr, i), hMap, lMap);
    }
    return Math.round(total * 10) / 10;
  },

  getAllTagStats(lMap = allLogs) {
    const map = new Map();
    Object.entries(lMap).forEach(([dateStr, log]) => {
      const seenInDay = new Set();
      Object.values(log.extras || {}).forEach((ex) => {
        const key = ex.tagKey || normalizeTagKey(ex.text);
        if (!key || seenInDay.has(key)) return;
        seenInDay.add(key);
        if (!map.has(key)) map.set(key, { tagKey: key, label: ex.text, dates: [] });
        map.get(key).dates.push(dateStr);
      });
    });
    return Array.from(map.values())
      .map((item) => ({ ...item, dates: item.dates.sort().reverse() }))
      .sort((a, b) => b.dates.length - a.dates.length || a.label.localeCompare(b.label, "tr"));
  },

  getDaysByTag(tagKey) {
    const key = normalizeTagKey(tagKey);
    const found = this.getAllTagStats().find((t) => t.tagKey === key);
    return found ? found.dates : [];
  },

  async addHabit({
    name,
    color,
    type = "boolean",
    unit = "",
    target = null,
    step = 1,
    icon = "",
    days = ALL_WEEKDAYS,
    importance = 5,
    polarity = "positive"
  }) {
    const now = Date.now();
    const nextOrder = Object.keys(habits).length;
    const payload = normalizeHabit({
      name,
      color,
      type: type === "numeric" ? "numeric" : "boolean",
      unit: String(unit || "").trim(),
      target: target !== null && target !== "" && !Number.isNaN(Number(target)) ? Number(target) : null,
      step: step && Number(step) > 0 ? Number(step) : 1,
      icon: String(icon || "").trim(),
      days,
      importance,
      polarity,
      order: nextOrder,
      archived: false,
      createdAt: now
    }, nextOrder);
    const newId = db && fb ? fb.push(this.ref("habits")).key : makeLocalId();
    habits[newId] = payload;
    this.saveCache();
    callbacks.onChange();
    if (db && fb) await fb.set(this.ref(`habits/${newId}`), payload);
  },

  async updateHabitMeta(habitId, { days, importance, polarity, icon }) {
    const h = habits[habitId];
    if (!h) return;
    const updated = normalizeHabit({
      ...h,
      days: Array.isArray(days) ? days : h.days,
      importance: importance !== undefined ? importance : h.importance,
      polarity: polarity || h.polarity,
      icon: icon !== undefined ? String(icon).trim() : h.icon
    }, h.order);
    habits[habitId] = updated;
    this.saveCache();
    callbacks.onChange();
    if (db && fb) await fb.set(this.ref(`habits/${habitId}`), updated);
  },

  async updateNumericValue(dateStr, habitId, nextVal) {
    const h = habits[habitId];
    if (!h) return;
    const cleanVal = Math.max(0, Math.round(Number(nextVal || 0) * 100) / 100);
    const isDone = h.target ? cleanVal >= h.target : cleanVal > 0;
    const now = Date.now();
    const log = this.ensureLocalLog(dateStr);
    log.values[habitId] = cleanVal;
    log.checks[habitId] = isDone;
    log.updatedAt = now;
    this.saveCache();
    callbacks.onChange();
    if (db && fb) {
      await fb.set(this.ref(`logs/${dateStr}/values/${habitId}`), cleanVal);
      await fb.set(this.ref(`logs/${dateStr}/checks/${habitId}`), isDone);
      await fb.set(this.ref(`logs/${dateStr}/updatedAt`), now);
    }
  },

  async moveHabit(habitId, direction) {
    const ids = this.getOrderedHabitIds();
    const idx = ids.indexOf(habitId);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= ids.length) return;

    [ids[idx], ids[swapIdx]] = [ids[swapIdx], ids[idx]];
    ids.forEach((id, i) => {
      habits[id].order = i;
    });

    this.saveCache();
    callbacks.onChange();

    if (db && fb) {
      await Promise.all(
        ids.map((id, i) => fb.set(this.ref(`habits/${id}/order`), i))
      );
    }
  },

  async setHabitArchived(habitId, archived) {
    if (!habits[habitId]) return;
    habits[habitId].archived = Boolean(archived);
    this.saveCache();
    callbacks.onChange();
    if (db && fb) await fb.set(this.ref(`habits/${habitId}/archived`), Boolean(archived));
  },

  async restoreHabit(habitId, payload) {
    habits[habitId] = normalizeHabit(payload);
    this.saveCache();
    callbacks.onChange();
    if (db && fb) await fb.set(this.ref(`habits/${habitId}`), habits[habitId]);
  },

  async removeHabit(habitId) {
    delete habits[habitId];
    this.saveCache();
    callbacks.onChange();
    if (db && fb) await fb.remove(this.ref(`habits/${habitId}`));
  },

  async toggleHabitCheck(dateStr, habitId, nextValue) {
    const now = Date.now();
    const log = this.ensureLocalLog(dateStr);
    log.checks[habitId] = Boolean(nextValue);
    log.updatedAt = now;
    this.saveCache();
    callbacks.onChange();
    if (db && fb) {
      await fb.set(this.ref(`logs/${dateStr}/checks/${habitId}`), Boolean(nextValue));
      await fb.set(this.ref(`logs/${dateStr}/updatedAt`), now);
    }
  },

  async addExtra(dateStr, text) {
    const cleanText = String(text || "").trim();
    const tagKey = normalizeTagKey(cleanText);
    if (!cleanText || !tagKey) return;
    const log = this.ensureLocalLog(dateStr);
    if (Object.values(log.extras || {}).some((ex) => ex.tagKey === tagKey)) return;

    const now = Date.now();
    const payload = { text: cleanText, tagKey, createdAt: now };
    const newId = db && fb ? fb.push(this.ref(`logs/${dateStr}/extras`)).key : makeLocalId();
    log.extras[newId] = payload;
    log.updatedAt = now;
    this.saveCache();
    callbacks.onChange();
    if (db && fb) {
      await fb.set(this.ref(`logs/${dateStr}/extras/${newId}`), payload);
      await fb.set(this.ref(`logs/${dateStr}/updatedAt`), now);
    }
  },

  async restoreExtra(dateStr, extraId, payload) {
    const now = Date.now();
    const log = this.ensureLocalLog(dateStr);
    log.extras[extraId] = normalizeExtra(payload);
    log.updatedAt = now;
    this.saveCache();
    callbacks.onChange();
    if (db && fb) {
      await fb.set(this.ref(`logs/${dateStr}/extras/${extraId}`), log.extras[extraId]);
      await fb.set(this.ref(`logs/${dateStr}/updatedAt`), now);
    }
  },

  async removeExtra(dateStr, extraId) {
    const now = Date.now();
    const log = this.ensureLocalLog(dateStr);
    delete log.extras[extraId];
    log.updatedAt = now;
    this.saveCache();
    callbacks.onChange();
    if (db && fb) {
      await fb.remove(this.ref(`logs/${dateStr}/extras/${extraId}`));
      await fb.set(this.ref(`logs/${dateStr}/updatedAt`), now);
    }
  },

  async saveNote(dateStr, value) {
    const now = Date.now();
    const log = this.ensureLocalLog(dateStr);
    log.note = value;
    log.updatedAt = now;
    this.saveCache();
    if (db && fb) {
      await fb.set(this.ref(`logs/${dateStr}/note`), value);
      await fb.set(this.ref(`logs/${dateStr}/updatedAt`), now);
    }
  },

  async replaceAllUserData(importedHabits, importedLogs) {
    habits = importedHabits;
    allLogs = importedLogs;
    this.saveCache();
    callbacks.onChange();
    if (db && fb) {
      await fb.set(this.ref("habits"), importedHabits);
      await fb.set(this.ref("logs"), importedLogs);
    }
  }
};
