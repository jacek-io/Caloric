"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { say } from "@/lib/announce";
import { dayFromHash, dayKey, longDate, parseDay, recentMeals, slotAt, slotOf, stampFor } from "@/lib/days";
import { isSameLocalDay, sumItems, sumMeals } from "@/lib/nutrition";
import { forReview, getSession, resetScan, setSession, useSession } from "@/lib/session";
import { demoMeals } from "@/lib/demo";
import { addDemoMeals, addMeal, removeMeal, useStore } from "@/lib/store";
import { SLOTS, type Meal } from "@/lib/types";
import { CalorieRing, DayStrip, MacroCard, MealThumb, RecentList, WeekSection, mealNames } from "./figures";
import { useI18n } from "./i18n";
import { Icon } from "./icons";

const onHash = (listener: () => void) => {
  addEventListener("hashchange", listener);
  addEventListener("popstate", listener);
  return () => {
    removeEventListener("hashchange", listener);
    removeEventListener("popstate", listener);
  };
};
// Left open overnight, "today" must move on.
const onWake = (listener: () => void) => {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
};

/** Today, or a past day when the URL carries #day-YYYY-MM-DD. */
export function Today() {
  const router = useRouter();
  const { locale, t, n, path } = useI18n();
  const store = useStore();
  const session = useSession();
  const hash = useSyncExternalStore(onHash, () => location.hash, () => "");
  const todayKey = useSyncExternalStore(onWake, () => dayKey(new Date()), () => "");
  const day = dayFromHash(hash, todayKey);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mealsRef = useRef<HTMLHeadingElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const shownDay = useRef(day);

  // Opening another day swaps the screen's content: move focus to its heading and name the day in the tab.
  useEffect(() => {
    document.title = day ? `${longDate(parseDay(day), locale)} · Caloric` : "Caloric";
    if (shownDay.current === day) return;
    shownDay.current = day;
    scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [day, locale]);

  if (!store) return <TodaySkeleton />;

  const date = day ? parseDay(day) : new Date();
  const meals = store.meals.filter((m) => isSameLocalDay(m.loggedAt, date));
  const totals = sumMeals(meals);
  const { undo, phase, editing } = session;
  const firstRun = !day && store.meals.length === 0 && !undo;
  const recent = firstRun ? [] : recentMeals(store.meals, date);
  const pending = !editing && phase.name !== "capture" && !(phase.name === "review" && phase.source === "manual");

  const focusUndo = () => requestAnimationFrame(() => undoRef.current?.focus());

  function remove(meal: Meal) {
    removeMeal(meal.id);
    setSession({ undo: { type: "removed", meal } });
    say(t.today.removed);
    focusUndo();
  }
  function relog(source: Meal) {
    const meal: Meal = {
      id: crypto.randomUUID(),
      loggedAt: stampFor(day),
      thumbnail: source.thumbnail,
      slot: day ? slotOf(source) : slotAt(new Date()),
      items: source.items.map((i) => ({ ...i, id: crypto.randomUUID() })),
    };
    if (!addMeal(meal)) return;
    setSession({ undo: { type: "logged", id: meal.id } });
    say(t.today.logged);
    focusUndo();
  }
  function revert() {
    if (!undo) return;
    if (undo.type === "logged") removeMeal(undo.id);
    else addMeal(undo.meal);
    setSession({ undo: null });
    requestAnimationFrame(() => (mealsRef.current ?? headingRef.current)?.focus());
  }
  function edit(meal: Meal) {
    resetScan();
    setSession({
      undo: null,
      editing: meal.id,
      slot: slotOf(meal),
      scanDay: day,
      items: meal.items.map((i) => forReview(i, true)),
      phase: { name: "review", photo: null, source: "edit" },
    });
    router.push(path("/scan"));
  }
  // A fresh scan logs to the day it was started from; one already under way keeps its day.
  function startScan() {
    const current = getSession();
    if (current.editing) resetScan();
    if (getSession().phase.name === "capture") setSession({ scanDay: day });
  }

  const pendingCard = pending ? (
    <Link className={`card pending ${phase.name === "analysing" ? "is-running" : ""}`} href={path("/scan")}>
      <MealThumb src={"photo" in phase ? phase.photo?.thumbnail : null} />
      <strong>{phase.name === "analysing" ? t.today.pendingRunning : phase.name === "failed" ? t.today.pendingFailed : t.today.pendingReady}</strong>
      <span className="go">{t.today.pendingOpen}</span>
    </Link>
  ) : null;

  return (
    <>
      <header className="top">
        {day ? (
          <a className="back" href="#today"><Icon name="back" />{t.today.heading}</a>
        ) : (
          <p className="date">{longDate(date, locale)}</p>
        )}
        <Link className="icon-btn" href={path("/settings")} aria-label={t.today.settings} title={t.today.settings}>
          <Icon name="settings" />
        </Link>
      </header>
      {firstRun ? null : <DayStrip meals={store.meals} viewed={day ?? todayKey} />}

      <main id="main" className="today-main">
        <h1 ref={headingRef} tabIndex={-1} className={day ? "t-page" : "sr-only"} style={day ? { marginBottom: 16 } : undefined}>
          {day ? longDate(date, locale) : t.today.heading}
        </h1>

        {firstRun ? (
          <>
            <div className="hero" aria-hidden style={{ "--hero": "url(/welcome.jpg)" } as CSSProperties} />
            <section className="card welcome" aria-labelledby="welcome-h">
              <svg className="mark" viewBox="0 0 100 100" aria-hidden="true">
                <path d="M73.75 30.07A31 31 0 1 0 73.75 69.93" fill="none" stroke="currentColor" strokeWidth="20" />
                <circle cx="81" cy="50" r="9" fill="var(--energy)" />
              </svg>
              <p className="tagline">Caloric · {t.meta.tagline}</p>
              <h2 id="welcome-h" className="t-page">{t.today.welcomeTitle}</h2>
              <p>{t.today.welcomeBody}</p>
              <p className="small">
                {t.today.welcomeGoal(n(store.goal))} <Link href={path("/goal")}>{t.today.welcomeCalc}</Link>
              </p>
              <button
                type="button"
                className="text-link small"
                onClick={() => {
                  if (addDemoMeals(demoMeals(new Date(), locale, "/demo/"))) {
                    say(t.today.demoAdded);
                    headingRef.current?.focus();
                  }
                }}
              >
                {t.today.welcomeDemo}
              </button>
            </section>
            {pendingCard}
          </>
        ) : (
          <>
            <section aria-labelledby="budget-h">
              <h2 id="budget-h" className="sr-only">{t.today.budget}</h2>
              <CalorieRing eaten={totals.kcal} goal={store.goal} meals={meals} />
              <MacroCard totals={totals} goal={store.goal} />
            </section>
            {pendingCard}

            <section className="section" aria-labelledby="meals-h">
              <h2 id="meals-h" ref={mealsRef} tabIndex={-1} className="t-section">{t.today.meals}</h2>
              {undo ? (
                <p className="toast">
                  {undo.type === "logged" ? t.today.logged : t.today.removed}
                  <button type="button" ref={undoRef} onClick={revert}>{t.today.undo}</button>
                </p>
              ) : null}
              {meals.length ? (
                // Grouped by meal of the day, each with its own subtotal; empty slots are not shown.
                SLOTS.map((slot) => {
                  const inSlot = meals.filter((m) => slotOf(m) === slot);
                  if (!inSlot.length) return null;
                  return (
                    <div key={slot}>
                      <h3 className="slot-head">
                        <span><i className={`slot-dot slot-${slot}`} aria-hidden />{t.today.slots[slot]}</span>
                        <span className="small muted tabular">{n(sumMeals(inSlot).kcal)} kcal</span>
                      </h3>
                      <ul className="list">
                        {inSlot.map((meal) => {
                          const time = new Date(meal.loggedAt).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
                          const names = mealNames(meal);
                          return (
                            <li key={meal.id} className="card meal">
                              <button type="button" className="meal-open" onClick={() => edit(meal)} aria-label={t.today.editMeal(time, names)}>
                                <MealThumb src={meal.thumbnail} />
                                <span className="meal-body">
                                  <span className="meal-name">{names}</span>
                                  <span className="small muted tabular">{n(sumItems(meal.items).kcal)} kcal</span>
                                </span>
                              </button>
                              <button type="button" className="icon-btn" onClick={() => remove(meal)} aria-label={t.today.removeMeal(time, names)}>
                                <Icon name="close" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })
              ) : (
                <div className="card empty">
                  <p><strong>{day ? t.today.emptyDay : t.today.emptyTitle}</strong></p>
                  <p className="small muted">{day ? t.today.emptyDayBody : t.today.emptyBody}</p>
                </div>
              )}
            </section>

            {recent.length ? (
              <section className="section" aria-labelledby="again-h">
                <h2 id="again-h" className="t-section">{t.today.again}</h2>
                <p className="small muted" style={{ marginTop: 4 }}>{t.today.againHint}</p>
                <RecentList meals={recent} onLog={relog} />
              </section>
            ) : null}

            <WeekSection meals={store.meals} goal={store.goal} viewed={day ?? todayKey} />
          </>
        )}

        <div className="action-bar">
          <div>
            <Link className="btn btn-primary btn-block" href={path("/scan")} onClick={startScan}>
              <Icon name={day ? "plus" : "camera"} />
              {day ? t.today.addToDay : t.today.scan}
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}

function TodaySkeleton() {
  const { t } = useI18n();
  return (
    <main id="main" aria-busy="true" className="today-main" style={{ paddingTop: 64 }}>
      <p className="sr-only">{t.today.loading}</p>
      <div className="skeleton" style={{ height: 320, borderRadius: "var(--r-big)" }} />
      <div className="skeleton" style={{ marginTop: 12 }} />
      <div className="skeleton" style={{ marginTop: 40 }} />
    </main>
  );
}
