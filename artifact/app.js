// View layer of the Calorie Scan artifact. Logic in ./lib is generated from the app's TypeScript.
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
import { recognise } from "./recognise.js";
import { preparePhoto } from "./lib/image.js";

const STORE_KEY = "calorie-scan:v1"; // same key and shape as the app, so saved meals keep loading
const LOCALE_KEY = "calorie-scan:lang";
const GOAL_MIN = 800;
const GOAL_MAX = 6000;

const app = document.getElementById("app");
const hot = window.claude?.hot;

/* ---------- storage: this browser only; works in memory if storage is blocked ---------- */

let memory = { goal: 2000, meals: [] };
function readStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) memory = { goal: 2000, meals: [], ...JSON.parse(raw) };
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
    return false;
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

/* ---------- state ---------- */

const state = {
  locale: pickLocale(),
  view: location.hash === "#scan" ? "scan" : "today",
  phase: { name: "capture" }, // capture | analysing | failed | review
  items: [],
  undo: null,
  weekDay: 6, // selected column in the 7-day chart; 6 is today
  goalDraft: null,
  goalMsg: null, // { error?: string, saved?: true }
  addOpen: false,
  addDraft: { name: "", grams: "100", kcal: "" },
  addErrors: {},
  saveError: false,
  announce: "",
};
let analysis = 0; // bumps to drop the result of a superseded estimate
let abort = null; // stops the in-flight request to Claude

const t = () => dictionaries[state.locale];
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
  error: icon('<path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v5M12 16.5v.01"/>'),
};

const notice = (tone, title, body = "") =>
  `<div class="card notice ${tone}">${tone === "caution" ? ICONS.caution : ICONS.error}<div><p><strong>${esc(title)}</strong></p>${body ? `<p>${esc(body)}</p>` : ""}</div></div>`;

/* ---------- figures ---------- */

const RING_R = 92;
const RING_C = 2 * Math.PI * RING_R;

/** Calorie ring: eaten against the goal. The number in the middle is the headline; the ring is the meter. */
function ring(eaten, goal, remaining) {
  const d = t().today;
  const share = Math.min(1, eaten / goal);
  return `<div class="card ring-card">
    <div class="ring" role="progressbar" aria-label="${esc(d.progressLabel)}" aria-valuemin="0" aria-valuemax="${goal}"
      aria-valuenow="${Math.min(eaten, goal)}" aria-valuetext="${esc(d.progressText(n(eaten), n(goal)))}">
      <svg viewBox="0 0 208 208" aria-hidden="true">
        <circle class="ring-track" cx="104" cy="104" r="${RING_R}"/>
        ${share > 0 ? `<circle class="ring-fill" cx="104" cy="104" r="${RING_R}" stroke-dasharray="${RING_C}" stroke-dashoffset="${RING_C * (1 - share)}" transform="rotate(-90 104 104)"/>` : ""}
      </svg>
      <div class="ring-center">
        <p class="hero-number tabular">${n(Math.abs(remaining))}</p>
        <p class="hero-label">${esc(remaining < 0 ? d.over : d.left)}</p>
      </div>
    </div>
  </div>`;
}

/** Macros: one bar split by share of energy (4 kcal per g of protein and carbs, 9 per g of fat), with a legend that carries the grams. */
function macroCard(totals) {
  const d = t().today;
  const parts = [
    { key: "protein", label: d.protein, grams: totals.protein, kcal: totals.protein * 4 },
    { key: "carbs", label: d.carbs, grams: totals.carbs, kcal: totals.carbs * 4 },
    { key: "fat", label: d.fat, grams: totals.fat, kcal: totals.fat * 9 },
  ];
  const sum = parts.reduce((a, p) => a + p.kcal, 0);
  const pct = (p) => Math.round((p.kcal / sum) * 100);
  const bar = sum
    ? parts
        .filter((p) => p.kcal > 0)
        .map((p) => `<span class="seg seg-${p.key}" style="flex-grow:${p.kcal}" title="${esc(`${p.label}: ${p.grams} g, ${pct(p)}%`)}"></span>`)
        .join("")
    : "";
  return `<div class="card macro-card">
    <div class="segbar" aria-hidden="true">${bar}</div>
    <dl class="macros">${parts
      .map(
        (p) => `<div><dt><span class="swatch seg-${p.key}" aria-hidden="true"></span>${esc(p.label)}</dt>
          <dd class="tabular">${p.grams} g${sum ? `<span class="sr-only">, ${pct(p)}%</span>` : ""}</dd></div>`,
      )
      .join("")}</dl>
  </div>`;
}

