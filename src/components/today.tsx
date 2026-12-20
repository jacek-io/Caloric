"use client";

import { useState } from "react";
import { fmt, isSameLocalDay, sumItems, sumMeals } from "@/lib/nutrition";
import { addMeal, removeMeal, setGoal, useStore } from "@/lib/store";
import type { Meal } from "@/lib/types";
import { Button, LinkButton } from "./ui";

const GOAL_MIN = 800;
const GOAL_MAX = 6000;

export function Today() {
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
          {now.toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" })}
        </p>
        <h1 className="sr-only">Today</h1>
      </header>

      <main id="main" className="flex-1 pb-32">
        <section aria-labelledby="budget-heading" className="pt-3">
          <h2 id="budget-heading" className="sr-only">
            Calorie budget
          </h2>
          <p className="font-display text-7xl leading-none font-semibold tracking-tight tabular">
            {fmt.format(Math.abs(remaining))}
          </p>
          <p className="mt-2 text-lg">
            {over ? "kcal over your goal" : "kcal left today"}
          </p>

          <div
            role="progressbar"
            aria-label="Calories eaten against daily goal"
            aria-valuemin={0}
            aria-valuemax={store.goal}
            aria-valuenow={Math.min(totals.kcal, store.goal)}
            aria-valuetext={`${fmt.format(totals.kcal)} of ${fmt.format(store.goal)} kcal eaten`}
            className="mt-6 h-3 overflow-hidden rounded-full border border-line-strong bg-sunken"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-500 ${over ? "bg-ink" : "bg-positive"}`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-2 flex justify-between text-sm text-muted tabular">
            <span>{fmt.format(totals.kcal)} eaten</span>
            <span>Goal {fmt.format(store.goal)}</span>
          </p>

          <dl className="mt-6 grid grid-cols-3 divide-x divide-line rounded-(--radius-card) border border-line bg-surface text-center">
            {(
              [
                ["Protein", totals.protein],
                ["Carbs", totals.carbs],
                ["Fat", totals.fat],
              ] as const
            ).map(([label, grams]) => (
              <div key={label} className="px-2 py-3">
                <dt className="text-xs font-medium tracking-wide text-muted uppercase">{label}</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular">{grams} g</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="meals-heading" className="mt-10">
          <h2 id="meals-heading" className="font-display text-2xl font-semibold">
            Meals
          </h2>

          <div aria-live="polite" className="empty:hidden">
            {undo ? (
              <p className="mt-3 flex items-center justify-between gap-3 rounded-(--radius-control) bg-ink px-4 py-2 text-sm text-paper">
                Meal removed.
                <button
                  type="button"
                  className="min-h-11 px-2 font-semibold underline underline-offset-4 focus-visible:outline-paper"
                  onClick={() => {
                    addMeal(undo);
                    setUndo(null);
                  }}
                >
                  Undo
                </button>
              </p>
            ) : null}
          </div>

          {meals.length === 0 ? (
            <div className="mt-4 rounded-(--radius-card) border border-dashed border-line-strong px-5 py-8 text-center">
              <p className="font-semibold">Nothing logged yet today</p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-muted">
                Photograph your plate before you eat. You check the portions, then it counts
                toward today.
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
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 bg-gradient-to-t from-paper from-60% to-transparent pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="pointer-events-auto mx-auto w-full max-w-xl px-5 sm:px-6">
          <LinkButton href="/scan" className="w-full text-lg">
            <CameraIcon />
            Scan a meal
          </LinkButton>
        </div>
      </div>
    </>
  );
}

function MealCard({ meal, onRemove }: { meal: Meal; onRemove: () => void }) {
  const totals = sumItems(meal.items);
  const time = new Date(meal.loggedAt).toLocaleTimeString("en", {
    hour: "numeric",
    minute: "2-digit",
  });
  const names = meal.items.map((i) => i.name).join(", ");
  return (
    <li className="flex items-center gap-4 rounded-(--radius-card) border border-line bg-surface p-3 shadow-(--shadow-card)">
      {meal.thumbnail ? (
        // eslint-disable-next-line @next/next/no-img-element -- local data URL, nothing to optimise
        <img src={meal.thumbnail} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
      ) : (
        <div aria-hidden className="size-16 shrink-0 rounded-xl bg-sunken" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted">{time}</p>
        <p className="truncate font-medium">{names}</p>
        <p className="font-semibold tabular">{fmt.format(totals.kcal)} kcal</p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove meal logged at ${time}: ${names}`}
        className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-sunken hover:text-ink"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </li>
  );
}

function GoalEditor({ goal }: { goal: number }) {
  const [value, setValue] = useState(String(goal));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  return (
    <section aria-labelledby="goal-heading" className="mt-10 border-t border-line pt-6">
      <h2 id="goal-heading" className="font-display text-2xl font-semibold">
        Daily goal
      </h2>
      <form
        noValidate
        className="mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number(value);
          if (!Number.isInteger(n) || n < GOAL_MIN || n > GOAL_MAX) {
            setSaved(false);
            setError(`Enter a whole number between ${fmt.format(GOAL_MIN)} and ${fmt.format(GOAL_MAX)}.`);
            return;
          }
          setError(null);
          setSaved(setGoal(n));
        }}
      >
        <label htmlFor="goal" className="text-sm font-medium">
          Calories per day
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
            className="min-h-12 w-full min-w-0 rounded-(--radius-control) border border-line-strong bg-surface px-4 text-lg tabular aria-invalid:border-danger aria-invalid:border-2"
          />
          <Button type="submit" variant="secondary" disabled={value === String(goal)}>
            Save
          </Button>
        </div>
        <p id="goal-msg" aria-live="polite" className={`mt-2 min-h-5 text-sm ${error ? "font-medium text-danger" : "text-muted"}`}>
          {error ?? (saved ? "Goal saved." : "")}
        </p>
      </form>
    </section>
  );
}

function TodaySkeleton() {
  return (
    <main id="main" aria-busy="true" className="flex-1 pt-8">
      <p className="sr-only">Loading today’s log</p>
      <div className="skeleton h-4 w-40" />
      <div className="skeleton mt-4 h-16 w-48" />
      <div className="skeleton mt-8 h-3 w-full" />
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
