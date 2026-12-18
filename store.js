import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, set, get, onValue, remove } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

export const PRESET_COLORS = [
  "#34C759", "#0A84FF", "#FF453A", "#FF9F0A", "#BF5AF2",
  "#64D2FF", "#FFD60A", "#FF375F", "#30D158", "#AC8E68"
];

export const CUSTOM_ICON_NAMES = [
  "jicon1.png",
  "jicon2.png",
  "jicon3.png",
  "jicon4.png",
  "jican5.png",
  "jicon6.png",
  "jicon7.png"
];

export const PRESET_ICONS = CUSTOM_ICON_NAMES.map((file, i) => ({
  id: file.replace(/\.[^.]+$/, ""),
  file,
  src: `./${file}`,
  label: `İkon ${i + 1}`
}));

const STORAGE_KEY = "journey_v04_cache_v1";
const ACTIVE_USER_KEY = "journey_active_user_v1";
const USERS = ["DEMİR", "GÖKÇE"];

const firebaseConfig = {
  // Kendi Firebase config objen burada kalsın
};

export function toDateStr(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDateStr(str) {
  const [y, m, d] = String(str).split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function addDays(dateStr, offset) {
  const dt = parseDateStr(dateStr);
  dt.setDate(dt.getDate() + offset);
  return toDateStr(dt);
}

export function normalizeTagKey(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/\s+/g, "_");
}

export function normalizeHabit(raw, index = 0) {
  const item = raw && typeof raw === "object" ? raw : {};
  const type = item.type === "numeric" ? "numeric" : "boolean";
  return {
    name: String(item.name || `Şık ${index + 1}`),
    color: item.color || PRESET_COLORS[index % PRESET_COLORS.length],
    icon: item.icon ? String(item.icon) : null,
    order: Number.isFinite(Number(item.order)) ? Number(item.order) : index,
    archived: Boolean(item.archived),
    type,
    unit: type === "numeric" ? String(item.unit || "") : "",
    target: type === "numeric" ? Math.max(0, Number(item.target) || 0) : 0,
    step: type === "numeric" ? Math.max(0.1, Number(item.step) || 1) : 1
  };
}

export function normalizeLog(raw) {
  const item = raw && typeof raw === "object" ? raw : {};
  return {
    checks: item.checks && typeof item.checks === "object" ? { ...item.checks } : {},
    values: item.values && typeof item.values === "object" ? { ...item.values } : {},
    extras: item.extras && typeof item.extras === "object" ? { ...item.extras } : {},
    note: typeof item.note === "string" ? item.note : ""
  };
}

function emptyState() {
  return {
    activeUser: USERS[0],
    habits: { DEMİR: {}, GÖKÇE: {} },
    logs: { DEMİR: {}, GÖKÇE: {} }
  };
}

class JourneyStore {
  constructor() {
    this.state = emptyState();
    this.db = null;
    this.onChange = () => {};
    this.onSync = () => {};
    this.onCache = () => {};
    this.listenersAttached = false;
  }

  getActiveUser() {
    return USERS.includes(this.state.activeUser) ? this.state.activeUser : USERS[0];
  }

  setActiveUser(user) {
    if (!USERS.includes(user)) return;
    this.state.activeUser = user;
    try { localStorage.setItem(ACTIVE_USER_KEY, user); } catch {}
    this.onChange();
    this.attachUserListeners();
  }

  getHabits() {
    return this.state.habits[this.getActiveUser()] || {};
  }

  getLogs() {
    return this.state.logs[this.getActiveUser()] || {};
  }

  getOrderedHabitIds() {
    const habits = this.getHabits();
    return Object.keys(habits)
      .filter((id) => !habits[id]?.archived)
      .sort((a, b) => (habits[a].order ?? 0) - (habits[b].order ?? 0));
  }

  getArchivedHabitIds() {
    const habits = this.getHabits();
    return Object.keys(habits)
      .filter((id) => Boolean(habits[id]?.archived))
      .sort((a, b) => (habits[a].order ?? 0) - (habits[b].order ?? 0));
  }

  isOnlineDb() {
    return Boolean(this.db);
  }

  normalizeIconPath(input) {
    if (!input) return null;
    const trimmed = String(input).trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("./") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
      return trimmed;
    }
    return `./${trimmed}`;
  }

  loadCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        this.onCache("Yerel önbellek boş");
        return;
      }
      const parsed = JSON.parse(raw);
      const next = emptyState();
      USERS.forEach((u) => {
        const rawH = parsed?.habits?.[u] || {};
        Object.entries(rawH).forEach(([id, h], idx) => {
          next.habits[u][id] = normalizeHabit(h, idx);
        });
        const rawL = parsed?.logs?.[u] || {};
        Object.entries(rawL).forEach(([dKey, l]) => {
          next.logs[u][dKey] = normalizeLog(l);
        });
      });
      const savedUser = localStorage.getItem(ACTIVE_USER_KEY);
      next.activeUser = USERS.includes(savedUser) ? savedUser : (USERS.includes(parsed?.activeUser) ? parsed.activeUser : USERS[0]);
      this.state = next;
      this.onCache("Yerel önbellek yüklendi");
    } catch {
      this.onCache("Önbellek okunamadı");
    }
  }

  persistCache() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      this.onCache("Yerelde güncel");
    } catch {}
  }

  initFirebase() {
    try {
      if (!firebaseConfig?.apiKey || !firebaseConfig?.databaseURL) {
        this.db = null;
        this.onSync("err", "Yerel Mod");
        return;
      }
      const app = initializeApp(firebaseConfig);
      this.db = getDatabase(app);
      this.onSync("ok", "Senkron");
      this.attachUserListeners();
    } catch {
      this.db = null;
      this.onSync("err", "Yerel Mod");
    }
  }

  attachUserListeners() {
    if (!this.db) return;
    const user = this.getActiveUser();
    const habitsRef = ref(this.db, `users/${user}/habits`);
    const logsRef = ref(this.db, `users/${user}/logs`);

    onValue(habitsRef, (snap) => {
      const val = snap.val() || {};
      const normalized = {};
      Object.entries(val).forEach(([id, h], idx) => {
        normalized[id] = normalizeHabit(h, idx);
      });
      this.state.habits[user] = normalized;
      this.persistCache();
      this.onChange();
      this.onSync("ok", "Senkron");
    }, () => {
      this.onSync("err", "Yerelde kayıtlı");
    });

    onValue(logsRef, (snap) => {
      const val = snap.val() || {};
      const normalized = {};
      Object.entries(val).forEach(([dKey, l]) => {
        normalized[dKey] = normalizeLog(l);
      });
      this.state.logs[user] = normalized;
      this.persistCache();
      this.onChange();
      this.onSync("ok", "Senkron");
    }, () => {
      this.onSync("err", "Yerelde kayıtlı");
    });
  }

  async init({ onChange, onSync, onCache } = {}) {
    if (onChange) this.onChange = onChange;
    if (onSync) this.onSync = onSync;
    if (onCache) this.onCache = onCache;

    this.onSync("", "Başlatılıyor...");
    this.loadCache();
    this.onChange();
    this.initFirebase();
  }

  async addHabit({ name, color, icon = null, type = "boolean", unit = "", target = 0, step = 1 }) {
    const user = this.getActiveUser();
    const id = "h_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    const current = this.state.habits[user] || {};
    const maxOrder = Object.values(current).reduce((m, h) => Math.max(m, Number(h?.order) || 0), -1);
    const habit = normalizeHabit({
      name,
      color,
      icon: this.normalizeIconPath(icon),
      order: maxOrder + 1,
      archived: false,
      type,
      unit,
      target,
      step
    });
    current[id] = habit;
    this.state.habits[user] = current;
    this.persistCache();
    this.onChange();

    if (this.db) {
      try {
        await set(ref(this.db, `users/${user}/habits/${id}`), habit);
        this.onSync("ok", "Senkron");
      } catch {
        this.onSync("err", "Yerelde kayıtlı");
      }
    }
  }

  async updateHabitIcon(habitId, iconInput) {
    const user = this.getActiveUser();
    const h = this.state.habits[user]?.[habitId];
    if (!h) return;
    const nextIcon = this.normalizeIconPath(iconInput);
    this.state.habits[user][habitId] = { ...h, icon: nextIcon };
    this.persistCache();
    this.onChange();

    if (this.db) {
      try {
        await set(ref(this.db, `users/${user}/habits/${habitId}/icon`), nextIcon);
        this.onSync("ok", "Senkron");
      } catch {
        this.onSync("err", "Yerelde kayıtlı");
      }
    }
  }

  async moveHabit(habitId, delta) {
    const ids = this.getOrderedHabitIds();
    const idx = ids.indexOf(habitId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ids.length) return;

    const user = this.getActiveUser();
    const habits = this.state.habits[user];
    const swapId = ids[targetIdx];
    const tmp = habits[habitId].order;
    habits[habitId].order = habits[swapId].order;
    habits[swapId].order = tmp;
    this.persistCache();
    this.onChange();

    if (this.db) {
      try {
        await set(ref(this.db, `users/${user}/habits/${habitId}/order`), habits[habitId].order);
        await set(ref(this.db, `users/${user}/habits/${swapId}/order`), habits[swapId].order);
      } catch {}
    }
  }

  async setHabitArchived(habitId, archived) {
    const user = this.getActiveUser();
    const h = this.state.habits[user]?.[habitId];
    if (!h) return;
    h.archived = Boolean(archived);
    this.persistCache();
    this.onChange();
    if (this.db) {
      try { await set(ref(this.db, `users/${user}/habits/${habitId}/archived`), h.archived); } catch {}
    }
  }

  async removeHabit(habitId) {
    const user = this.getActiveUser();
    delete this.state.habits[user][habitId];
    this.persistCache();
    this.onChange();
    if (this.db) {
      try { await remove(ref(this.db, `users/${user}/habits/${habitId}`)); } catch {}
    }
  }

  async restoreHabit(habitId, habitObj) {
    const user = this.getActiveUser();
    this.state.habits[user][habitId] = normalizeHabit(habitObj);
    this.persistCache();
    this.onChange();
    if (this.db) {
      try { await set(ref(this.db, `users/${user}/habits/${habitId}`), this.state.habits[user][habitId]); } catch {}
    }
  }

  ensureLog(user, dateStr) {
    if (!this.state.logs[user]) this.state.logs[user] = {};
    if (!this.state.logs[user][dateStr]) this.state.logs[user][dateStr] = normalizeLog({});
    return this.state.logs[user][dateStr];
  }

  async toggleHabitCheck(dateStr, habitId, checked) {
    const user = this.getActiveUser();
    const log = this.ensureLog(user, dateStr);
    log.checks[habitId] = Boolean(checked);
    this.persistCache();
    this.onChange();
    if (this.db) {
      try { await set(ref(this.db, `users/${user}/logs/${dateStr}/checks/${habitId}`), log.checks[habitId]); } catch {}
    }
  }

  async updateNumericValue(dateStr, habitId, nextVal) {
    const user = this.getActiveUser();
    const log = this.ensureLog(user, dateStr);
    const val = Math.max(0, Number(nextVal) || 0);
    log.values[habitId] = val;
    const target = Number(this.state.habits[user]?.[habitId]?.target) || 0;
    if (target > 0) log.checks[habitId] = val >= target;
    this.persistCache();
    this.onChange();
    if (this.db) {
      try {
        await set(ref(this.db, `users/${user}/logs/${dateStr}/values/${habitId}`), val);
        if (target > 0) await set(ref(this.db, `users/${user}/logs/${dateStr}/checks/${habitId}`), log.checks[habitId]);
      } catch {}
    }
  }

  async addExtra(dateStr, text) {
    const user = this.getActiveUser();
    const log = this.ensureLog(user, dateStr);
    const id = "e_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5);
    const tagKey = normalizeTagKey(text);
    const item = { text: String(text).trim(), tagKey };
    log.extras[id] = item;
    this.persistCache();
    this.onChange();
    if (this.db) {
      try { await set(ref(this.db, `users/${user}/logs/${dateStr}/extras/${id}`), item); } catch {}
    }
  }

  async removeExtra(dateStr, extraId) {
    const user = this.getActiveUser();
    const log = this.ensureLog(user, dateStr);
    delete log.extras[extraId];
    this.persistCache();
    this.onChange();
    if (this.db) {
      try { await remove(ref(this.db, `users/${user}/logs/${dateStr}/extras/${extraId}`)); } catch {}
    }
  }

  async restoreExtra(dateStr, extraId, item) {
    const user = this.getActiveUser();
    const log = this.ensureLog(user, dateStr);
    log.extras[extraId] = item;
    this.persistCache();
    this.onChange();
    if (this.db) {
      try { await set(ref(this.db, `users/${user}/logs/${dateStr}/extras/${extraId}`), item); } catch {}
    }
  }

  async saveNote(dateStr, value) {
    const user = this.getActiveUser();
    const log = this.ensureLog(user, dateStr);
    log.note = String(value ?? "");
    this.persistCache();
    if (this.db) {
      await set(ref(this.db, `users/${user}/logs/${dateStr}/note`), log.note);
    }
  }

  getAllTagStats() {
    const logs = this.getLogs();
    const map = new Map();
    Object.entries(logs).forEach(([dateStr, log]) => {
      Object.values(log?.extras || {}).forEach((ex) => {
        const key = ex?.tagKey || normalizeTagKey(ex?.text);
        if (!key) return;
        if (!map.has(key)) map.set(key, { tagKey: key, label: ex.text || key, dates: new Set() });
        map.get(key).dates.add(dateStr);
      });
    });
    return Array.from(map.values())
      .map((entry) => ({ ...entry, dates: Array.from(entry.dates).sort() }))
      .sort((a, b) => b.dates.length - a.dates.length);
  }

  getDaysByTag(tagKey) {
    const stats = this.getAllTagStats().find((s) => s.tagKey === tagKey);
    return stats ? stats.dates : [];
  }

  async replaceAllUserData(nextHabits, nextLogs) {
    const user = this.getActiveUser();
    this.state.habits[user] = nextHabits;
    this.state.logs[user] = nextLogs;
    this.persistCache();
    this.onChange();
    if (this.db) {
      await set(ref(this.db, `users/${user}/habits`), nextHabits);
      await set(ref(this.db, `users/${user}/logs`), nextLogs);
    }
  }
}

export const store = new JourneyStore();