/** Last 7 days against the goal. Tapping a day shows its value in the readout, which stands in for a hover tooltip on touch. */
function weekSection(store) {
  const d = t().today;
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
    const meals = store.meals.filter((m) => isSameLocalDay(m.loggedAt, date));
    return { date, logged: meals.length > 0, kcal: sumMeals(meals).kcal };
  });
  const logged = days.filter((day) => day.logged);
  const heading = `<h2 id="week-h" class="t-section">${esc(d.weekHeading)}</h2>`;
  if (!logged.length)
    return `<section class="section" aria-labelledby="week-h">${heading}
      <div class="card empty"><p class="small muted">${esc(d.weekEmpty)}</p></div></section>`;

  const top = Math.max(store.goal * 1.15, ...days.map((day) => day.kcal));
  const long = (date) => date.toLocaleDateString(state.locale, { weekday: "long", day: "numeric", month: "long" });
  const selected = days[state.weekDay];
  const average = Math.round(logged.reduce((a, day) => a + day.kcal, 0) / logged.length);
  const within = logged.filter((day) => day.kcal <= store.goal).length;

  const columns = days
    .map((day, i) => {
      const label = day.logged ? d.weekDay(long(day.date), n(day.kcal)) : d.weekNoMeals(long(day.date));
      return `<button type="button" class="col" data-action="week-day" data-index="${i}" data-key="week-${i}" aria-pressed="${i === state.weekDay}" aria-label="${esc(label)}" title="${esc(label)}">
        <span class="col-plot"><span class="col-bar ${day.logged ? "" : "is-empty"}" style="height:${day.logged ? Math.max(4, (day.kcal / top) * 100) : 0}%"></span></span>
        <span class="col-day">${esc(i === 6 ? d.heading : day.date.toLocaleDateString(state.locale, { weekday: "short" }))}</span>
      </button>`;
    })
    .join("");

  return `<section class="section" aria-labelledby="week-h">${heading}
    <div class="card week-card">
      <div class="week-head">
        <p class="week-readout" aria-live="polite"><strong class="tabular">${selected.logged ? `${n(selected.kcal)} kcal` : esc(d.noMeals)}</strong>
          <span class="small muted">${esc(long(selected.date))}</span></p>
        <p class="goal-key tabular"><span aria-hidden="true"></span>${esc(d.goal(n(store.goal)))}</p>
      </div>
      <div class="week-chart">
        <div class="goal-line" aria-hidden="true" style="--at:${(store.goal / top) * 100}"></div>
        ${columns}
      </div>
      <dl class="week-stats">
        <div><dt>${esc(d.weekAvg)}</dt><dd class="tabular">${n(average)} kcal</dd></div>
        <div><dt>${esc(d.weekWithin)}</dt><dd class="tabular">${esc(d.weekOf(within, logged.length))}</dd></div>
      </dl>
    </div></section>`;
}

/* ---------- Today ---------- */

