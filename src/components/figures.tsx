"use client";

import type { CSSProperties } from "react";
import { dayKey, longDate, macroTargets, slotOf } from "@/lib/days";
import { isDemoPhoto } from "@/lib/demo";
import { isSameLocalDay, sumItems, sumMeals } from "@/lib/nutrition";
import { SLOTS, type Meal, type Slot, type Totals } from "@/lib/types";
import { useI18n } from "./i18n";
import { Icon, SLOT_GLYPHS, SlotIcon } from "./icons";

/** Ring geometry in a 208 box: a thick band cut into blocks with softly rounded corners and thin, even gaps. */
const RING = { outer: 100, inner: 68, corner: 6, gap: 5, mid: 84 };

/**
 * Block shapes for the ring. Each block is drawn smaller by the corner radius and gets a round-joined outline of the same
 * colour, which is what rounds its corners. A very small share is widened to the smallest block that can be drawn.
 */
function ringSectors<T extends { kcal: number }>(parts: T[]): (T & { d: string; from: number; to: number })[] {
  const ro = RING.outer - RING.corner;
  const ri = RING.inner + RING.corner;
  const edge = RING.gap / 2 + RING.corner;
  const least = (2 * edge) / ri + 0.04;
  const total = parts.reduce((sum, part) => sum + part.kcal, 0);
  const raw = parts.map((part) => Math.max(least, (part.kcal / total) * Math.PI * 2));
  const scale = (Math.PI * 2) / raw.reduce((a, b) => a + b, 0);
  const sweeps = raw.map((sweep) => Math.max(least, sweep * scale));
  const point = (r: number, angle: number) => `${(104 + r * Math.sin(angle)).toFixed(2)} ${(104 - r * Math.cos(angle)).toFixed(2)}`;
  return parts.map((part, index) => {
    const from = sweeps.slice(0, index).reduce((a, b) => a + b, 0);
    const to = from + sweeps[index];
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
export function CalorieRing({ eaten, goal, meals }: { eaten: number; goal: number; meals: Meal[] }) {
  const { t, n } = useI18n();
  const parts = SLOTS.map((slot) => ({ slot: slot as Slot | null, className: `ring-seg slot-${slot}`, tone: `var(--slot-${slot})`, kcal: sumMeals(meals.filter((meal) => slotOf(meal) === slot)).kcal })).filter(
    (part) => part.kcal > 0,
  );
  if (eaten < goal) parts.push({ slot: null, className: "ring-track", tone: "var(--sunk-2)", kcal: goal - eaten });
  const sectors = parts.length === 1 ? [] : ringSectors(parts);
  const arcs = sectors.map((part) => <path key={part.className} className={part.className} d={part.d} />);
  // A pictogram sits on every block wide enough to hold it; the key under the ring names them all.
  const marks = sectors.flatMap((part) => {
    if (!part.slot || part.to - part.from < 0.5) return [];
    const mid = (part.from + part.to) / 2;
    const x = 104 + RING.mid * Math.sin(mid) - 11;
    const y = 104 - RING.mid * Math.cos(mid) - 11;
    return [
      <g key={part.slot} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
        <circle className="ring-badge" cx="11" cy="11" r="11" />
        <g className="ring-glyph" transform="translate(3.5 3.5) scale(0.625)">{SLOT_GLYPHS[part.slot]}</g>
      </g>,
    ];
  });
  const inKey = parts.flatMap((part) => (part.slot ? [{ slot: part.slot, kcal: part.kcal }] : []));
  // Soft gradient: each block fades in along the ring. Painted as one sweep of colour, cut to the block shapes.
  const deg = (angle: number) => ((angle * 180) / Math.PI).toFixed(1);
  const sweep = sectors.map((part) => `color-mix(in srgb, ${part.tone} var(--ring-fade), var(--surface)) ${deg(part.from)}deg, ${part.tone} ${deg(part.to)}deg`).join(", ");
  const cut = `url('data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 208 208">${sectors.map((part) => `<path d="${part.d}" stroke="#000" stroke-width="12" stroke-linejoin="round"/>`).join("")}</svg>`,
  )}') center/100% 100%`;
  return (
    <div className="card ring-card">
      <div
        className={sectors.length ? "ring has-paint" : "ring"}
        role="progressbar"
        aria-label={t.today.progressLabel}
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={Math.min(eaten, goal)}
        aria-valuetext={t.today.progressText(n(eaten), n(goal))}
      >
        {sectors.length ? <div className="ring-paint" aria-hidden style={{ background: `conic-gradient(${sweep})`, WebkitMask: cut, mask: cut }} /> : null}
        <svg viewBox="0 0 208 208" aria-hidden>
          {parts.length === 1 ? <circle className={parts[0].className} cx="104" cy="104" r={RING.mid} /> : arcs}
        </svg>
        {marks.length ? <svg className="ring-marks" viewBox="0 0 208 208" aria-hidden>{marks}</svg> : null}
        <div className="ring-center">
          <p className="hero-number tabular">{n(eaten)}</p>
          <p className="hero-label tabular">{t.today.ofGoal(n(goal))}</p>
        </div>
      </div>
      <p className="progress-legend tabular">
        {eaten > goal ? t.today.overLine(n(eaten - goal)) : t.today.leftLine(n(goal - eaten))}
      </p>
      {inKey.length ? (
        <ul className="ring-key" aria-label={t.today.keyLabel}>
          {inKey.map((part) => (
            <li key={part.slot}>
              <SlotIcon slot={part.slot} />
              <span>{t.today.slots[part.slot]}</span>
              <b className="tabular">{n(part.kcal)}</b>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const MACROS = ["protein", "carbs", "fat"] as const;

/** Macros against targets, so the grams have a reference. Each meter is labelled; colour is never the only cue. */
export function MacroCard({ totals, goal }: { totals: Totals; goal: number }) {
  const { t } = useI18n();
  const targets = macroTargets(goal);
  return (
    <div className="card macro-card">
      <dl className="macros">
        {MACROS.map((key) => (
          <div key={key} className={`seg-${key}`} style={{ "--fill": `${Math.min(100, (totals[key] / targets[key]) * 100)}%` } as CSSProperties}>
            <dt>{t.today[key]}</dt>
            <dd className="tabular" aria-label={t.today.macroOf(totals[key], targets[key])}>
              {totals[key]} <span>/ {targets[key]} g</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Compact macro line for the review bar. */
export function MacroLine({ totals }: { totals: Totals }) {
  const { t } = useI18n();
  return (
    <p className="macro-line small muted tabular">
      <span className="sr-only">{t.scan.macros(totals.protein, totals.carbs, totals.fat)}</span>
      {MACROS.map((key) => (
        <span key={key} aria-hidden>
          <span className={`swatch seg-${key}`} />
          {t.today[key][0]} {totals[key]} g
        </span>
      ))}
    </p>
  );
}

const PLOT = 120; // px of bar height at the top of the scale

/** Last 7 days. The target is a band (goal ±10%), not a ceiling. Every bar links to its day. */
export function WeekSection({ meals, goal, viewed }: { meals: Meal[]; goal: number; viewed: string }) {
  const { locale, t, n } = useI18n();
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
    const onDay = meals.filter((m) => isSameLocalDay(m.loggedAt, date));
    const totals = sumMeals(onDay);
    return { date, key: dayKey(date), logged: onDay.length > 0, kcal: totals.kcal, totals };
  });
  const heading = <h2 id="week-h" className="t-section">{t.today.weekHeading}</h2>;
  if (!days.some((day) => day.logged))
    return (
      <section className="section" aria-labelledby="week-h">
        {heading}
        <div className="card empty"><p className="small muted">{t.today.weekEmpty}</p></div>
      </section>
    );

  const lo = Math.round(goal * 0.9);
  const hi = Math.round(goal * 1.1);
  const top = Math.max(hi * 1.05, ...days.map((day) => day.kcal));
  // Today is still filling up, so the stats only count days that are over.
  const full = days.slice(0, 6).filter((day) => day.logged);
  const average = full.length ? Math.round(full.reduce((a, day) => a + day.kcal, 0) / full.length) : 0;
  // One plain sentence about macros instead of a second chart: the macro that missed its target most often.
  const targets = macroTargets(goal);
  let insight = "";
  if (full.length >= 2) {
    const misses = (["protein", "carbs", "fat"] as const).flatMap((key) => [
      { key, kind: "under" as const, count: full.filter((day) => day.totals[key] < targets[key] * 0.9).length },
      { key, kind: "over" as const, count: full.filter((day) => day.totals[key] > targets[key] * 1.1).length },
    ]);
    const worst = misses.reduce((a, b) => (b.count > a.count ? b : a));
    insight = worst.count * 2 > full.length ? t.today.weekMacro[worst.kind](t.today[worst.key], worst.count, full.length) : t.today.weekMacro.ok;
  }
  const onTarget = full.filter((day) => day.kcal >= lo && day.kcal <= hi).length;

  return (
    <section className="section" aria-labelledby="week-h">
      {heading}
      <div className="card week-card">
        <p className="goal-key tabular"><span aria-hidden />{t.today.weekTarget(n(lo), n(hi))}</p>
        <div className="week-chart">
          <div className="band" aria-hidden style={{ bottom: 28 + (lo / top) * PLOT, height: ((hi - lo) / top) * PLOT }} />
          {days.map((day, i) => {
            const label = day.logged ? t.today.weekDayLink(longDate(day.date, locale), n(day.kcal)) : t.today.weekNoMealsLink(longDate(day.date, locale));
            return (
              <a key={day.key} className="col" href={i === 6 ? "#today" : `#day-${day.key}`} aria-current={day.key === viewed ? "date" : undefined} aria-label={label} title={label}>
                <span className="col-plot">
                  {day.logged ? (
                    <>
                      <span className="col-value tabular">{n(day.kcal)}</span>
                      <span className="col-bar" style={{ height: Math.max(4, (day.kcal / top) * PLOT) }} />
                    </>
                  ) : (
                    <span className="col-bar is-empty" />
                  )}
                </span>
                <span className="col-day">{i === 6 ? t.today.heading : day.date.toLocaleDateString(locale, { weekday: "short" })}</span>
              </a>
            );
          })}
        </div>
        {full.length ? (
          <dl className="week-stats">
            <div><dt>{t.today.weekAvgFull}</dt><dd className="tabular">{n(average)} kcal</dd></div>
            <div><dt>{t.today.weekOnTarget}</dt><dd className="tabular">{t.today.weekOf(onTarget, full.length)}</dd></div>
          </dl>
        ) : (
          <p className="week-soon small muted">{t.today.weekSoon}</p>
        )}
        {insight ? <p className="week-insight small">{insight}</p> : null}
      </div>
    </section>
  );
}

/** Day switcher at the top: the last 7 days, with a dot on days that have meals. */
export function DayStrip({ meals, viewed }: { meals: Meal[]; viewed: string }) {
  const { locale, t, n } = useI18n();
  const today = new Date();
  return (
    <nav className="strip" aria-label={t.today.stripLabel}>
      {Array.from({ length: 7 }, (_, i) => {
        const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
        const key = dayKey(date);
        const onDay = meals.filter((m) => isSameLocalDay(m.loggedAt, date));
        const label = onDay.length ? t.today.weekDayLink(longDate(date, locale), n(sumMeals(onDay).kcal)) : t.today.weekNoMealsLink(longDate(date, locale));
        return (
          <a key={key} className="strip-day" href={i === 6 ? "#today" : `#day-${key}`} aria-current={key === viewed ? "date" : undefined} aria-label={label}>
            <span className="strip-wd">{date.toLocaleDateString(locale, { weekday: "short" })}</span>
            <span className="strip-num tabular">{date.getDate()}</span>
            <span className={`strip-dot ${onDay.length ? "is-on" : ""}`} />
          </a>
        );
      })}
    </nav>
  );
}

export function MealThumb({ src }: { src: string | null | undefined }) {
  return src && (src.startsWith("data:image/") || isDemoPhoto(src)) ? (
    // eslint-disable-next-line @next/next/no-img-element -- local data URL or a small sample photo, nothing to optimise
    <img className="thumb" src={src} alt="" />
  ) : (
    <div className="thumb thumb-empty" aria-hidden><Icon name="cutlery" /></div>
  );
}

export const mealNames = (meal: Meal) => meal.items.map((i) => i.name).join(", ");

/** "Log again" list: the whole row is one button. */
export function RecentList({ meals, onLog }: { meals: Meal[]; onLog: (meal: Meal) => void }) {
  const { t, n } = useI18n();
  return (
    <ul className="list">
      {meals.map((meal) => {
        const names = mealNames(meal);
        const kcal = n(sumItems(meal.items).kcal);
        return (
          <li key={meal.id} className="card meal">
            <button type="button" className="meal-open" onClick={() => onLog(meal)} aria-label={t.today.againItem(names, kcal)}>
              <MealThumb src={meal.thumbnail} />
              <span className="meal-body">
                <span className="meal-name">{names}</span>
                <span className="small muted tabular">{kcal} kcal</span>
              </span>
              <span className="add" aria-hidden><Icon name="plus" width={2.5} /></span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
