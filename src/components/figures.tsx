"use client";

import { useState } from "react";
import { isSameLocalDay, sumMeals } from "@/lib/nutrition";
import type { Meal, Totals } from "@/lib/types";
import { useI18n } from "./i18n";

const RING_R = 92;
const RING_C = 2 * Math.PI * RING_R;

/** Calorie ring: eaten against the goal. The number in the middle is the headline; the ring is the meter. */
export function CalorieRing({ eaten, goal }: { eaten: number; goal: number }) {
  const { t, n } = useI18n();
  const remaining = goal - eaten;
  const share = Math.min(1, eaten / goal);
  return (
    <div className="mt-3 grid place-items-center rounded-big bg-surface px-4 py-6">
      <div
        role="progressbar"
        aria-label={t.today.progressLabel}
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={Math.min(eaten, goal)}
        aria-valuetext={t.today.progressText(n(eaten), n(goal))}
        className="relative aspect-square w-full max-w-62"
      >
        <svg viewBox="0 0 208 208" aria-hidden className="size-full fill-none stroke-16">
          <circle cx="104" cy="104" r={RING_R} className="stroke-energy-track" />
          {share > 0 ? (
            <circle
              cx="104"
              cy="104"
              r={RING_R}
              strokeLinecap="round"
              strokeDasharray={RING_C}
              strokeDashoffset={RING_C * (1 - share)}
              transform="rotate(-90 104 104)"
              className="stroke-energy transition-[stroke-dashoffset] duration-500 ease-ui"
            />
          ) : null}
        </svg>
        <div className="absolute inset-0 grid place-content-center px-8 text-center">
          <p className="text-[3.25rem] leading-none font-semibold tracking-[-0.04em] tabular">
            {n(Math.abs(remaining))}
          </p>
          <p className="mt-1.5 text-[0.9375rem] leading-snug text-muted">
            {remaining < 0 ? t.today.over : t.today.left}
          </p>
        </div>
      </div>
    </div>
  );
}

const MACRO_FILL = { protein: "bg-protein", carbs: "bg-carbs", fat: "bg-fat" } as const;

