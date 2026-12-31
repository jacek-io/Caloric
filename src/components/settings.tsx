"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { say } from "@/lib/announce";
import { macroTargets } from "@/lib/days";
import { LOCALE_COOKIE, localeNames, locales } from "@/lib/i18n";
import { isDemoMeal } from "@/lib/demo";
import { resetScan } from "@/lib/session";
import { GOAL_MAX, GOAL_MIN, removeDemoMeals, resetAll, setGoal, useStore } from "@/lib/store";
import { setTheme, themes, useTheme } from "@/lib/theme";
import { useI18n } from "./i18n";
import { Icon } from "./icons";

export function Settings() {
  const { locale, t, path } = useI18n();
  const store = useStore();
  const theme = useTheme();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <>
      <header>
        <Link className="back" href={path("/")}><Icon name="back" />{t.today.heading}</Link>
      </header>
      <main id="main" className="settings-main">
        <h1 ref={headingRef} tabIndex={-1} className="t-page">{t.settings.title}</h1>

        {store ? <GoalEditor key={store.goal} goal={store.goal} /> : <div className="skeleton section" aria-hidden />}

        <nav className="section" aria-labelledby="lang-h">
          <h2 id="lang-h" className="t-section">{t.today.language}</h2>
          <div className="chips">
            {locales.map((l) => (
              <Link
                key={l}
                className="chip"
                href={`/${l}/settings`}
                lang={l}
                hrefLang={l}
                aria-current={l === locale ? "true" : undefined}
                onClick={() => {
                  document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
                }}
              >
                {localeNames[l]}
              </Link>
            ))}
          </div>
        </nav>

        <section className="section" aria-labelledby="theme-h">
          <h2 id="theme-h" className="t-section">{t.settings.appearance}</h2>
          <div className="chips wrap">
            {themes.map((choice) => (
              <button key={choice} type="button" className="chip" aria-pressed={choice === theme} onClick={() => setTheme(choice)}>
                {t.settings.themes[choice]}
              </button>
            ))}
          </div>
        </section>

        {store?.meals.some(isDemoMeal) ? (
          <section className="section" aria-labelledby="demo-h">
            <h2 id="demo-h" className="t-section">{t.settings.demoHeading}</h2>
            <p className="small muted">{t.settings.demoNote}</p>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: 12 }}
              onClick={() => {
                if (removeDemoMeals()) {
                  say(t.settings.demoRemoved);
                  headingRef.current?.focus();
                }
              }}
            >
              {t.settings.demoRemove}
            </button>
          </section>
        ) : null}

        <ResetSection />
      </main>
    </>
  );
}

/** Two steps, because it deletes everything: the first button only asks. */
function ResetSection() {
  const { t, path } = useI18n();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const askRef = useRef<HTMLParagraphElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) askRef.current?.focus();
  }, [asking]);

  return (
    <section className="section" aria-labelledby="reset-h">
      <h2 id="reset-h" className="t-section">{t.settings.resetHeading}</h2>
      <p className="small muted">{t.settings.resetNote}</p>
      {asking ? (
        <div className="reset-ask" role="group" aria-labelledby="reset-q">
          <p id="reset-q" ref={askRef} tabIndex={-1}>{t.settings.resetAsk}</p>
          <div className="reset-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (!resetAll()) return;
                resetScan();
                say(t.settings.resetDone);
                router.push(path("/"));
              }}
            >
              {t.settings.resetConfirm}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setAsking(false);
                setTimeout(() => buttonRef.current?.focus());
              }}
            >
              {t.settings.resetCancel}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" ref={buttonRef} className="btn btn-secondary" style={{ marginTop: 12 }} onClick={() => setAsking(true)}>
          {t.settings.resetButton}
        </button>
      )}
    </section>
  );
}

function GoalEditor({ goal }: { goal: number }) {
  const { t, n, path } = useI18n();
  const [value, setValue] = useState(String(goal));
  const [error, setError] = useState<string | null>(null);
  const targets = macroTargets(goal);

  return (
    <section className="section" aria-labelledby="goal-h">
      <h2 id="goal-h" className="t-section">{t.today.goalHeading}</h2>
      <form
        noValidate
        style={{ marginTop: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          const next = Number(value);
          if (!Number.isInteger(next) || next < GOAL_MIN || next > GOAL_MAX) {
            setError(t.today.goalError(n(GOAL_MIN), n(GOAL_MAX)));
            return;
          }
          setError(null);
          // Saving re-keys this editor with the new goal; the confirmation is spoken, and the disabled Save shows it took.
          if (setGoal(next)) say(t.today.goalSaved);
        }}
      >
        <label className="label" htmlFor="goal">{t.today.goalLabel}</label>
        <div className="goal-row">
          <input
            className="field tabular"
            id="goal"
            inputMode="numeric"
            autoComplete="off"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby="goal-msg goal-note"
          />
          <button type="submit" className="btn btn-secondary" disabled={value === String(goal)}>{t.today.save}</button>
        </div>
        <p id="goal-msg" className={`form-msg ${error ? "is-error" : ""}`}>{error ?? ""}</p>
        <p id="goal-note" className="small muted tabular">{t.settings.macroNote(targets.protein, targets.carbs, targets.fat)}</p>
      </form>
      <Link className="text-link" href={path("/goal")} style={{ marginTop: 8 }}>{t.settings.calcLink}</Link>
    </section>
  );
}
