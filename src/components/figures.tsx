"use client";

import type { CSSProperties } from "react";
import { dayKey, longDate, macroTargets } from "@/lib/days";
import { isSameLocalDay, sumItems, sumMeals } from "@/lib/nutrition";
import type { Meal, Totals } from "@/lib/types";
import { useI18n } from "./i18n";
import { Icon } from "./icons";

const RING_R = 92;
const RING_C = 2 * Math.PI * RING_R;

/** Calorie ring. Arc and number say the same thing: how much is eaten. Past the goal, a second lap starts in a darker step. */
export function CalorieRing({ eaten, goal }: { eaten: number; goal: number }) {
  const { t, n } = useI18n();
  const share = Math.min(1, eaten / goal);
  const over = eaten > goal ? Math.min(1, (eaten - goal) / goal) : 0;
  const arc = (className: string, part: number) => (
    <circle className={className} cx="104" cy="104" r={RING_R} strokeDasharray={RING_C} strokeDashoffset={RING_C * (1 - part)} transform="rotate(-90 104 104)" />
  );
  return (
    <div className="card ring-card">
      <div
        className="ring"
        role="progressbar"
        aria-label={t.today.progressLabel}
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={Math.min(eaten, goal)}
        aria-valuetext={t.today.progressText(n(eaten), n(goal))}
      >
        <svg viewBox="0 0 208 208" aria-hidden>
          <circle className="ring-track" cx="104" cy="104" r={RING_R} />
          {share > 0 ? arc("ring-fill", share) : null}
          {over > 0 ? arc("ring-over", over) : null}
        </svg>
        <div className="ring-center">
          <p className="hero-number tabular">{n(eaten)}</p>
          <p className="hero-label tabular">{t.today.ofGoal(n(goal))}</p>
        </div>
      </div>
      <p className="progress-legend tabular">
        {eaten > goal ? t.today.overLine(n(eaten - goal)) : t.today.leftLine(n(goal - eaten))}
      </p>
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
  return src?.startsWith("data:image/") ? (
    // eslint-disable-next-line @next/next/no-img-element -- local data URL, nothing to optimise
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