/** Macros: one bar split by share of energy (4 kcal per g of protein and carbs, 9 per g of fat), with a legend that carries the grams. */
export function MacroCard({ totals }: { totals: Totals }) {
  const { t } = useI18n();
  const parts = [
    { key: "protein", label: t.today.protein, grams: totals.protein, kcal: totals.protein * 4 },
    { key: "carbs", label: t.today.carbs, grams: totals.carbs, kcal: totals.carbs * 4 },
    { key: "fat", label: t.today.fat, grams: totals.fat, kcal: totals.fat * 9 },
  ] as const;
  const sum = parts.reduce((a, p) => a + p.kcal, 0);
  const pct = (kcal: number) => Math.round((kcal / sum) * 100);
  return (
    <div className="mt-3 rounded-card bg-surface px-4 pt-5 pb-1">
      <div aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-full empty:bg-sunk-2">
        {sum > 0
          ? parts
              .filter((p) => p.kcal > 0)
              .map((p) => (
                <span
                  key={p.key}
                  title={`${p.label}: ${p.grams} g, ${pct(p.kcal)}%`}
                  className={`min-w-1 ${MACRO_FILL[p.key]}`}
                  style={{ flexGrow: p.kcal }}
                />
              ))
          : null}
      </div>
      <dl className="mt-1 flex justify-between gap-2">
        {parts.map((p) => (
          <div key={p.key} className="px-1 py-3">
            <dt className="text-[0.8125rem] font-medium whitespace-nowrap text-muted">
              <span aria-hidden className={`mr-1.5 inline-block size-2.5 rounded-[3px] ${MACRO_FILL[p.key]}`} />
              {p.label}
            </dt>
            <dd className="mt-0.5 text-lg font-semibold tabular">
              {p.grams} g{sum > 0 ? <span className="sr-only">, {pct(p.kcal)}%</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function MacroLine({ totals }: { totals: Totals }) {
  const { t } = useI18n();
  return (
    <p
      aria-label={t.scan.macros(totals.protein, totals.carbs, totals.fat)}
      className="mt-1.5 flex gap-3 text-sm text-muted tabular"
    >
      {(["protein", "carbs", "fat"] as const).map((key) => (
        <span key={key} aria-hidden>
          <span className={`mr-1 inline-block size-2 rounded-[3px] ${MACRO_FILL[key]}`} />
          {t.today[key][0]} {totals[key]} g
        </span>
      ))}
    </p>
  );
}

/** Last 7 days against the goal. Tapping a day shows its value in the readout, which stands in for a hover tooltip on touch. */
export function WeekSection({ meals, goal }: { meals: Meal[]; goal: number }) {
  const { locale, t, n } = useI18n();
  const [selectedIndex, setSelectedIndex] = useState(6);
  const d = t.today;
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
    const dayMeals = meals.filter((m) => isSameLocalDay(m.loggedAt, date));
    return { date, logged: dayMeals.length > 0, kcal: sumMeals(dayMeals).kcal };
  });
  const logged = days.filter((day) => day.logged);
  const heading = (
    <h2 id="week-heading" className="t-section">
      {d.weekHeading}
    </h2>
  );
  if (!logged.length) {
    return (
      <section aria-labelledby="week-heading" className="mt-10">
        {heading}
        <div className="mt-4 rounded-card bg-surface px-5 py-8 text-center text-sm text-muted">
          {d.weekEmpty}
        </div>
      </section>
    );
  }

  const top = Math.max(goal * 1.15, ...days.map((day) => day.kcal));
  const long = (date: Date) =>
    date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  const selected = days[selectedIndex];
  const average = Math.round(logged.reduce((a, day) => a + day.kcal, 0) / logged.length);
  const within = logged.filter((day) => day.kcal <= goal).length;

  return (
    <section aria-labelledby="week-heading" className="mt-10">
      {heading}
      <div className="mt-4 rounded-card bg-surface px-4 pt-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <p aria-live="polite" className="flex flex-col gap-0.5">
            <strong className="text-[1.375rem] font-semibold tracking-[-0.02em] tabular">
              {selected.logged ? `${n(selected.kcal)} kcal` : d.noMeals}
            </strong>
            <span className="text-sm text-muted">{long(selected.date)}</span>
          </p>
          <p className="inline-flex items-center gap-1.5 pt-1.5 text-[0.8125rem] whitespace-nowrap text-muted tabular">
            <span aria-hidden className="w-4.5 border-t border-dashed border-faint" />
            {d.goal(n(goal))}
          </p>
        </div>

        <div className="relative mt-4 flex gap-1">
          {/* The plot is 120px tall; the goal line is placed as a share of that height. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-faint"
            style={{ top: 120 - (goal / top) * 120 }}
          />
          {days.map((day, i) => {
            const label = day.logged ? d.weekDay(long(day.date), n(day.kcal)) : d.weekNoMeals(long(day.date));
            const pressed = i === selectedIndex;
            return (
              <button
                key={i}
                type="button"
                aria-pressed={pressed}
                aria-label={label}
                title={label}
                onClick={() => setSelectedIndex(i)}
                className="group flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-[10px]"
              >
                <span className="flex h-30 w-full items-end justify-center">
                  {day.logged ? (
                    <span
                      className="w-[62%] max-w-7 rounded-t bg-energy-soft transition-[height,background-color] duration-300 ease-ui group-hover:bg-energy group-aria-pressed:bg-energy"
                      style={{ height: `${Math.max(4, (day.kcal / top) * 100)}%` }}
                    />
                  ) : (
                    <span className="h-1 w-[62%] max-w-7 rounded-xs bg-sunk-2 group-aria-pressed:bg-faint" />
                  )}
                </span>
                <span className="min-h-5.5 text-[0.78rem] font-medium whitespace-nowrap text-muted group-aria-pressed:font-semibold group-aria-pressed:text-ink">
                  {i === 6 ? d.heading : day.date.toLocaleDateString(locale, { weekday: "short" })}
                </span>
              </button>
            );
          })}
        </div>

        <dl className="mt-3 grid grid-cols-2 border-t border-line pt-3">
          <div>
            <dt className="text-[0.8125rem] font-medium text-muted">{d.weekAvg}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular">{n(average)} kcal</dd>
          </div>
          <div>
            <dt className="text-[0.8125rem] font-medium text-muted">{d.weekWithin}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular">{d.weekOf(within, logged.length)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
