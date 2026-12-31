// View layer of the Caloric artifact. Logic in ./lib is generated from the app's TypeScript.
import { dictionaries, isLocale, localeNames, locales } from "./lib/i18n.js";
import {
  GRAMS_MAX,
  GRAMS_MIN,
  LOW_CONFIDENCE,
  clampGrams,
  isSameLocalDay,
  itemKcal,
  sumItems,
  sumMeals,
} from "./lib/nutrition.js";
import { describe, recognise } from "./recognise.js";
import { preparePhoto } from "./lib/image.js";
import { demoMeals, isDemoMeal, isDemoPhoto } from "./lib/demo.js";

const STORE_KEY = "calorie-scan:v1"; // same key and shape as the app; kept from before the rename to Caloric so saved meals keep loading
const LOCALE_KEY = "calorie-scan:lang";
const GOAL_MIN = 800;
const GOAL_MAX = 6000;
const THEME_KEY = "calorie-scan:theme";
const THEMES = ["system", "light", "dark"];
const FACTORS = [0.5, 1, 1.5, 2]; // portion chips, relative to the estimate
const FACTOR_LABELS = ["½×", "1×", "1½×", "2×"];
const SLOTS = ["breakfast", "lunch", "dinner", "snack"];
const SPREAD = 0.3; // how far a flagged, unchecked food may be off; shown as a range, not a point

const app = document.getElementById("app");
const hot = window.claude?.hot;

/* ---------- storage: this browser only; works in memory if storage is blocked ---------- */

let memory = { goal: 2000, meals: [] };
const within = (value, min, max, fallback) => {
  const x = Number(value);
  return Number.isFinite(x) && x >= min && x <= max ? x : fallback;
};
/** Saved data is untrusted: another version, another tab or a hand edit may have written it. Keep only what is well formed. */
function sanitize(raw) {
  const meals = (Array.isArray(raw?.meals) ? raw.meals : []).flatMap((meal) => {
    if (!meal || typeof meal.id !== "string" || Number.isNaN(Date.parse(meal.loggedAt))) return [];
    const items = (Array.isArray(meal.items) ? meal.items : []).flatMap((item) => {
      if (!item || typeof item.id !== "string" || typeof item.name !== "string" || !item.name.trim()) return [];
      return [{
        id: item.id,
        name: item.name.slice(0, 80),
        grams: clampGrams(Number(item.grams)),
        kcalPer100g: within(item.kcalPer100g, 0, 900, 0),
        proteinPer100g: within(item.proteinPer100g, 0, 100, 0),
        carbsPer100g: within(item.carbsPer100g, 0, 100, 0),
        fatPer100g: within(item.fatPer100g, 0, 100, 0),
      }];
    });
    if (!items.length) return [];
    const slot = SLOTS.includes(meal.slot) ? { slot: meal.slot } : {};
    return [{ id: meal.id, loggedAt: meal.loggedAt, thumbnail: typeof meal.thumbnail === "string" ? meal.thumbnail : null, items, ...slot }];
  });
  return { goal: Math.round(within(raw?.goal, GOAL_MIN, GOAL_MAX, 2000)), meals };
}
function readStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) memory = sanitize(JSON.parse(raw));
  } catch {
    /* keep the in-memory copy */
  }
  return memory;
}
function writeStore(next) {
  memory = next;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
    return true;
  } catch {
    // Storage is full: photos are the bulk of it, so let go of thumbnails older than two weeks and try once more.
    const cutoff = Date.now() - 14 * 864e5;
    const lean = { ...next, meals: next.meals.map((m) => (Date.parse(m.loggedAt) < cutoff ? { ...m, thumbnail: null } : m)) };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(lean));
      memory = lean;
      return true;
    } catch {
      return false;
    }
  }
}
function pickLocale() {
  try {
    const saved = localStorage.getItem(LOCALE_KEY);
    if (saved && isLocale(saved)) return saved;
  } catch {
    /* fall through to the browser language */
  }
  const preferred = (navigator.languages ?? [navigator.language]).map((l) => l.toLowerCase().split("-")[0]);
  return preferred.find(isLocale) ?? "en";
}

function pickTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (THEMES.includes(saved)) return saved;
  } catch {
    /* follow the device */
  }
  return "system";
}
/** "system" leaves the choice to the stylesheet's media query; an explicit theme overrides it. */
function applyTheme() {
  if (state.theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = state.theme;
}

/* ---------- days ---------- */

const dayKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const parseDay = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const longDate = (date) => date.toLocaleDateString(state.locale, { weekday: "long", day: "numeric", month: "long" });
/** Timestamp for a meal logged on a day: now for today, midday for a day being filled in afterwards. */
function stampFor(key) {
  if (!key) return new Date().toISOString();
  const date = parseDay(key);
  date.setHours(12);
  return date.toISOString();
}
const dayHash = (key) => (key ? `#day-${key}` : "#today");

/** Which meal of the day: what the person chose, else a guess from the clock. Snacks can only be chosen. */
function slotAt(date) {
  const h = date.getHours();
  return h >= 4 && h < 11 ? "breakfast" : h >= 11 && h < 16 ? "lunch" : h >= 16 && h < 22 ? "dinner" : "snack";
}
const slotOf = (meal) => (SLOTS.includes(meal.slot) ? meal.slot : slotAt(new Date(meal.loggedAt)));

/* ---------- goal calculator: Mifflin-St Jeor, answers kept in memory only ---------- */

const CALC_STEPS = ["sex", "age", "height", "weight", "activity", "aim"];
const CALC_RANGE = { age: [18, 100], height: [120, 230], weight: [35, 250] };
const ACTIVITY = { minimal: 1.2, low: 1.375, average: 1.55, high: 1.725 };
const AIM = { lose: 0.85, keep: 1, gain: 1.1 };
const newCalc = () => ({ step: 0, sex: null, age: "", height: "", weight: "", activity: null, aim: null, error: null });
function calcResult(c) {
  const base = 10 * Number(c.weight) + 6.25 * Number(c.height) - 5 * Number(c.age);
  const bmr = base + { male: 5, female: -161, skip: -78 }[c.sex];
  const maintain = bmr * ACTIVITY[c.activity];
  // Never suggest less than 1,200 kcal: below that a diet needs supervision.
  const goal = Math.min(GOAL_MAX, Math.max(1200, Math.round((maintain * AIM[c.aim]) / 50) * 50));
  return { maintain: Math.round(maintain / 10) * 10, goal };
}

/** Macro targets follow the goal: 20% of energy from protein, 50% carbs, 30% fat (4, 4 and 9 kcal per g). */
const macroTargets = (goal) => ({
  protein: Math.round((goal * 0.2) / 4),
  carbs: Math.round((goal * 0.5) / 4),
  fat: Math.round((goal * 0.3) / 9),
});

/* ---------- state ---------- */

const state = {
  locale: pickLocale(),
  theme: pickTheme(),
  view: "today", // today | scan | settings | goal
  resetAsk: false, // Settings: the reset button was pressed and is waiting for a yes or no
  calc: newCalc(),
  slot: null, // meal slot chosen in review; null until the person or the clock picks one
  describeDraft: "",
  day: null, // "YYYY-MM-DD" when a past day is open, null for today
  scanDay: null, // the day the meal in the scan flow will be logged on
  editing: null, // id of the logged meal open in the review screen
  phase: { name: "capture" }, // capture | describe | analysing | failed | review
  items: [],
  undo: null, // { type: "removed", meal } | { type: "logged", id }
  goalDraft: null,
  goalMsg: null, // { error?: string, saved?: true }
  addOpen: false,
  addDraft: { name: "", grams: "100", kcal: "" },
  addErrors: {},
  saveError: false,
};
let analysis = 0; // bumps to drop the result of a superseded estimate
let abort = null; // stops the in-flight request to Claude

const t = () => dictionaries[state.locale];
/** Screen-reader announcements go through one region that is never re-rendered; regions inside #app are replaced too often to be read reliably. */
const live = document.getElementById("live");
function say(text) {
  live.textContent = "";
  requestAnimationFrame(() => (live.textContent = text));
}
const n = (value) => new Intl.NumberFormat(state.locale).format(value);
const uuid = () => crypto.randomUUID();

/** Everything interpolated into markup goes through this: food names are typed by the person. */
const esc = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const icon = (paths, width = 2) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const ICONS = {
  camera: icon('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: icon('<path d="M15 5l-7 7 7 7"/>'),
  minus: icon('<path d="M5 12h14"/>', 2.5),
  plus: icon('<path d="M5 12h14M12 5v14"/>', 2.5),
  cutlery: icon('<path d="M7 3v8a2 2 0 004 0V3M9 11v10M17 3c-2 2-2.5 5-2.5 8H17v10"/>'),
  caution: icon('<path d="M12 3l9.5 17h-19L12 3zM12 10v4M12 17.5v.01"/>'),
  settings: icon('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>'),
  error: icon('<path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v5M12 16.5v.01"/>'),
};

const notice = (tone, title, body = "") =>
  `<div class="card notice ${tone}">${tone === "caution" ? ICONS.caution : ICONS.error}<div><p><strong>${esc(title)}</strong></p>${body ? `<p>${esc(body)}</p>` : ""}</div></div>`;

/* ---------- figures ---------- */


/** Calorie ring. Arc and number say the same thing: how much is eaten. Past the goal, a second lap starts in a darker step. */
/** One pictogram per meal of the day: sunrise, sun, moon, apple. Shared by the ring, its key and the meal headings. */
const SLOT_GLYPHS = {
  breakfast: '<path d="M5 17a7 7 0 0114 0M2 17h20M12 4v3M4.6 9.6l2 2M19.4 9.6l-2 2"/>',
  lunch: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M5.3 18.7L7 17M17 7l1.7-1.7"/>',
  dinner: '<path d="M20 14.5A8.5 8.5 0 119.5 4a6.5 6.5 0 0010.5 10.5z"/>',
  snack: '<path d="M12 8.5c-2.2-1.9-6.5-.9-6.5 4 0 4.3 3.3 8.3 6.5 6 3.2 2.3 6.5-1.7 6.5-6 0-4.9-4.3-5.9-6.5-4zM12 8.5c0-2.2 1-3.7 3-4.5"/>',
};
const slotIcon = (slot) => `<span class="key-icon slot-${slot}" aria-hidden="true">${icon(SLOT_GLYPHS[slot])}</span>`;

/** Ring geometry in a 208 box: a thick band cut into blocks with softly rounded corners and thin, even gaps. */
const RING = { outer: 100, inner: 68, corner: 6, gap: 5, mid: 84 };

/**
 * Block shapes for the ring. Each block is drawn smaller by the corner radius and gets a round-joined outline of the same
 * colour, which is what rounds its corners. A very small share is widened to the smallest block that can be drawn.
 */
function ringSectors(parts) {
  const ro = RING.outer - RING.corner;
  const ri = RING.inner + RING.corner;
  const edge = RING.gap / 2 + RING.corner;
  const least = (2 * edge) / ri + 0.04;
  const total = parts.reduce((a, part) => a + part.kcal, 0);
  const raw = parts.map((part) => Math.max(least, (part.kcal / total) * Math.PI * 2));
  const scale = (Math.PI * 2) / raw.reduce((a, b) => a + b, 0);
  const point = (r, angle) => `${(104 + r * Math.sin(angle)).toFixed(2)} ${(104 - r * Math.cos(angle)).toFixed(2)}`;
  let at = 0;
  return parts.map((part, i) => {
    const from = at;
    const to = (at += Math.max(least, raw[i] * scale));
    const [o0, o1, i0, i1] = [from + edge / ro, to - edge / ro, from + edge / ri, to - edge / ri];
    return {
      ...part,
      from,
      to,
      d: `M${point(ro, o0)}A${ro} ${ro} 0 ${o1 - o0 > Math.PI ? 1 : 0} 1 ${point(ro, o1)}L${point(ri, i1)}A${ri} ${ri} 0 ${i1 - i0 > Math.PI ? 1 : 0} 0 ${point(ri, i0)}Z`,
    };
  });
}

/**
 * The day as a segmented ring: one segment per meal of the day, sized by its calories, and a neutral segment for what is left.
 * Over the goal the ring is simply full and the segments share it; the line under the ring says by how much.
 */
function ring(eaten, goal, meals) {
  const d = t().today;
  const parts = SLOTS.map((slot) => ({ slot, cls: `ring-seg slot-${slot}`, tone: `var(--slot-${slot})`, kcal: sumMeals(meals.filter((m) => slotOf(m) === slot)).kcal })).filter((part) => part.kcal > 0);
  if (eaten < goal) parts.push({ cls: "ring-track", tone: "var(--sunk-2)", kcal: goal - eaten });
  const sectors = parts.length === 1 ? [] : ringSectors(parts);
  const arcs = parts.length === 1 ? `<circle class="${parts[0].cls}" cx="104" cy="104" r="${RING.mid}"/>` : sectors.map((part) => `<path class="${part.cls}" d="${part.d}"/>`).join("");
  // Soft gradient: each block fades in along the ring. Painted as one sweep of colour, cut to the block shapes.
  const deg = (angle) => ((angle * 180) / Math.PI).toFixed(1);
  const sweep = sectors.map((part) => `color-mix(in srgb, ${part.tone} var(--ring-fade), var(--surface)) ${deg(part.from)}deg, ${part.tone} ${deg(part.to)}deg`).join(", ");
  const cut = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 208 208">${sectors.map((part) => `<path d="${part.d}" stroke="#000" stroke-width="12" stroke-linejoin="round"/>`).join("")}</svg>`,
  );
  // A pictogram sits on every block wide enough to hold it; the key under the ring names them all.
  const marks = sectors
    .filter((part) => part.slot && part.to - part.from >= 0.5)
    .map((part) => {
      const mid = (part.from + part.to) / 2;
      const x = 104 + RING.mid * Math.sin(mid) - 11;
      const y = 104 - RING.mid * Math.cos(mid) - 11;
      return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle class="ring-badge" cx="11" cy="11" r="11"/><g class="ring-glyph" transform="translate(3.5 3.5) scale(0.625)">${SLOT_GLYPHS[part.slot]}</g></g>`;
    })
    .join("");
  const key = parts
    .filter((part) => part.slot)
    .map((part) => `<li>${slotIcon(part.slot)}<span>${esc(d.slots[part.slot])}</span><b class="tabular">${n(part.kcal)}</b></li>`)
    .join("");
  const paint = sectors.length
    ? `<div class="ring-paint" aria-hidden="true" style="background:conic-gradient(${sweep});-webkit-mask:url('data:image/svg+xml,${cut}') center/100% 100%;mask:url('data:image/svg+xml,${cut}') center/100% 100%"></div>`
    : "";
  return `<div class="card ring-card">
    <div class="ring${paint ? " has-paint" : ""}" role="progressbar" aria-label="${esc(d.progressLabel)}" aria-valuemin="0" aria-valuemax="${goal}"
      aria-valuenow="${Math.min(eaten, goal)}" aria-valuetext="${esc(d.progressText(n(eaten), n(goal)))}">
      ${paint}<svg viewBox="0 0 208 208" aria-hidden="true">${arcs}</svg>
      ${marks ? `<svg class="ring-marks" viewBox="0 0 208 208" aria-hidden="true">${marks}</svg>` : ""}
      <div class="ring-center">
        <p class="hero-number tabular">${n(eaten)}</p>
        <p class="hero-label tabular">${esc(d.ofGoal(n(goal)))}</p>
      </div>
    </div>
    <p class="progress-legend tabular">${esc(eaten > goal ? d.overLine(n(eaten - goal)) : d.leftLine(n(goal - eaten)))}</p>
    ${key ? `<ul class="ring-key" aria-label="${esc(d.keyLabel)}">${key}</ul>` : ""}
  </div>`;
}

/** Macros against targets, so the grams have a reference. Each meter is labelled; colour is never the only cue. */
function macroCard(totals, goal) {
  const d = t().today;
  const targets = macroTargets(goal);
  return `<div class="card macro-card"><dl class="macros">${["protein", "carbs", "fat"]
    .map(
      (key) => `<div class="seg-${key}" style="--fill:${Math.min(100, (totals[key] / targets[key]) * 100)}%"><dt>${esc(d[key])}</dt>
        <dd class="tabular" aria-label="${esc(d.macroOf(totals[key], targets[key]))}">${totals[key]} <span>/ ${targets[key]} g</span></dd></div>`,
    )
    .join("")}</dl></div>`;
}

/** Last 7 days. The target is a band (goal ±10%), not a ceiling. Every bar links to its day. */
function weekSection(store) {
  const d = t().today;
  const today = new Date();
  const viewed = state.day ?? dayKey(today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
    const meals = store.meals.filter((m) => isSameLocalDay(m.loggedAt, date));
    const totals = sumMeals(meals);
    return { date, key: dayKey(date), logged: meals.length > 0, kcal: totals.kcal, totals };
  });
  const heading = `<h2 id="week-h" class="t-section">${esc(d.weekHeading)}</h2>`;
  if (!days.some((day) => day.logged))
    return `<section class="section" aria-labelledby="week-h">${heading}
      <div class="card empty"><p class="small muted">${esc(d.weekEmpty)}</p></div></section>`;

  const PLOT = 120; // px of bar height at the top of the scale
  const lo = Math.round(store.goal * 0.9);
  const hi = Math.round(store.goal * 1.1);
  const top = Math.max(hi * 1.05, ...days.map((day) => day.kcal));
  // Today is still filling up, so the stats only count days that are over.
  const full = days.slice(0, 6).filter((day) => day.logged);
  const average = full.length ? Math.round(full.reduce((a, day) => a + day.kcal, 0) / full.length) : 0;
  const onTarget = full.filter((day) => day.kcal >= lo && day.kcal <= hi).length;
  // One plain sentence about macros instead of a second chart: the macro that missed its target most often.
  const targets = macroTargets(store.goal);
  let insight = "";
  if (full.length >= 2) {
    const misses = ["protein", "carbs", "fat"].flatMap((key) => [
      { key, kind: "under", count: full.filter((day) => day.totals[key] < targets[key] * 0.9).length },
      { key, kind: "over", count: full.filter((day) => day.totals[key] > targets[key] * 1.1).length },
    ]);
    const worst = misses.reduce((a, b) => (b.count > a.count ? b : a));
    insight = worst.count * 2 > full.length ? d.weekMacro[worst.kind](d[worst.key], worst.count, full.length) : d.weekMacro.ok;
  }

  const columns = days
    .map((day, i) => {
      const label = day.logged ? d.weekDayLink(longDate(day.date), n(day.kcal)) : d.weekNoMealsLink(longDate(day.date));
      return `<a class="col" href="${i === 6 ? "#today" : `#day-${day.key}`}" data-key="week-${i}" ${day.key === viewed ? 'aria-current="date"' : ""} aria-label="${esc(label)}" title="${esc(label)}">
        <span class="col-plot">${
          day.logged
            ? `<span class="col-value tabular">${n(day.kcal)}</span><span class="col-bar" style="height:${Math.max(4, (day.kcal / top) * PLOT)}px"></span>`
            : `<span class="col-bar is-empty"></span>`
        }</span>
        <span class="col-day">${esc(i === 6 ? d.heading : day.date.toLocaleDateString(state.locale, { weekday: "short" }))}</span>
      </a>`;
    })
    .join("");

  return `<section class="section" aria-labelledby="week-h">${heading}
    <div class="card week-card">
      <p class="goal-key tabular"><span aria-hidden="true"></span>${esc(d.weekTarget(n(lo), n(hi)))}</p>
      <div class="week-chart">
        <div class="band" aria-hidden="true" style="bottom:${28 + (lo / top) * PLOT}px;height:${((hi - lo) / top) * PLOT}px"></div>
        ${columns}
      </div>
      ${
        full.length
          ? `<dl class="week-stats">
        <div><dt>${esc(d.weekAvgFull)}</dt><dd class="tabular">${n(average)} kcal</dd></div>
        <div><dt>${esc(d.weekOnTarget)}</dt><dd class="tabular">${esc(d.weekOf(onTarget, full.length))}</dd></div>
      </dl>${insight ? `<p class="week-insight small">${esc(insight)}</p>` : ""}`
          : `<p class="week-soon small muted">${esc(d.weekSoon)}</p>`
      }
    </div></section>`;
}

/** Day switcher at the top: the last 7 days, with a dot on days that have meals. */
function dayStrip(store) {
  const d = t().today;
  const today = new Date();
  const viewed = state.day ?? dayKey(today);
  return `<nav class="strip" aria-label="${esc(d.stripLabel)}">${Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
    const key = dayKey(date);
    const meals = store.meals.filter((m) => isSameLocalDay(m.loggedAt, date));
    const label = meals.length ? d.weekDayLink(longDate(date), n(sumMeals(meals).kcal)) : d.weekNoMealsLink(longDate(date));
    return `<a class="strip-day" href="${i === 6 ? "#today" : `#day-${key}`}" data-key="strip-${i}" ${key === viewed ? 'aria-current="date"' : ""} aria-label="${esc(label)}">
      <span class="strip-wd">${esc(date.toLocaleDateString(state.locale, { weekday: "short" }))}</span>
      <span class="strip-num tabular">${date.getDate()}</span>
      <span class="strip-dot ${meals.length ? "is-on" : ""}"></span>
    </a>`;
  }).join("")}</nav>`;
}

/* ---------- Today, or any past day ---------- */

const thumbHTML = (src) =>
  src && (src.startsWith("data:image/") || isDemoPhoto(src))
    ? `<img class="thumb" src="${esc(src)}" alt="">`
    : `<div class="thumb thumb-empty" aria-hidden="true">${ICONS.cutlery}</div>`;
const mealNames = (meal) => meal.items.map((i) => i.name).join(", ");

/** Meals worth offering again: one per distinct set of foods, most often logged first, minus what is already on this day. */
function recentMeals(store, date) {
  const signature = (meal) => meal.items.map((i) => i.name.trim().toLowerCase()).sort().join("|");
  const onDay = new Set(store.meals.filter((m) => isSameLocalDay(m.loggedAt, date)).map(signature));
  const groups = new Map();
  for (const meal of store.meals) {
    if (!meal.items.length) continue;
    const key = signature(meal);
    if (onDay.has(key)) continue;
    const group = groups.get(key);
    if (!group) groups.set(key, { meal, count: 1 });
    else {
      group.count++;
      if (meal.loggedAt > group.meal.loggedAt) group.meal = meal;
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || (a.meal.loggedAt < b.meal.loggedAt ? 1 : -1))
    .slice(0, 3)
    .map((group) => group.meal);
}

function recentList(meals) {
  const d = t().today;
  return `<ul class="list">${meals
    .map((meal) => {
      const names = mealNames(meal);
      const kcal = n(sumItems(meal.items).kcal);
      return `<li class="card meal"><button type="button" class="meal-open" data-action="relog" data-id="${esc(meal.id)}" data-key="relog-${esc(meal.id)}" aria-label="${esc(d.againItem(names, kcal))}">
        ${thumbHTML(meal.thumbnail)}
        <span class="meal-body"><span class="meal-name">${esc(names)}</span><span class="small muted tabular">${kcal} kcal</span></span>
        <span class="add" aria-hidden="true">${ICONS.plus}</span>
      </button></li>`;
    })
    .join("")}</ul>`;
}

/** A photo estimate that is running, or waiting to be checked, while the person is on another screen. */
function pendingCard() {
  const d = t().today;
  const p = state.phase;
  if (state.editing || p.name === "capture" || p.name === "describe" || (p.name === "review" && p.source === "manual")) return "";
  const title = { analysing: d.pendingRunning, failed: d.pendingFailed, review: d.pendingReady }[p.name];
  return `<a class="card pending ${p.name === "analysing" ? "is-running" : ""}" href="#scan" data-key="pending">
    ${thumbHTML(p.photo?.thumbnail)}<strong>${esc(title)}</strong><span class="go">${esc(d.pendingOpen)}</span></a>`;
}

function todayView() {
  const d = t().today;
  const store = readStore();
  const date = state.day ? parseDay(state.day) : new Date();
  const past = Boolean(state.day);
  const meals = store.meals.filter((m) => isSameLocalDay(m.loggedAt, date));
  const totals = sumMeals(meals);
  const firstRun = !past && store.meals.length === 0 && !state.undo;
  const recent = firstRun ? [] : recentMeals(store, date);

  const mealCard = (meal) => {
    const time = new Date(meal.loggedAt).toLocaleTimeString(state.locale, { hour: "numeric", minute: "2-digit" });
    const names = mealNames(meal);
    return `<li class="card meal">
      <button type="button" class="meal-open" data-action="edit-meal" data-id="${esc(meal.id)}" data-key="edit-${esc(meal.id)}" aria-label="${esc(d.editMeal(time, names))}">
        ${thumbHTML(meal.thumbnail)}
        <span class="meal-body">
          <span class="meal-name">${esc(names)}</span>
          <span class="small muted tabular">${n(sumItems(meal.items).kcal)} kcal</span>
        </span>
      </button>
      <button type="button" class="icon-btn" data-action="remove-meal" data-id="${esc(meal.id)}" data-key="rm-${esc(meal.id)}" aria-label="${esc(d.removeMeal(time, names))}">${ICONS.close}</button>
    </li>`;
  };
  // Grouped by meal of the day, each with its own subtotal; empty slots are not shown.
  const mealGroups = SLOTS.map((slot) => {
    const inSlot = meals.filter((m) => slotOf(m) === slot);
    if (!inSlot.length) return "";
    return `<h3 class="slot-head"><span>${slotIcon(slot)}${esc(d.slots[slot])}</span><span class="small muted tabular">${n(sumMeals(inSlot).kcal)} kcal</span></h3>
      <ul class="list">${inSlot.map(mealCard).join("")}</ul>`;
  }).join("");

  const toast = `<div>${
    state.undo
      ? `<p class="toast">${esc(state.undo.type === "logged" ? d.logged : d.removed)}<button type="button" data-action="undo" data-key="undo">${esc(d.undo)}</button></p>`
      : ""
  }</div>`;
  const settingsLink = `<a class="icon-btn" href="#settings" aria-label="${esc(d.settings)}" title="${esc(d.settings)}">${ICONS.settings}</a>`;

  const body = firstRun
    ? `<div class="hero" aria-hidden="true" style="--hero:url(welcome.jpg)"></div><section class="card welcome" aria-labelledby="welcome-h"><svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><path d="M73.75 30.07A31 31 0 1 0 73.75 69.93" fill="none" stroke="currentColor" stroke-width="20"/><circle cx="81" cy="50" r="9" fill="var(--energy)"/></svg>
        <p class="tagline">Caloric · ${esc(t().meta.tagline)}</p>
        <h2 id="welcome-h" class="t-page">${esc(d.welcomeTitle)}</h2>
        <p>${esc(d.welcomeBody)}</p>
        <p class="small">${esc(d.welcomeGoal(n(store.goal)))} <a href="#goal">${esc(d.welcomeCalc)}</a></p>
        <button type="button" class="text-link small" data-action="demo-add" data-key="demo-add">${esc(d.welcomeDemo)}</button>
      </section>
      ${pendingCard()}`
    : `<section aria-labelledby="budget-h">
        <h2 id="budget-h" class="sr-only">${esc(d.budget)}</h2>
        ${ring(totals.kcal, store.goal, meals)}
        ${macroCard(totals, store.goal)}
      </section>
      ${pendingCard()}

      <section class="section" aria-labelledby="meals-h">
        <h2 id="meals-h" class="t-section" tabindex="-1">${esc(d.meals)}</h2>
        ${toast}
        ${
          meals.length
            ? mealGroups
            : `<div class="card empty"><p><strong>${esc(past ? d.emptyDay : d.emptyTitle)}</strong></p><p class="small muted">${esc(past ? d.emptyDayBody : d.emptyBody)}</p></div>`
        }
      </section>

      ${
        recent.length
          ? `<section class="section" aria-labelledby="again-h">
        <h2 id="again-h" class="t-section">${esc(d.again)}</h2>
        <p class="small muted" style="margin-top:4px">${esc(d.againHint)}</p>
        ${recentList(recent)}
      </section>`
          : ""
      }

      ${weekSection(store)}`;

  return `
    <header class="top">${
      past ? `<a class="back" href="#today">${ICONS.back}${esc(d.heading)}</a>` : `<p class="date">${esc(longDate(date))}</p>`
    }${settingsLink}</header>
    ${firstRun ? "" : dayStrip(store)}
    <main id="main" class="today-main">
      <h1 class="${past ? "t-page" : "sr-only"}" tabindex="-1" ${past ? 'style="margin-bottom:16px"' : ""}>${esc(past ? longDate(date) : d.heading)}</h1>
      ${body}
      <div class="action-bar"><div><a class="btn btn-primary btn-block" href="#scan">${past ? ICONS.plus : ICONS.camera}${esc(past ? d.addToDay : d.scan)}</a></div></div>
    </main>`;
}

/* ---------- Settings ---------- */

function settingsView() {
  const d = t().today;
  const s = t().settings;
  const store = readStore();
  const goalDraft = state.goalDraft ?? String(store.goal);
  const msg = state.goalMsg;
  const targets = macroTargets(store.goal);
  return `<header><a class="back" href="#today">${ICONS.back}${esc(d.heading)}</a></header>
    <main id="main" class="settings-main">
      <h1 class="t-page" tabindex="-1">${esc(s.title)}</h1>
      <section class="section" aria-labelledby="goal-h">
        <h2 id="goal-h" class="t-section">${esc(d.goalHeading)}</h2>
        <form id="goal-form" novalidate style="margin-top:12px">
          <label class="label" for="goal">${esc(d.goalLabel)}</label>
          <div class="goal-row">
            <input class="field tabular" id="goal" inputmode="numeric" autocomplete="off" value="${esc(goalDraft)}"
              ${msg?.error ? 'aria-invalid="true"' : ""} aria-describedby="goal-msg goal-note">
            <button type="submit" class="btn btn-secondary" id="goal-save" ${goalDraft === String(store.goal) ? "disabled" : ""}>${esc(d.save)}</button>
          </div>
          <p id="goal-msg" class="form-msg ${msg?.error ? "is-error" : ""}">${esc(msg?.error ?? (msg?.saved ? d.goalSaved : ""))}</p>
          <p id="goal-note" class="small muted tabular">${esc(s.macroNote(targets.protein, targets.carbs, targets.fat))}</p>
        </form>
        <a class="text-link" href="#goal" style="margin-top:8px">${esc(s.calcLink)}</a>
      </section>
      <section class="section" aria-labelledby="lang-h">
        <h2 id="lang-h" class="t-section">${esc(d.language)}</h2>
        <div class="chips">${locales
          .map(
            (l) =>
              `<button type="button" class="chip" lang="${l}" data-action="locale" data-locale="${l}" data-key="lang-${l}" aria-pressed="${l === state.locale}">${esc(localeNames[l])}</button>`,
          )
          .join("")}</div>
      </section>
      <section class="section" aria-labelledby="theme-h">
        <h2 id="theme-h" class="t-section">${esc(s.appearance)}</h2>
        <div class="chips wrap">${THEMES.map(
          (theme) =>
            `<button type="button" class="chip" data-action="theme" data-theme-choice="${theme}" data-key="theme-${theme}" aria-pressed="${theme === state.theme}">${esc(s.themes[theme])}</button>`,
        ).join("")}</div>
      </section>
      ${
        store.meals.some(isDemoMeal)
          ? `<section class="section" aria-labelledby="demo-h">
        <h2 id="demo-h" class="t-section">${esc(s.demoHeading)}</h2>
        <p class="small muted">${esc(s.demoNote)}</p>
        <button type="button" class="btn btn-secondary" style="margin-top:12px" data-action="demo-remove" data-key="demo-remove">${esc(s.demoRemove)}</button>
      </section>`
          : ""
      }
      <section class="section" aria-labelledby="reset-h">
        <h2 id="reset-h" class="t-section">${esc(s.resetHeading)}</h2>
        <p class="small muted">${esc(s.resetNote)}</p>
        ${
          state.resetAsk
            ? `<div class="reset-ask" role="group" aria-labelledby="reset-q">
          <p id="reset-q" tabindex="-1">${esc(s.resetAsk)}</p>
          <div class="reset-actions">
            <button type="button" class="btn btn-primary" data-action="reset-confirm" data-key="reset-confirm">${esc(s.resetConfirm)}</button>
            <button type="button" class="btn btn-secondary" data-action="reset-cancel" data-key="reset-cancel">${esc(s.resetCancel)}</button>
          </div>
        </div>`
            : `<button type="button" class="btn btn-secondary" style="margin-top:12px" data-action="reset-ask" data-key="reset-ask">${esc(s.resetButton)}</button>`
        }
      </section>
    </main>`;
}

/* ---------- Goal calculator: one question per screen ---------- */

function goalView() {
  const d = t().calc;
  const c = state.calc;
  const back = `<header><a class="back" href="#settings">${ICONS.back}${esc(t().settings.title)}</a></header>`;
  if (c.step >= CALC_STEPS.length) {
    const result = calcResult(c);
    return `${back}<main id="main" class="settings-main">
      <h1 class="t-page" tabindex="-1">${esc(d.resultTitle)}</h1>
      <div class="card result"><p class="hero-number tabular">${n(result.goal)}</p><p class="hero-label">kcal</p></div>
      <p class="intro">${esc(d.resultWhy(n(result.maintain), c.aim))}</p>
      <p class="intro small">${esc(d.resultNote)}</p>
      <div class="stack" style="margin-top:24px">
        <button type="button" class="btn btn-primary" data-action="calc-use" data-goal="${result.goal}">${esc(d.use)}</button>
        <button type="button" class="btn btn-secondary" data-action="calc-back">${esc(d.back)}</button>
      </div></main>`;
  }
  const key = CALC_STEPS[c.step];
  const question = d[`${key}Q`];
  const last = c.step === CALC_STEPS.length - 1;
  const error = c.error ? `<p class="error-text" id="calc-err" role="alert">${esc(c.error)}</p>` : "";
  let control;
  if (key in CALC_RANGE) {
    control = `<label class="label" for="calc-input">${esc(question)}</label>
      <div class="unit-field"><input class="field tabular" id="calc-input" data-calc="${key}" data-key="calc-input" inputmode="numeric" autocomplete="off" value="${esc(c[key])}"
        ${c.error ? 'aria-invalid="true" aria-describedby="calc-err"' : ""}><span aria-hidden="true">${esc(d[`${key}Unit`])}</span></div>${error}`;
  } else {
    const options = { sex: ["female", "male", "skip"], activity: Object.keys(ACTIVITY), aim: Object.keys(AIM) }[key];
    control = `<fieldset class="options"><legend class="label">${esc(question)}</legend>${options
      .map(
        (option) =>
          `<button type="button" class="option" data-action="calc-pick" data-value="${option}" data-key="calc-${option}" aria-pressed="${c[key] === option}">${esc(d[key][option])}</button>`,
      )
      .join("")}</fieldset>${key === "sex" ? `<p class="small muted" style="margin-top:12px">${esc(d.sexHint)}</p>` : ""}${error}`;
  }
  return `${back}<main id="main" class="settings-main">
    <p class="small muted tabular">${esc(d.step(c.step + 1, CALC_STEPS.length))}</p>
    <h1 class="t-page" tabindex="-1" style="margin-top:4px">${esc(d.title)}</h1>
    ${c.step === 0 ? `<p class="intro">${esc(d.intro)}</p>` : ""}
    <form id="calc-form" novalidate style="margin-top:24px">
      ${control}
      <div class="stack" style="margin-top:24px">
        <button type="submit" class="btn btn-primary">${esc(last ? d.see : d.next)}</button>
        ${c.step ? `<button type="button" class="btn btn-secondary" data-action="calc-back">${esc(d.back)}</button>` : ""}
      </div>
    </form></main>`;
}

/* ---------- Scan ---------- */

/** Flagged by the recogniser and not yet checked by the person. Any portion change counts as a check. */
const isUnsure = (item) => item.confidence !== undefined && item.confidence < LOW_CONFIDENCE && !item.confirmed;
/** Items in review carry the estimate they started from, so the portion chips have something to multiply. */
const forReview = (item, confirmed = false) => ({ ...item, baseGrams: item.grams, confirmed });

function itemRow(item) {
  const d = t().scan;
  const id = esc(item.id);
  const name = esc(item.name);
  const unsure = isUnsure(item);
  return `<li class="card">
    <div class="item-head">
      <div>
        <label class="sr-only" for="name-${id}">${esc(d.foodName)}</label>
        <input class="name-input" id="name-${id}" data-field="name" data-id="${id}" data-key="name-${id}" autocomplete="off" value="${name}">
        ${
          unsure
            ? `<p class="unsure-row"><span class="pill" id="unsure-${id}">${ICONS.caution}${esc(d.unsure)}</span>
          <button type="button" class="text-link small" data-action="confirm" data-id="${id}" data-key="confirm-${id}">${esc(d.looksRight)}</button></p>`
            : ""
        }
      </div>
      <button type="button" class="icon-btn" data-action="remove-item" data-id="${id}" aria-label="${esc(d.remove(item.name))}">${ICONS.close}</button>
    </div>
    <div class="portion-chips" role="group" aria-label="${esc(d.portionSize(item.name))}">${FACTORS.map(
      (factor, i) =>
        `<button type="button" class="chip" data-action="portion" data-factor="${factor}" data-id="${id}" data-key="por-${i}-${id}" aria-pressed="${item.grams === clampGrams(item.baseGrams * factor)}" aria-label="${esc(d.portionNames[i])}">${FACTOR_LABELS[i]}</button>`,
    ).join("")}</div>
    <div class="item-row">
      <div class="stepper" role="group" aria-label="${esc(d.portion(item.name))}">
        <button type="button" data-action="step" data-delta="-10" data-id="${id}" data-key="less-${id}" aria-label="${esc(d.less(item.name))}" ${item.grams <= GRAMS_MIN ? "disabled" : ""}>${ICONS.minus}</button>
        <label class="sr-only" for="grams-${id}">${esc(d.grams(item.name))}</label>
        <input class="grams-input tabular" id="grams-${id}" data-field="grams" data-id="${id}" data-key="grams-${id}" inputmode="numeric" autocomplete="off"
          ${unsure ? `aria-describedby="unsure-${id}"` : ""} value="${item.grams}">
        <span class="unit" aria-hidden="true">g</span>
        <button type="button" data-action="step" data-delta="10" data-id="${id}" data-key="more-${id}" aria-label="${esc(d.more(item.name))}" ${item.grams >= GRAMS_MAX ? "disabled" : ""}>${ICONS.plus}</button>
      </div>
      <p class="item-kcal"><strong class="tabular" data-kcal="${id}">${n(itemKcal(item))}</strong> <span class="small muted">kcal</span></p>
    </div>
  </li>`;
}

function addForm() {
  const d = t().scan;
  if (!state.addOpen)
    return `<button type="button" class="btn btn-secondary btn-block" style="margin-top:16px" data-action="add-open" data-key="add-open">${esc(d.addFood)}</button>`;
  const e = state.addErrors;
  const a = state.addDraft;
  const invalid = (key) => (e[key] ? `aria-invalid="true" aria-describedby="add-${key}-err"` : "");
  const err = (key) => (e[key] ? `<p class="error-text" id="add-${key}-err">${esc(e[key])}</p>` : "");
  return `<form class="card" id="add-form" novalidate style="margin-top:16px">
    <h3 style="font-size:1.125rem;font-weight:600;letter-spacing:-0.01em">${esc(d.addFood)}</h3>
    <div style="margin-top:12px">
      <label class="label" for="add-name">${esc(d.name)}</label>
      <input class="field on-surface" id="add-name" data-add="name" data-key="add-name" autocomplete="off" value="${esc(a.name)}" ${invalid("name")}>
      ${err("name")}
    </div>
    <div class="add-grid">
      <div><label class="label" for="add-grams">${esc(d.weight)}</label>
        <input class="field on-surface tabular" id="add-grams" data-add="grams" data-key="add-grams" inputmode="numeric" autocomplete="off" value="${esc(a.grams)}" ${invalid("grams")}></div>
      <div><label class="label" for="add-kcal">${esc(d.kcalPer100)}</label>
        <input class="field on-surface tabular" id="add-kcal" data-add="kcal" data-key="add-kcal" inputmode="numeric" autocomplete="off" value="${esc(a.kcal)}" ${invalid("kcal")}></div>
    </div>
    ${err("grams")}${err("kcal")}
    <div class="add-actions">
      <button type="submit" class="btn btn-primary">${esc(d.add)}</button>
      <button type="button" class="btn btn-sunk" data-action="add-cancel">${esc(d.cancel)}</button>
    </div>
  </form>`;
}

function totalsHTML() {
  const d = t().scan;
  const totals = sumItems(state.items);
  const flagged = state.items.filter(isUnsure);
  if (flagged.length) {
    // A point value would claim more than a photo can know: show a range until the flagged foods are checked.
    const doubt = flagged.reduce((a, item) => a + itemKcal(item), 0) * SPREAD;
    const lo = n(Math.max(0, Math.round((totals.kcal - doubt) / 10) * 10));
    const hi = n(Math.round((totals.kcal + doubt) / 10) * 10);
    return `<p class="total-kcal is-range tabular"><span class="sr-only">${esc(d.rangeLabel(lo, hi))}</span><span aria-hidden="true">${lo}–${hi} <span>kcal</span></span></p>
      <p class="range-hint">${esc(d.rangeHint(flagged.length))}</p>`;
  }
  return `<p class="total-kcal tabular">${n(totals.kcal)} <span>kcal</span></p>
    <p class="macro-line small muted tabular"><span class="sr-only">${esc(d.macros(totals.protein, totals.carbs, totals.fat))}</span>${[
      ["protein", totals.protein],
      ["carbs", totals.carbs],
      ["fat", totals.fat],
    ]
      .map(([key, grams]) => `<span aria-hidden="true"><span class="swatch seg-${key}"></span>${esc(t().today[key][0])} ${grams} g</span>`)
      .join("")}</p>`;
}

/** The slot the meal will be saved under: the person's choice, else the clock (lunch for a day filled in later). */
const currentSlot = () => state.slot ?? (state.scanDay ? "lunch" : slotAt(new Date()));

function scanView() {
  const d = t().scan;
  const p = state.phase;
  const editing = Boolean(state.editing);
  const title = editing ? d.titleEdit : { capture: d.titleCapture, describe: d.titleDescribe, analysing: d.titleAnalysing, failed: d.titleFailed, review: d.titleReview }[p.name];
  const dayNote = state.scanDay && !editing ? `<p class="intro" style="font-weight:500;color:var(--ink)">${esc(d.loggingFor(longDate(parseDay(state.scanDay))))}</p>` : "";
  const photo = p.photo
    ? `<img class="photo" src="${esc(p.photo.preview)}" alt="${esc(d.photoAlt)}">`
    : p.text ? `<blockquote class="card quote">${esc(p.text)}</blockquote>` : "";
  let body = "";
  let bar = "";

  if (p.name === "capture") {
    const recent = recentMeals(readStore(), state.scanDay ? parseDay(state.scanDay) : new Date());
    body = `${dayNote}<p class="intro">${esc(d.hint)}</p>
      <div class="placeholder" aria-hidden="true">${ICONS.camera}</div>
      ${p.error ? `<div role="alert">${notice("error", p.error)}</div>` : ""}
      <!-- The native file input is the camera entry point: it needs no permission prompt and falls back to a file picker. -->
      <input type="file" id="file-camera" accept="image/*" capture="environment" hidden>
      <input type="file" id="file-library" accept="image/*" hidden>
      <div class="stack" style="margin-top:24px">
        <button type="button" class="btn btn-primary" data-action="pick" data-input="file-camera" data-key="take">${esc(d.take)}</button>
        <button type="button" class="btn btn-secondary" data-action="pick" data-input="file-library" data-key="library">${esc(d.library)}</button>
        <button type="button" class="btn btn-secondary" data-action="describe-open" data-key="describe-open">${esc(d.describe)}</button>
        <button type="button" class="text-link" data-action="manual">${esc(d.manual)}</button>
      </div>
      ${recent.length ? `<section class="section" aria-labelledby="again-h"><h2 id="again-h" class="t-section">${esc(d.recent)}</h2>${recentList(recent)}</section>` : ""}`;
  } else if (p.name === "describe") {
    body = `${dayNote}
      <form id="describe-form" novalidate style="margin-top:20px">
        <label class="label" for="describe">${esc(d.describeLabel)}</label>
        <textarea class="field area" id="describe" data-key="describe" rows="5" maxlength="600" aria-describedby="describe-hint${p.error ? " describe-err" : ""}" ${p.error ? 'aria-invalid="true"' : ""}>${esc(state.describeDraft)}</textarea>
        ${p.error ? `<p class="error-text" id="describe-err">${esc(p.error)}</p>` : ""}
        <p class="small muted" id="describe-hint" style="margin-top:8px">${esc(d.describeHint)}</p>
        <div class="stack" style="margin-top:24px">
          <button type="submit" class="btn btn-primary">${esc(d.describeGo)}</button>
          <button type="button" class="btn btn-secondary" data-action="cancel">${esc(d.cancel)}</button>
        </div>
      </form>`;
  } else if (p.name === "analysing") {
    body = `${photo}
      <div role="status" style="margin-top:24px"><p style="font-weight:500">${esc(p.text ? d.analysingText : d.analysing)}</p><p class="small muted">${esc(d.analysingHint)} ${esc(d.analysingLeave)}</p></div>
      <div class="list" aria-hidden="true" style="margin-top:20px"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>
      <button type="button" class="btn btn-secondary btn-block" style="margin-top:24px" data-action="cancel">${esc(d.cancel)}</button>`;
  } else if (p.name === "failed") {
    body = `${photo}
      <div role="alert">${notice("error", { offline: d.failedOffline, limit: d.failedLimit, signin: d.failedSignIn, photo: d.failedPhoto }[p.reason] ?? d.failedOnline)}</div>
      <div class="stack" style="margin-top:24px">
        <button type="button" class="btn btn-primary" data-action="retry">${esc(d.retry)}</button>
        <button type="button" class="btn btn-secondary" data-action="manual-keep-photo">${esc(d.enterMyself)}</button>
      </div>`;
  } else {
    const count = state.items.length;
    body = `${dayNote}<p class="intro">${esc(editing ? d.introEdit : p.source === "manual" ? d.introManual : d.introEstimate)}</p>
      ${photo ? `${photo}<button type="button" class="text-link small" style="margin-top:4px" data-action="retake">${esc(d.retake)}</button>` : ""}
      ${p.source === "stub" ? notice("caution", d.stubTitle, d.stubBody) : ""}
      ${p.textUnavailable ? notice("caution", d.textUnavailableTitle, d.textUnavailableBody) : ""}
      <div class="slot-pick" role="group" aria-labelledby="slot-h"><p class="label" id="slot-h">${esc(d.slotHeading)}</p>
        <div class="chips wrap">${SLOTS.map(
          (slot) =>
            `<button type="button" class="chip" data-action="slot" data-slot="${slot}" data-key="slot-${slot}" aria-pressed="${slot === currentSlot()}">${esc(t().today.slots[slot])}</button>`,
        ).join("")}</div></div>
      <h2 class="t-section" style="margin-top:32px">${esc(d.count(count))}</h2>
      ${
        count
          ? `<ul class="list">${state.items.map(itemRow).join("")}</ul>`
          : `<p class="muted" style="margin-top:8px">${esc(p.source === "manual" ? d.emptyManual : d.emptyEstimate)}</p>`
      }
      ${addForm()}
`;
    bar = `<div class="action-bar"><div>
        ${state.saveError ? `<p role="alert" class="error-text" style="margin:0 0 8px">${esc(d.saveError)}</p>` : ""}
        <div class="totals-row"><div id="totals">${totalsHTML()}</div>
        <button type="button" class="btn btn-primary" data-action="log" data-key="log" ${count ? "" : "disabled"}>${esc(editing ? d.saveChanges : d.log)}</button></div>
      </div></div>`;
  }

  return `<header><a class="back" href="${dayHash(state.scanDay)}">${ICONS.back}${esc(d.back)}</a></header>
    <main id="main" class="scan-main"><h1 class="t-page" tabindex="-1">${esc(title)}</h1>${body}${bar}</main>`;
}

/* ---------- render ---------- */

let lastScreen = "";
let renderedOn = ""; // the calendar day the screen was last drawn on
function render({ focus } = {}) {
  const activeKey = document.activeElement?.dataset?.key;
  document.documentElement.lang = state.locale;
  document.getElementById("skip").textContent = t().skip;
  document.title =
    state.view === "scan" ? `${t().meta.scanTitle} · Caloric` : state.view === "settings" ? `${t().settings.title} · Caloric`
    : state.view === "goal" ? `${t().calc.title} · Caloric`
    : state.day ? `${longDate(parseDay(state.day))} · Caloric` : "Caloric";
  renderedOn = dayKey(new Date());
  app.innerHTML = { scan: scanView, settings: settingsView, goal: goalView, today: todayView }[state.view]();

  // Each screen swap moves focus to its heading; within a screen, focus stays on the control that was used.
  const screen = { scan: `scan:${state.phase.name}`, settings: "settings", goal: `goal:${state.calc.step}`, today: `today:${state.day ?? ""}` }[state.view];
  const target =
    (focus && app.querySelector(focus)) ||
    (screen !== lastScreen && lastScreen ? app.querySelector("h1") : activeKey && app.querySelector(`[data-key="${CSS.escape(activeKey)}"]`));
  if (screen !== lastScreen) window.scrollTo(0, 0);
  lastScreen = screen;
  target?.focus({ preventScroll: screen === lastScreen && !focus });
}

function resetScan() {
  analysis++;
  abort?.abort();
  Object.assign(state, {
    editing: null,
    slot: null,
    describeDraft: "",
    phase: { name: "capture" },
    items: [],
    addOpen: false,
    addDraft: { name: "", grams: "100", kcal: "" },
    addErrors: {},
    saveError: false,
  });
}

/** Estimate from a photo or from a typed description; `input` is { photo } or { text }. */
async function analyse(input) {
  const run = ++analysis;
  abort?.abort();
  abort = new AbortController(); // a new controller per request
  const { photo = null, text = null } = input;
  state.phase = { name: "analysing", photo, text };
  render();
  try {
    const result = photo ? await recognise(photo.upload, state.locale, abort.signal) : await describe(text, state.locale, abort.signal);
    if (run !== analysis) return;
    state.items = result.items.map((i) => forReview({ ...i, id: uuid() }));
    state.phase = { name: "review", photo, source: result.source };
    if (state.view !== "scan") say(t().today.pendingReady);
  } catch (error) {
    if (run !== analysis || error?.reason === "cancelled") return;
    if (error?.reason === "unavailable") {
      // Nothing can read the text here: hand over to manual entry and say why.
      state.items = [];
      state.phase = { name: "review", photo: null, source: "manual", textUnavailable: true };
    } else {
      state.phase = { name: "failed", photo, text, reason: navigator.onLine ? (error?.reason ?? "generic") : "offline" };
      if (state.view !== "scan") say(t().today.pendingFailed);
    }
  }
  render();
}

/* ---------- events ---------- */

const actions = {
  locale(el) {
    state.locale = el.dataset.locale;
    try {
      localStorage.setItem(LOCALE_KEY, state.locale);
    } catch {
      /* the choice still applies for this visit */
    }
    state.goalMsg = null;
    render();
  },
  theme(el) {
    state.theme = el.dataset.themeChoice;
    try {
      localStorage.setItem(THEME_KEY, state.theme);
    } catch {
      /* the choice still applies for this visit */
    }
    applyTheme();
    render();
  },
  "reset-ask"() {
    state.resetAsk = true;
    render({ focus: "#reset-q" });
  },
  "reset-cancel"() {
    state.resetAsk = false;
    render({ focus: '[data-key="reset-ask"]' });
  },
  "reset-confirm"() {
    writeStore({ goal: 2000, meals: [] });
    Object.assign(state, { resetAsk: false, undo: null, editing: null, items: [], slot: null, describeDraft: "", day: null, scanDay: null, phase: { name: "capture" } });
    say(t().settings.resetDone);
    location.hash = "#today";
  },
  "demo-add"() {
    const store = readStore();
    writeStore({ ...store, meals: [...demoMeals(new Date(), state.locale, "demo/"), ...store.meals.filter((m) => !isDemoMeal(m))] });
    say(t().today.demoAdded);
    render({ focus: "h1" });
  },
  "demo-remove"() {
    const store = readStore();
    writeStore({ ...store, meals: store.meals.filter((m) => !isDemoMeal(m)) });
    say(t().settings.demoRemoved);
    render({ focus: "h1" });
  },
  "remove-meal"(el) {
    const store = readStore();
    const meal = store.meals.find((m) => m.id === el.dataset.id);
    state.undo = meal ? { type: "removed", meal } : null;
    writeStore({ ...store, meals: store.meals.filter((m) => m.id !== el.dataset.id) });
    say(t().today.removed);
    render({ focus: '[data-key="undo"]' });
  },
  undo() {
    const store = readStore();
    const undo = state.undo;
    writeStore({
      ...store,
      meals: undo.type === "logged" ? store.meals.filter((m) => m.id !== undo.id) : [undo.meal, ...store.meals],
    });
    state.undo = null;
    render({ focus: "#meals-h, h1" });
  },
  /** One tap logs a past meal again, with the same foods and portions, on the day being viewed. */
  relog(el) {
    const store = readStore();
    const source = store.meals.find((m) => m.id === el.dataset.id);
    if (!source) return;
    const fromScan = state.view === "scan";
    const day = fromScan ? state.scanDay : state.day;
    const meal = { id: uuid(), loggedAt: stampFor(day), thumbnail: source.thumbnail, slot: day ? slotOf(source) : slotAt(new Date()), items: source.items.map((i) => ({ ...i, id: uuid() })) };
    if (!writeStore({ ...store, meals: [meal, ...store.meals] })) return;
    state.undo = { type: "logged", id: meal.id };
    say(t().today.logged);
    if (fromScan) {
      resetScan();
      location.hash = dayHash(day);
    } else render({ focus: '[data-key="undo"]' });
  },
  "edit-meal"(el) {
    const meal = readStore().meals.find((m) => m.id === el.dataset.id);
    if (!meal) return;
    resetScan();
    state.undo = null;
    state.editing = meal.id;
    state.slot = slotOf(meal);
    state.scanDay = state.day;
    state.items = meal.items.map((i) => forReview(i, true));
    state.phase = { name: "review", photo: null, source: "edit" };
    location.hash = "#scan";
  },
  portion(el) {
    const item = state.items.find((i) => i.id === el.dataset.id);
    item.grams = clampGrams(item.baseGrams * Number(el.dataset.factor));
    item.confirmed = true;
    render();
  },
  confirm(el) {
    state.items.find((i) => i.id === el.dataset.id).confirmed = true;
    render({ focus: `[data-key="por-1-${CSS.escape(el.dataset.id)}"]` });
  },
  pick(el) {
    document.getElementById(el.dataset.input).click();
  },
  manual() {
    state.items = [];
    state.phase = { name: "review", photo: null, source: "manual" };
    render();
  },
  "manual-keep-photo"() {
    state.items = [];
    state.phase = { name: "review", photo: state.phase.photo, source: "manual" };
    render();
  },
  cancel() {
    resetScan();
    render();
  },
  retake() {
    resetScan();
    render();
  },
  retry() {
    analyse({ photo: state.phase.photo, text: state.phase.text });
  },
  "describe-open"() {
    state.phase = { name: "describe" };
    render();
  },
  slot(el) {
    state.slot = el.dataset.slot;
    render();
  },
  "calc-pick"(el) {
    state.calc[CALC_STEPS[state.calc.step]] = el.dataset.value;
    state.calc.error = null;
    render();
  },
  "calc-back"() {
    state.calc.step = Math.max(0, state.calc.step - 1);
    state.calc.error = null;
    render();
  },
  "calc-use"(el) {
    if (writeStore({ ...readStore(), goal: Number(el.dataset.goal) })) say(t().today.goalSaved);
    state.calc = newCalc(); // the answers are not kept
    state.goalDraft = null;
    location.hash = "#today";
  },
  step(el) {
    const item = state.items.find((i) => i.id === el.dataset.id);
    item.grams = clampGrams(item.grams + Number(el.dataset.delta));
    item.confirmed = true;
    render();
  },
  "remove-item"(el) {
    const item = state.items.find((i) => i.id === el.dataset.id);
    state.items = state.items.filter((i) => i !== item);
    say(t().scan.announceRemoved(item.name));
    render({ focus: '[data-key="add-open"], #add-name' });
  },
  "add-open"() {
    state.addOpen = true;
    render({ focus: "#add-name" });
  },
  "add-cancel"() {
    state.addOpen = false;
    state.addErrors = {};
    render({ focus: '[data-key="add-open"]' });
  },
  log() {
    const store = readStore();
    // Only the food itself is stored; review-only fields (estimate, confidence, checked) stay behind.
    const items = state.items.map(({ id, name, grams, kcalPer100g, proteinPer100g, carbsPer100g, fatPer100g }) => ({
      id, name, grams, kcalPer100g, proteinPer100g, carbsPer100g, fatPer100g,
    }));
    const meals = state.editing
      ? store.meals.map((m) => (m.id === state.editing ? { ...m, items, slot: currentSlot() } : m))
      : [{ id: uuid(), loggedAt: stampFor(state.scanDay), thumbnail: state.phase.photo?.thumbnail ?? null, slot: currentSlot(), items }, ...store.meals];
    if (!writeStore({ ...store, meals })) {
      state.saveError = true;
      render();
      return;
    }
    const back = dayHash(state.scanDay);
    resetScan();
    state.undo = null;
    location.hash = back;
  },
};

app.addEventListener("click", (event) => {
  const el = event.target.closest("[data-action]");
  if (el && !el.disabled) actions[el.dataset.action]?.(el);
});

app.addEventListener("change", async (event) => {
  if (event.target.type !== "file") return;
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    await analyse({ photo: await preparePhoto(file) });
  } catch {
    state.phase = { name: "capture", error: t().scan.photoError };
    render();
  }
});

// Typing never re-renders (that would drop the caret): update state and patch the numbers in place.
app.addEventListener("input", (event) => {
  const el = event.target;
  if (el.id === "goal") {
    state.goalDraft = el.value;
    state.goalMsg = null;
    document.getElementById("goal-save").disabled = el.value === String(readStore().goal);
  } else if (el.id === "describe") {
    state.describeDraft = el.value;
  } else if (el.dataset.calc) {
    el.value = el.value.replace(/[^\d]/g, "").slice(0, 3);
    state.calc[el.dataset.calc] = el.value;
  } else if (el.dataset.add) {
    state.addDraft[el.dataset.add] = el.value;
  } else if (el.dataset.field) {
    const item = state.items.find((i) => i.id === el.dataset.id);
    if (el.dataset.field === "name") item.name = el.value;
    else {
      el.value = el.value.replace(/[^\d]/g, "").slice(0, 4);
      if (el.value) {
        item.grams = clampGrams(Number(el.value));
        item.confirmed = true;
      }
    }
    patchItem(el.closest("li"), item);
  }
});

/** Bring one food card's numbers, labels and button states in line with its item, without replacing any element. */
function patchItem(li, item) {
  const d = t().scan;
  const [less, more] = li.querySelectorAll('[data-action="step"]');
  less.disabled = item.grams <= GRAMS_MIN;
  more.disabled = item.grams >= GRAMS_MAX;
  less.setAttribute("aria-label", d.less(item.name));
  more.setAttribute("aria-label", d.more(item.name));
  li.querySelector(".stepper").setAttribute("aria-label", d.portion(item.name));
  li.querySelector('[data-action="remove-item"]').setAttribute("aria-label", d.remove(item.name));
  li.querySelector(`label[for="grams-${CSS.escape(item.id)}"]`).textContent = d.grams(item.name);
  li.querySelector("[data-kcal]").textContent = n(itemKcal(item));
  li.querySelector(".portion-chips").setAttribute("aria-label", d.portionSize(item.name));
  li.querySelectorAll('[data-action="portion"]').forEach((chip) =>
    chip.setAttribute("aria-pressed", String(item.grams === clampGrams(item.baseGrams * Number(chip.dataset.factor)))),
  );
  if (!isUnsure(item)) {
    li.querySelector(".unsure-row")?.remove();
    li.querySelector(".grams-input").removeAttribute("aria-describedby");
  }
  document.getElementById("totals").innerHTML = totalsHTML();
}

// Leaving the grams field shows the value actually used (it may have been empty or out of range).
app.addEventListener("focusout", (event) => {
  const el = event.target;
  if (el.dataset?.field !== "grams") return;
  const item = state.items.find((i) => i.id === el.dataset.id);
  if (item) el.value = String(item.grams);
});

app.addEventListener("submit", (event) => {
  event.preventDefault();
  if (event.target.id === "goal-form") {
    const value = Number(state.goalDraft ?? readStore().goal);
    if (!Number.isInteger(value) || value < GOAL_MIN || value > GOAL_MAX) {
      state.goalMsg = { error: t().today.goalError(n(GOAL_MIN), n(GOAL_MAX)) };
      render({ focus: "#goal" });
      return;
    }
    const saved = writeStore({ ...readStore(), goal: value });
    state.goalDraft = null;
    state.goalMsg = saved ? { saved: true } : null;
    if (saved) say(t().today.goalSaved);
    render({ focus: "#goal" });
  } else if (event.target.id === "describe-form") {
    const text = state.describeDraft.trim();
    if (!text) {
      state.phase = { name: "describe", error: t().scan.describeEmpty };
      render({ focus: "#describe" });
      return;
    }
    analyse({ text });
  } else if (event.target.id === "calc-form") {
    const d = t().calc;
    const c = state.calc;
    const key = CALC_STEPS[c.step];
    if (key in CALC_RANGE) {
      const [min, max] = CALC_RANGE[key];
      const value = Number(c[key]);
      c.error =
        c[key] === "" || !Number.isInteger(value) ? d.errRange(min, max)
        : key === "age" && value < 18 ? d.adult
        : value < min || value > max ? d.errRange(min, max)
        : null;
    } else c.error = c[key] ? null : d.choose;
    if (c.error) {
      render({ focus: "#calc-input, .option" });
      return;
    }
    c.step++;
    render();
  } else if (event.target.id === "add-form") {
    const d = t().scan;
    const name = state.addDraft.name.trim();
    const grams = Number(state.addDraft.grams);
    const kcal = Number(state.addDraft.kcal.replace(",", ".")); // Polish keyboards type a decimal comma
    const errors = {};
    if (!name) errors.name = d.errName;
    if (state.addDraft.grams.trim() === "" || !Number.isFinite(grams) || grams < GRAMS_MIN || grams > GRAMS_MAX)
      errors.grams = d.errGrams(n(GRAMS_MIN), n(GRAMS_MAX));
    if (state.addDraft.kcal.trim() === "" || !Number.isFinite(kcal) || kcal < 0 || kcal > 900) errors.kcal = d.errKcal;
    state.addErrors = errors;
    const firstInvalid = ["name", "grams", "kcal"].find((key) => errors[key]);
    if (firstInvalid) {
      render({ focus: `#add-${firstInvalid}` });
      return;
    }
    const item = forReview({ id: uuid(), name, grams: clampGrams(grams), kcalPer100g: kcal, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 0 }, true);
    state.items.push(item);
    say(d.announceAdded(name, itemKcal(item)));
    state.addOpen = false;
    state.addDraft = { name: "", grams: "100", kcal: "" };
    render({ focus: '[data-key="add-open"]' });
  }
});

// A fixed bar must not cover the control that has keyboard focus (WCAG 2.4.11).
app.addEventListener("focusin", (event) => {
  const bar = app.querySelector(".action-bar > div");
  if (!bar || bar.contains(event.target)) return;
  const gap = event.target.getBoundingClientRect().bottom - (bar.getBoundingClientRect().top - 16);
  if (gap > 0) scrollBy(0, gap);
});
// Left open overnight, "today" must move on; and another tab may have logged a meal.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && state.view === "today" && renderedOn !== dayKey(new Date())) render();
});
addEventListener("storage", (event) => {
  if (event.key === STORE_KEY && state.view === "today") render();
});

/* ---------- routing: #today, #day-YYYY-MM-DD, #scan, #settings ---------- */

function route() {
  const hash = location.hash.slice(1);
  state.resetAsk = false; // an unanswered reset question does not survive leaving Settings
  const was = state.view;
  if (hash === "scan") {
    state.view = "scan";
    // A fresh scan logs to the day it was started from; one already under way keeps its day.
    if (was !== "scan" && state.phase.name === "capture") state.scanDay = state.day;
  } else if (hash === "settings") {
    state.view = "settings";
  } else if (hash === "goal") {
    if (was !== "goal") state.calc = newCalc();
    state.view = "goal";
  } else {
    state.view = "today";
    state.day = null;
    const key = /^day-(\d{4}-\d{2}-\d{2})$/.exec(hash)?.[1];
    const today = dayKey(new Date());
    if (key && key < today && dayKey(parseDay(key)) === key) state.day = key;
  }
  if (state.view !== "scan" && state.editing) resetScan(); // leaving an edit drops it
  if (state.view === "settings" || state.view === "goal") state.undo = null;
  state.goalMsg = null;
}
addEventListener("hashchange", () => {
  route();
  render();
});
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => state.theme === "system" && render());

/* ---------- boot: a republish reloads the page, so an estimate being edited is handed back ---------- */

function start(saved) {
  applyTheme();
  route();
  if (saved?.review) {
    state.view = "scan";
    state.items = saved.review.items.map((i) => ({ baseGrams: i.grams, ...i }));
    state.editing = saved.review.editing ?? null;
    state.scanDay = saved.review.scanDay ?? null;
    state.phase = { name: "review", photo: null, source: saved.review.source };
  }
  render();
}
hot?.snapshot?.(() =>
  state.view === "scan" && state.phase.name === "review"
    ? { review: { items: state.items, source: state.phase.source, editing: state.editing, scanDay: state.scanDay } }
    : {},
);
if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});