function todayView() {
  const d = t().today;
  const store = readStore();
  const now = new Date();
  const meals = store.meals.filter((m) => isSameLocalDay(m.loggedAt, now));
  const totals = sumMeals(meals);
  const remaining = store.goal - totals.kcal;
  const goalDraft = state.goalDraft ?? String(store.goal);
  const msg = state.goalMsg;

  const mealCards = meals
    .map((meal) => {
      const time = new Date(meal.loggedAt).toLocaleTimeString(state.locale, { hour: "numeric", minute: "2-digit" });
      const names = meal.items.map((i) => i.name).join(", ");
      const thumb = meal.thumbnail?.startsWith("data:image/")
        ? `<img class="thumb" src="${esc(meal.thumbnail)}" alt="">`
        : `<div class="thumb thumb-empty" aria-hidden="true">${ICONS.cutlery}</div>`;
      return `<li class="card meal">${thumb}
        <div class="meal-body">
          <p class="small muted">${esc(time)}</p>
          <p class="meal-name">${esc(names)}</p>
          <p class="small muted tabular">${n(sumItems(meal.items).kcal)} kcal</p>
        </div>
        <button type="button" class="icon-btn" data-action="remove-meal" data-id="${esc(meal.id)}" data-key="rm-${esc(meal.id)}" aria-label="${esc(d.removeMeal(time, names))}">${ICONS.close}</button>
      </li>`;
    })
    .join("");

  return `
    <header><p class="date">${esc(now.toLocaleDateString(state.locale, { weekday: "long", day: "numeric", month: "long" }))}</p></header>
    <main id="main" class="today-main">
      <h1 class="sr-only" tabindex="-1">${esc(d.heading)}</h1>
      <section aria-labelledby="budget-h">
        <h2 id="budget-h" class="sr-only">${esc(d.budget)}</h2>
        ${ring(totals.kcal, store.goal, remaining)}
        <p class="progress-legend tabular"><span>${esc(d.eaten(n(totals.kcal)))}</span><span>${esc(d.goal(n(store.goal)))}</span></p>
        ${macroCard(totals)}
      </section>

      <section class="section" aria-labelledby="meals-h">
        <h2 id="meals-h" class="t-section">${esc(d.meals)}</h2>
        <div aria-live="polite">${
          state.undo
            ? `<p class="toast">${esc(d.removed)}<button type="button" data-action="undo" data-key="undo">${esc(d.undo)}</button></p>`
            : ""
        }</div>
        ${
          meals.length
            ? `<ul class="list">${mealCards}</ul>`
            : `<div class="card empty"><p><strong>${esc(d.emptyTitle)}</strong></p><p class="small muted">${esc(d.emptyBody)}</p></div>`
        }
      </section>

      ${weekSection(store)}

      <section class="section" aria-labelledby="goal-h">
        <h2 id="goal-h" class="t-section">${esc(d.goalHeading)}</h2>
        <form id="goal-form" novalidate style="margin-top:12px">
          <label class="label" for="goal">${esc(d.goalLabel)}</label>
          <div class="goal-row">
            <input class="field tabular" id="goal" inputmode="numeric" autocomplete="off" value="${esc(goalDraft)}"
              ${msg?.error ? 'aria-invalid="true"' : ""} aria-describedby="goal-msg">
            <button type="submit" class="btn btn-secondary" id="goal-save" ${goalDraft === String(store.goal) ? "disabled" : ""}>${esc(d.save)}</button>
          </div>
          <p id="goal-msg" aria-live="polite" class="form-msg ${msg?.error ? "is-error" : ""}">${esc(msg?.error ?? (msg?.saved ? d.goalSaved : ""))}</p>
        </form>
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
    </main>
    <div class="action-bar"><div><a class="btn btn-primary btn-block" href="#scan">${ICONS.camera}${esc(d.scan)}</a></div></div>`;
}

/* ---------- Scan ---------- */

