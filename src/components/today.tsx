"use client";

import { useState } from "react";
import { LOCALE_COOKIE, localeNames, locales } from "@/lib/i18n";
import { isSameLocalDay, sumItems, sumMeals } from "@/lib/nutrition";
import { addMeal, removeMeal, setGoal, useStore } from "@/lib/store";
import type { Meal } from "@/lib/types";
import Link from "next/link";
import { useI18n } from "./i18n";
import { Button, LinkButton } from "./ui";

const GOAL_MIN = 800;
const GOAL_MAX = 6000;

export function Today() {
  const { locale, t, n, path } = useI18n();
  const store = useStore();
  const [undo, setUndo] = useState<Meal | null>(null);

  if (!store) return <TodaySkeleton />;

  const now = new Date();
  const meals = store.meals.filter((m) => isSameLocalDay(m.loggedAt, now));
  const totals = sumMeals(meals);
  const remaining = store.goal - totals.kcal;
  const over = remaining < 0;
  const progress = Math.min(100, Math.round((totals.kcal / store.goal) * 100));

  return (
    <>
      <header className="pt-8">
        <p className="text-sm font-medium text-muted">
          {now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}
        </p>
        <h1 className="sr-only">{t.today.heading}</h1>
      </header>

      <main id="main" className="flex-1 pb-32">
        <section aria-labelledby="budget-heading" className="pt-3">
          <h2 id="budget-heading" className="sr-only">
            {t.today.budget}
          </h2>
          <p className="text-[4.5rem] leading-none font-semibold tracking-[-0.04em] tabular">
            {n(Math.abs(remaining))}
          </p>
          <p className="mt-2 text-lg">
            {over ? t.today.over : t.today.left}
          </p>

          <div
            role="progressbar"
            aria-label={t.today.progressLabel}
            aria-valuemin={0}
            aria-valuemax={store.goal}
            aria-valuenow={Math.min(totals.kcal, store.goal)}
            aria-valuetext={t.today.progressText(n(totals.kcal), n(store.goal))}
            className="mt-6 h-2 overflow-hidden rounded-full bg-sunk-2"
          >
            <div
              className="h-full rounded-full bg-ink transition-[width] duration-500 ease-ui"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-2 flex justify-between text-sm text-muted tabular">
            <span>{t.today.eaten(n(totals.kcal))}</span>
            <span>{t.today.goal(n(store.goal))}</span>
          </p>

          <dl className="mt-6 grid grid-cols-3 divide-x divide-line rounded-card bg-surface text-center">
            {(
              [
                [t.today.protein, totals.protein],
                [t.today.carbs, totals.carbs],
                [t.today.fat, totals.fat],
              ] as const
            ).map(([label, grams]) => (
              <div key={label} className="px-2 py-4">
                <dt className="text-[0.8125rem] font-medium text-muted">{label}</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular">{grams} g</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="meals-heading" className="mt-10">
          <h2 id="meals-heading" className="t-section">
            {t.today.meals}
          </h2>

          <div aria-live="polite" className="empty:hidden">
            {undo ? (
              <p className="mt-3 flex items-center justify-between gap-3 rounded-field bg-ink py-1 pr-2 pl-4 text-sm font-medium text-white">
                {t.today.removed}
                <button
                  type="button"
                  className="min-h-11 px-2 font-semibold underline underline-offset-4 focus-visible:outline-white"
                  onClick={() => {
                    addMeal(undo);
                    setUndo(null);
                  }}
                >
                  {t.today.undo}
                </button>
              </p>
            ) : null}
          </div>

          {meals.length === 0 ? (
            <div className="mt-4 rounded-card bg-surface px-5 py-8 text-center">
              <p className="font-semibold">{t.today.emptyTitle}</p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-muted">
                {t.today.emptyBody}
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {meals.map((meal) => (
                <MealCard
                  key={meal.id}
                  meal={meal}
                  onRemove={() => {
                    removeMeal(meal.id);
                    setUndo(meal);
                  }}
                />
              ))}
            </ul>
          )}
        </section>

        <GoalEditor key={store.goal} goal={store.goal} />

        <nav aria-labelledby="language-heading" className="mt-10">
          <h2 id="language-heading" className="t-section">
            {t.today.language}
          </h2>
          <ul className="mt-3 flex gap-2">
            {locales.map((l) => (
              <li key={l}>
                <Link
                  href={`/${l}`}
                  lang={l}
                  hrefLang={l}
                  aria-current={l === locale ? "true" : undefined}
                  onClick={() => {
                    document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
                  }}
                  className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-medium transition-colors duration-150 hover:bg-sunk aria-[current]:bg-ink aria-[current]:text-white"
                >
                  {localeNames[l]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 bg-gradient-to-t from-paper from-60% to-transparent pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="pointer-events-auto mx-auto w-full max-w-xl px-5 sm:px-6">
          <LinkButton href={path("/scan")} className="w-full">
            <CameraIcon />
            {t.today.scan}
          </LinkButton>
        </div>
      </div>
    </>
  );
}

function MealCard({ meal, onRemove }: { meal: Meal; onRemove: () => void }) {
  const { locale, t, n } = useI18n();
  const totals = sumItems(meal.items);
  const time = new Date(meal.loggedAt).toLocaleTimeString(locale, {
    hour: "numeric",
    minute: "2-digit",
  });
  const names = meal.items.map((i) => i.name).join(", ");
  return (
    <li className="flex items-center gap-4 rounded-card bg-surface p-4">
      {meal.thumbnail ? (
        // eslint-disable-next-line @next/next/no-img-element -- local data URL, nothing to optimise
        <img src={meal.thumbnail} alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
      ) : (
        <div aria-hidden className="grid size-16 shrink-0 place-items-center rounded-2xl bg-sunk text-faint">
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 3v8a2 2 0 004 0V3M9 11v10M17 3c-2 2-2.5 5-2.5 8H17v10" />
          </svg>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted">{time}</p>
        <p className="truncate font-semibold">{names}</p>
        <p className="text-sm text-muted tabular">{n(totals.kcal)} kcal</p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t.today.removeMeal(time, names)}
        className="grid size-11 shrink-0 place-items-center rounded-sq text-muted hover:bg-sunk hover:text-ink"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </li>
  );
}

function GoalEditor({ goal }: { goal: number }) {
  const { t, n } = useI18n();
  const [value, setValue] = useState(String(goal));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  return (
    <section aria-labelledby="goal-heading" className="mt-10">
      <h2 id="goal-heading" className="t-section">
        {t.today.goalHeading}
      </h2>
      <form
        noValidate
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          const goalValue = Number(value);
          if (!Number.isInteger(goalValue) || goalValue < GOAL_MIN || goalValue > GOAL_MAX) {
            setSaved(false);
            setError(t.today.goalError(n(GOAL_MIN), n(GOAL_MAX)));
            return;
          }
          setError(null);
          setSaved(setGoal(goalValue));
        }}
      >
        <label htmlFor="goal" className="text-sm font-medium">
          {t.today.goalLabel}
        </label>
        <div className="mt-1.5 flex gap-3">
          <input
            id="goal"
            inputMode="numeric"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setSaved(false);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby="goal-msg"
            className="field min-h-14 w-full min-w-0 rounded-field bg-surface px-4 text-lg tabular"
          />
          <Button type="submit" variant="secondary" disabled={value === String(goal)}>
            {t.today.save}
          </Button>
        </div>
        <p id="goal-msg" aria-live="polite" className={`mt-2 min-h-5 text-sm ${error ? "font-medium text-negative-ink" : "text-muted"}`}>
          {error ?? (saved ? t.today.goalSaved : "")}
        </p>
      </form>
    </section>
  );
}

function TodaySkeleton() {
  const { t } = useI18n();
  return (
    <main id="main" aria-busy="true" className="flex-1 pt-8">
      <p className="sr-only">{t.today.loading}</p>
      <div className="skeleton h-4 w-40" />
      <div className="skeleton mt-4 h-16 w-48" />
      <div className="skeleton mt-8 h-2 w-full" />
      <div className="skeleton mt-8 h-20 w-full" />
      <div className="skeleton mt-10 h-24 w-full" />
    </main>
  );
}

function CameraIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
