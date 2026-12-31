"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { say } from "@/lib/announce";
import { ACTIVITY, AIM, CALC_RANGE, CALC_STEPS, SEX, calcResult, emptyAnswers, type CalcAnswers } from "@/lib/goal-calc";
import { setGoal } from "@/lib/store";
import { useI18n } from "./i18n";
import { Icon } from "./icons";

const OPTIONS = { sex: Object.keys(SEX), activity: Object.keys(ACTIVITY), aim: Object.keys(AIM) } as const;

/** One question per screen. */
export function GoalCalc() {
  const router = useRouter();
  const { t, n, path } = useI18n();
  const d = t.calc;
  const [answers, setAnswers] = useState<CalcAnswers>(emptyAnswers);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Each question swaps the screen: move focus to the heading.
  useEffect(() => headingRef.current?.focus(), [step]);

  const back = (
    <header>
      <Link className="back" href={path("/settings")}><Icon name="back" />{t.settings.title}</Link>
    </header>
  );
  const goBack = () => {
    setError(null);
    setStep((s) => Math.max(0, s - 1));
  };

  if (step >= CALC_STEPS.length) {
    const result = calcResult(answers);
    return (
      <>
        {back}
        <main id="main" className="settings-main">
          <h1 ref={headingRef} tabIndex={-1} className="t-page">{d.resultTitle}</h1>
          <div className="card result">
            <p className="hero-number tabular">{n(result.goal)}</p>
            <p className="hero-label">kcal</p>
          </div>
          <p className="intro">{d.resultWhy(n(result.maintain), answers.aim ?? "keep")}</p>
          <p className="intro small">{d.resultNote}</p>
          <div className="stack" style={{ marginTop: 24 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (setGoal(result.goal)) say(t.today.goalSaved);
                // The answers are not kept: this screen stays mounted while hidden, so clear it.
                setAnswers(emptyAnswers);
                setStep(0);
                router.push(path("/"));
              }}
            >
              {d.use}
            </button>
            <button type="button" className="btn btn-secondary" onClick={goBack}>{d.back}</button>
          </div>
        </main>
      </>
    );
  }

  const key = CALC_STEPS[step];
  const question = d[`${key}Q`];
  const last = step === CALC_STEPS.length - 1;
  const message = error ? <p className="error-text" id="calc-err" role="alert">{error}</p> : null;

  function next(e: React.FormEvent) {
    e.preventDefault();
    let problem: string | null = null;
    if (key === "age" || key === "height" || key === "weight") {
      const [min, max] = CALC_RANGE[key];
      const value = Number(answers[key]);
      problem =
        answers[key] === "" || !Number.isInteger(value) ? d.errRange(min, max)
        : key === "age" && value < 18 ? d.adult
        : value < min || value > max ? d.errRange(min, max)
        : null;
    } else if (!answers[key]) problem = d.choose;
    setError(problem);
    if (problem) {
      inputRef.current?.focus();
      return;
    }
    setStep(step + 1);
  }

  return (
    <>
      {back}
      <main id="main" className="settings-main">
        <p className="small muted tabular">{d.step(step + 1, CALC_STEPS.length)}</p>
        <h1 ref={headingRef} tabIndex={-1} className="t-page" style={{ marginTop: 4 }}>{d.title}</h1>
        {step === 0 ? <p className="intro">{d.intro}</p> : null}
        <form id="calc-form" noValidate style={{ marginTop: 24 }} onSubmit={next}>
          {key === "age" || key === "height" || key === "weight" ? (
            <>
              <label className="label" htmlFor="calc-input">{question}</label>
              <div className="unit-field">
                <input
                  ref={inputRef}
                  className="field tabular"
                  id="calc-input"
                  inputMode="numeric"
                  autoComplete="off"
                  value={answers[key]}
                  onChange={(e) => {
                    setError(null);
                    setAnswers({ ...answers, [key]: e.target.value.replace(/[^\d]/g, "").slice(0, 3) });
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "calc-err" : undefined}
                />
                <span aria-hidden>{d[`${key}Unit`]}</span>
              </div>
            </>
          ) : (
            <>
              <fieldset className="options">
                <legend className="label">{question}</legend>
                {OPTIONS[key].map((option) => (
                  <button
                    key={option}
                    type="button"
                    className="option"
                    aria-pressed={answers[key] === option}
                    onClick={() => {
                      setError(null);
                      setAnswers({ ...answers, [key]: option });
                    }}
                  >
                    {(d[key] as Record<string, string>)[option]}
                  </button>
                ))}
              </fieldset>
              {key === "sex" ? <p className="small muted" style={{ marginTop: 12 }}>{d.sexHint}</p> : null}
            </>
          )}
          {message}
          <div className="stack" style={{ marginTop: 24 }}>
            <button type="submit" className="btn btn-primary">{last ? d.see : d.next}</button>
            {step ? <button type="button" className="btn btn-secondary" onClick={goBack}>{d.back}</button> : null}
          </div>
        </form>
      </main>
    </>
  );
}