function itemRow(item) {
  const d = t().scan;
  const id = esc(item.id);
  const name = esc(item.name);
  const unsure = item.confidence !== undefined && item.confidence < LOW_CONFIDENCE;
  return `<li class="card">
    <div class="item-head">
      <div>
        <label class="sr-only" for="name-${id}">${esc(d.foodName)}</label>
        <input class="name-input" id="name-${id}" data-field="name" data-id="${id}" data-key="name-${id}" autocomplete="off" value="${name}">
        ${unsure ? `<p class="pill" id="unsure-${id}">${ICONS.caution}${esc(d.unsure)}</p>` : ""}
      </div>
      <button type="button" class="icon-btn" data-action="remove-item" data-id="${id}" aria-label="${esc(d.remove(item.name))}">${ICONS.close}</button>
    </div>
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
    <h3 style="font-size:18px;font-weight:600;letter-spacing:-0.01em">${esc(d.addFood)}</h3>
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
  const totals = sumItems(state.items);
  return `<p class="total-kcal tabular">${n(totals.kcal)} <span>kcal</span></p>
    <p class="macro-line small muted tabular" aria-label="${esc(t().scan.macros(totals.protein, totals.carbs, totals.fat))}">${[
      ["protein", totals.protein],
      ["carbs", totals.carbs],
      ["fat", totals.fat],
    ]
      .map(([key, grams]) => `<span aria-hidden="true"><span class="swatch seg-${key}"></span>${esc(t().today[key][0])} ${grams} g</span>`)
      .join("")}</p>`;
}

function scanView() {
  const d = t().scan;
  const p = state.phase;
  const title = { capture: d.titleCapture, analysing: d.titleAnalysing, failed: d.titleFailed, review: d.titleReview }[p.name];
  const photo = p.photo ? `<img class="photo" src="${esc(p.photo.preview)}" alt="${esc(d.photoAlt)}">` : "";
  let body = "";
  let bar = "";

  if (p.name === "capture") {
    body = `<p class="intro">${esc(d.hint)}</p>
      <div class="placeholder" aria-hidden="true">${ICONS.camera}</div>
      ${p.error ? `<div role="alert">${notice("error", p.error)}</div>` : ""}
      <!-- The native file input is the camera entry point: it needs no permission prompt and falls back to a file picker. -->
      <input type="file" id="file-camera" accept="image/*" capture="environment" hidden>
      <input type="file" id="file-library" accept="image/*" hidden>
      <div class="stack" style="margin-top:24px">
        <button type="button" class="btn btn-primary" data-action="pick" data-input="file-camera" data-key="take">${esc(d.take)}</button>
        <button type="button" class="btn btn-secondary" data-action="pick" data-input="file-library" data-key="library">${esc(d.library)}</button>
        <button type="button" class="text-link" data-action="manual">${esc(d.manual)}</button>
      </div>`;
  } else if (p.name === "analysing") {
    body = `${photo}
      <div role="status" style="margin-top:24px"><p style="font-weight:500">${esc(d.analysing)}</p><p class="small muted">${esc(d.analysingHint)}</p></div>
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
    body = `<p class="intro">${esc(p.source === "manual" ? d.introManual : d.introEstimate)}</p>
      ${photo ? `${photo}<button type="button" class="text-link small" style="margin-top:4px" data-action="retake">${esc(d.retake)}</button>` : ""}
      ${p.source === "stub" ? notice("caution", d.stubTitle, d.stubBody) : ""}
      <h2 class="t-section" style="margin-top:32px">${esc(d.count(count))}</h2>
      ${
        count
          ? `<ul class="list">${state.items.map(itemRow).join("")}</ul>`
          : `<p class="muted" style="margin-top:8px">${esc(p.source === "manual" ? d.emptyManual : d.emptyEstimate)}</p>`
      }
      ${addForm()}
      <p class="sr-only" aria-live="polite">${esc(state.announce)}</p>`;
    bar = `<div class="action-bar"><div>
        ${state.saveError ? `<p role="alert" class="error-text" style="margin:0 0 8px">${esc(d.saveError)}</p>` : ""}
        <div class="totals-row"><div id="totals">${totalsHTML()}</div>
        <button type="button" class="btn btn-primary" data-action="log" data-key="log" ${count ? "" : "disabled"}>${esc(d.log)}</button></div>
      </div></div>`;
  }

  return `<header><a class="back" href="#today">${ICONS.back}${esc(d.back)}</a></header>
    <main id="main" class="scan-main"><h1 class="t-page" tabindex="-1">${esc(title)}</h1>${body}</main>${bar}`;
}

/* ---------- render ---------- */

let lastScreen = "";
function render({ focus } = {}) {
  const activeKey = document.activeElement?.dataset?.key;
  document.documentElement.lang = state.locale;
  document.getElementById("skip").textContent = t().skip;
  document.title = state.view === "scan" ? `${t().meta.scanTitle} · Calorie Scan` : "Calorie Scan";
  app.innerHTML = state.view === "scan" ? scanView() : todayView();

  // Each screen swap moves focus to its heading; within a screen, focus stays on the control that was used.
  const screen = state.view === "scan" ? `scan:${state.phase.name}` : "today";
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
    phase: { name: "capture" },
    items: [],
    addOpen: false,
    addDraft: { name: "", grams: "100", kcal: "" },
    addErrors: {},
    saveError: false,
    announce: "",
  });
}

async function analyse(photo) {
  const run = ++analysis;
  abort?.abort();
  abort = new AbortController(); // a new controller per request
  state.phase = { name: "analysing", photo };
  render();
  try {
    const result = await recognise(photo.upload, state.locale, abort.signal);
    if (run !== analysis) return;
    state.items = result.items.map((i) => ({ ...i, id: uuid() }));
    state.phase = { name: "review", photo, source: result.source };
  } catch (error) {
    if (run !== analysis || error?.reason === "cancelled") return;
    state.phase = { name: "failed", photo, reason: navigator.onLine ? (error?.reason ?? "generic") : "offline" };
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
  "week-day"(el) {
    state.weekDay = Number(el.dataset.index);
    render();
  },
  "remove-meal"(el) {
    const store = readStore();
    state.undo = store.meals.find((m) => m.id === el.dataset.id) ?? null;
    writeStore({ ...store, meals: store.meals.filter((m) => m.id !== el.dataset.id) });
    render({ focus: '[data-key="undo"]' });
  },
  undo() {
    const store = readStore();
    writeStore({ ...store, meals: [state.undo, ...store.meals] });
    state.undo = null;
    render({ focus: "#meals-h" });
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
    analyse(state.phase.photo);
  },
  step(el) {
    const item = state.items.find((i) => i.id === el.dataset.id);
    item.grams = clampGrams(item.grams + Number(el.dataset.delta));
    render();
  },
  "remove-item"(el) {
    const item = state.items.find((i) => i.id === el.dataset.id);
    state.items = state.items.filter((i) => i !== item);
    state.announce = t().scan.announceRemoved(item.name);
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
    const ok = writeStore({
      ...store,
      meals: [
        { id: uuid(), loggedAt: new Date().toISOString(), thumbnail: state.phase.photo?.thumbnail ?? null, items: state.items },
        ...store.meals,
      ],
    });
    if (!ok) {
      state.saveError = true;
      render();
      return;
    }
    resetScan();
    location.hash = "#today";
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
    await analyse(await preparePhoto(file));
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
  } else if (el.dataset.add) {
    state.addDraft[el.dataset.add] = el.value;
  } else if (el.dataset.field) {
    const item = state.items.find((i) => i.id === el.dataset.id);
    if (el.dataset.field === "name") item.name = el.value;
    else {
      el.value = el.value.replace(/[^\d]/g, "").slice(0, 4);
      if (el.value) item.grams = clampGrams(Number(el.value));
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
    render({ focus: "#goal" });
  } else if (event.target.id === "add-form") {
    const d = t().scan;
    const name = state.addDraft.name.trim();
    const grams = Number(state.addDraft.grams);
    const kcal = Number(state.addDraft.kcal);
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
    const item = { id: uuid(), name, grams: clampGrams(grams), kcalPer100g: kcal, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 0 };
    state.items.push(item);
    state.announce = d.announceAdded(name, itemKcal(item));
    state.addOpen = false;
    state.addDraft = { name: "", grams: "100", kcal: "" };
    render({ focus: '[data-key="add-open"]' });
  }
});

addEventListener("hashchange", () => {
  state.view = location.hash === "#scan" ? "scan" : "today";
  state.goalMsg = null;
  render();
});

/* ---------- boot: a republish reloads the page, so an estimate being edited is handed back ---------- */

function start(saved) {
  if (saved?.review) {
    state.view = "scan";
    state.items = saved.review.items;
    state.phase = { name: "review", photo: null, source: saved.review.source };
  }
  render();
}
hot?.snapshot?.(() =>
  state.view === "scan" && state.phase.name === "review"
    ? { review: { items: state.items, source: state.phase.source } }
    : {},
);
if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});
