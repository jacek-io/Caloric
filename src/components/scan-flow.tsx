"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { say } from "@/lib/announce";
import { longDate, parseDay, recentMeals, slotAt, slotOf, stampFor } from "@/lib/days";
import { preparePhoto } from "@/lib/image";
import { GRAMS_MAX, GRAMS_MIN, clampGrams, itemKcal, sumItems } from "@/lib/nutrition";
import {
  analyse,
  forReview,
  getSession,
  isUnsure,
  patchItem,
  resetScan,
  setSession,
  useSession,
  type Photo,
  type ReviewItem,
} from "@/lib/session";
import { addMeal, updateMeal, useStore } from "@/lib/store";
import { SLOTS, type FoodItem, type Meal } from "@/lib/types";
import { MacroLine, RecentList } from "./figures";
import { useI18n } from "./i18n";
import { Icon, Notice } from "./icons";

const FACTORS = [0.5, 1, 1.5, 2]; // portion chips, relative to the estimate
const FACTOR_LABELS = ["½×", "1×", "1½×", "2×"];
const SPREAD = 0.3; // how far a flagged, unchecked food may be off; shown as a range, not a point

const focusLater = (selector: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());

export function ScanFlow() {
  const router = useRouter();
  const { locale, t, path } = useI18n();
  const store = useStore();
  const { phase, items, editing, scanDay, slot, saveError } = useSession();
  // The slot the meal is saved under: the person's choice, else the clock (lunch for a day filled in later).
  // Read the clock only when asked: the capture screen is prerendered and must not depend on the time.
  const currentSlot = () => slot ?? (scanDay ? "lunch" : slotAt(new Date()));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const back = path("/") + (scanDay ? `#day-${scanDay}` : "");

  // Each phase swaps the whole screen, so move focus to its heading for keyboard and screen reader users.
  useEffect(() => {
    scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [phase.name]);

  function start(photo: Photo) {
    // The estimate may land while the person is on another screen: tell them there.
    void analyse(photo, locale, (outcome) => {
      if (!location.pathname.endsWith("/scan")) say(outcome === "ready" ? t.today.pendingReady : t.today.pendingFailed);
    });
  }
  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      start(await preparePhoto(file));
    } catch {
      setSession({ phase: { name: "capture", error: t.scan.photoError } });
    }
  }
  function leave(to: string) {
    resetScan();
    router.push(to);
  }
  function relog(source: Meal) {
    const meal: Meal = {
      id: crypto.randomUUID(),
      loggedAt: stampFor(scanDay),
      thumbnail: source.thumbnail,
      slot: scanDay ? slotOf(source) : slotAt(new Date()),
      items: source.items.map((i) => ({ ...i, id: crypto.randomUUID() })),
    };
    if (!addMeal(meal)) return;
    setSession({ undo: { type: "logged", id: meal.id } });
    say(t.today.logged);
    leave(back);
  }
  function save() {
    // Only the food itself is stored; review-only fields (estimate, confidence, checked) stay behind.
    const clean: FoodItem[] = items.map(({ id, name, grams, kcalPer100g, proteinPer100g, carbsPer100g, fatPer100g }) => ({
      id, name, grams, kcalPer100g, proteinPer100g, carbsPer100g, fatPer100g,
    }));
    const ok = editing
      ? updateMeal(editing, clean, currentSlot())
      : addMeal({
          id: crypto.randomUUID(),
          loggedAt: stampFor(scanDay),
          thumbnail: phase.name === "review" ? (phase.photo?.thumbnail ?? null) : null,
          slot: currentSlot(),
          items: clean,
        });
    if (!ok) {
      setSession({ saveError: true });
      return;
    }
    setSession({ undo: null });
    leave(back);
  }

  const title = editing
    ? t.scan.titleEdit
    : { capture: t.scan.titleCapture, analysing: t.scan.titleAnalysing, failed: t.scan.titleFailed, review: t.scan.titleReview }[phase.name];
  const dayNote =
    scanDay && !editing ? (
      <p className="intro" style={{ fontWeight: 500, color: "var(--ink)" }}>{t.scan.loggingFor(longDate(parseDay(scanDay), locale))}</p>
    ) : null;
  const recent = phase.name === "capture" && store ? recentMeals(store.meals, scanDay ? parseDay(scanDay) : new Date()) : [];

  return (
    <>
      <header>
        {/* Leaving an edit drops it; a photo estimate is kept and waits on Today. */}
        <Link className="back" href={back} onClick={() => editing && resetScan()}>
          <Icon name="back" />
          {t.scan.back}
        </Link>
      </header>

      <main id="main" className="scan-main">
        <h1 ref={headingRef} tabIndex={-1} className="t-page">{title}</h1>

        {phase.name === "capture" && (
          <>
            {dayNote}
            <p className="intro">{t.scan.hint}</p>
            <div className="placeholder" aria-hidden><Icon name="camera" /></div>
            {phase.error ? <div role="alert"><Notice tone="error" title={phase.error} /></div> : null}
            <Capture onFile={onFile} />
            {recent.length ? (
              <section className="section" aria-labelledby="again-h">
                <h2 id="again-h" className="t-section">{t.scan.recent}</h2>
                <RecentList meals={recent} onLog={relog} />
              </section>
            ) : null}
          </>
        )}

        {phase.name === "analysing" && (
          <>
            <PhotoFrame src={phase.photo.preview} />
            <div role="status" style={{ marginTop: 24 }}>
              <p style={{ fontWeight: 500 }}>{t.scan.analysing}</p>
              <p className="small muted">{t.scan.analysingHint} {t.scan.analysingLeave}</p>
            </div>
            <div className="list" aria-hidden style={{ marginTop: 20 }}>
              <div className="skeleton" /><div className="skeleton" /><div className="skeleton" />
            </div>
            <button type="button" className="btn btn-secondary btn-block" style={{ marginTop: 24 }} onClick={resetScan}>{t.scan.cancel}</button>
          </>
        )}

        {phase.name === "failed" && (
          <>
            <PhotoFrame src={phase.photo.preview} />
            <div role="alert"><Notice tone="error" title={phase.offline ? t.scan.failedOffline : t.scan.failedOnline} /></div>
            <div className="stack" style={{ marginTop: 24 }}>
              <button type="button" className="btn btn-primary" onClick={() => start(phase.photo)}>{t.scan.retry}</button>
              <button type="button" className="btn btn-secondary" onClick={() => setSession({ items: [], phase: { name: "review", photo: phase.photo, source: "manual" } })}>
                {t.scan.enterMyself}
              </button>
            </div>
          </>
        )}

        {phase.name === "review" && (
          <>
            {dayNote}
            <p className="intro">{editing ? t.scan.introEdit : phase.source === "manual" ? t.scan.introManual : t.scan.introEstimate}</p>
            {phase.photo ? (
              <>
                <PhotoFrame src={phase.photo.preview} />
                <button type="button" className="text-link small" style={{ marginTop: 4 }} onClick={resetScan}>{t.scan.retake}</button>
              </>
            ) : null}
            {phase.source === "stub" ? <Notice tone="caution" title={t.scan.stubTitle}>{t.scan.stubBody}</Notice> : null}
            <div className="slot-pick" role="group" aria-labelledby="slot-h">
              <p className="label" id="slot-h">{t.scan.slotHeading}</p>
              <div className="chips wrap">
                {SLOTS.map((option) => (
                  <button key={option} type="button" className="chip" aria-pressed={option === currentSlot()} onClick={() => setSession({ slot: option })}>
                    {t.today.slots[option]}
                  </button>
                ))}
              </div>
            </div>
            <h2 className="t-section" style={{ marginTop: 32 }}>{t.scan.count(items.length)}</h2>
            {items.length ? (
              <ul className="list">{items.map((item) => <ItemRow key={item.id} item={item} />)}</ul>
            ) : (
              <p className="muted" style={{ marginTop: 8 }}>{phase.source === "manual" ? t.scan.emptyManual : t.scan.emptyEstimate}</p>
            )}
            <AddFood />

            <div className="action-bar">
              <div>
                {saveError ? <p role="alert" className="error-text" style={{ margin: "0 0 8px" }}>{t.scan.saveError}</p> : null}
                <div className="totals-row">
                  <Totals items={items} />
                  <button type="button" className="btn btn-primary" disabled={!items.length} onClick={save}>
                    {editing ? t.scan.saveChanges : t.scan.log}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </>
  );
}

function Capture({ onFile }: { onFile: (file: File | undefined) => void }) {
  const { t } = useI18n();
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    onFile(e.target.files?.[0]);
    e.target.value = ""; // choosing the same photo again must fire again
  };
  return (
    <>
      {/* The native file input is the camera entry point: it needs no permission prompt and falls back to a file picker. */}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} data-testid="file-camera" />
      <input ref={library} type="file" accept="image/*" hidden onChange={pick} />
      <div className="stack" style={{ marginTop: 24 }}>
        <button type="button" className="btn btn-primary" onClick={() => camera.current?.click()}>{t.scan.take}</button>
        <button type="button" className="btn btn-secondary" onClick={() => library.current?.click()}>{t.scan.library}</button>
        <button type="button" className="text-link" onClick={() => setSession({ items: [], phase: { name: "review", photo: null, source: "manual" } })}>
          {t.scan.manual}
        </button>
      </div>
    </>
  );
}

function PhotoFrame({ src }: { src: string }) {
  const { t } = useI18n();
  // eslint-disable-next-line @next/next/no-img-element -- local data URL, nothing to optimise
  return <img className="photo" src={src} alt={t.scan.photoAlt} />;
}

function ItemRow({ item }: { item: ReviewItem }) {
  const { t, n } = useI18n();
  const d = t.scan;
  const [draft, setDraft] = useState<string | null>(null); // grams while typing; may be empty
  const unsure = isUnsure(item);
  const setGrams = (grams: number) => patchItem(item.id, { grams: clampGrams(grams), confirmed: true });

  return (
    <li className="card">
      <div className="item-head">
        <div>
          <label className="sr-only" htmlFor={`name-${item.id}`}>{d.foodName}</label>
          <input className="name-input" id={`name-${item.id}`} autoComplete="off" value={item.name} onChange={(e) => patchItem(item.id, { name: e.target.value })} />
          {unsure ? (
            <p className="unsure-row">
              <span className="pill" id={`unsure-${item.id}`}><Icon name="caution" />{d.unsure}</span>
              <button
                type="button"
                className="text-link small"
                onClick={() => {
                  patchItem(item.id, { confirmed: true });
                  focusLater(`#por-1-${CSS.escape(item.id)}`);
                }}
              >
                {d.looksRight}
              </button>
            </p>
          ) : null}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={d.remove(item.name)}
          onClick={() => {
            setSession({ items: getSession().items.filter((i) => i.id !== item.id) });
            say(d.announceRemoved(item.name));
            focusLater("#add-open, #add-name");
          }}
        >
          <Icon name="close" />
        </button>
      </div>

      <div className="portion-chips" role="group" aria-label={d.portionSize(item.name)}>
        {FACTORS.map((factor, i) => (
          <button
            key={factor}
            type="button"
            className="chip"
            id={`por-${i}-${item.id}`}
            aria-pressed={item.grams === clampGrams(item.baseGrams * factor)}
            aria-label={d.portionNames[i]}
            onClick={() => setGrams(item.baseGrams * factor)}
          >
            {FACTOR_LABELS[i]}
          </button>
        ))}
      </div>

      <div className="item-row">
        <div className="stepper" role="group" aria-label={d.portion(item.name)}>
          <button type="button" aria-label={d.less(item.name)} disabled={item.grams <= GRAMS_MIN} onClick={() => setGrams(item.grams - 10)}>
            <Icon name="minus" width={2.5} />
          </button>
          <label className="sr-only" htmlFor={`grams-${item.id}`}>{d.grams(item.name)}</label>
          <input
            className="grams-input tabular"
            id={`grams-${item.id}`}
            inputMode="numeric"
            autoComplete="off"
            aria-describedby={unsure ? `unsure-${item.id}` : undefined}
            value={draft ?? String(item.grams)}
            onChange={(e) => {
              const digits = e.target.value.replace(/[^\d]/g, "").slice(0, 4);
              setDraft(digits);
              if (digits) setGrams(Number(digits));
            }}
            // Leaving the field shows the value actually used (it may have been empty or out of range).
            onBlur={() => setDraft(null)}
          />
          <span className="unit" aria-hidden>g</span>
          <button type="button" aria-label={d.more(item.name)} disabled={item.grams >= GRAMS_MAX} onClick={() => { setDraft(null); setGrams(item.grams + 10); }}>
            <Icon name="plus" width={2.5} />
          </button>
        </div>
        <p className="item-kcal"><strong className="tabular">{n(itemKcal(item))}</strong> <span className="small muted">kcal</span></p>
      </div>
    </li>
  );
}

function Totals({ items }: { items: ReviewItem[] }) {
  const { t, n } = useI18n();
  const totals = sumItems(items);
  const flagged = items.filter(isUnsure);
  if (flagged.length) {
    // A point value would claim more than a photo can know: show a range until the flagged foods are checked.
    const doubt = flagged.reduce((a, item) => a + itemKcal(item), 0) * SPREAD;
    const lo = n(Math.max(0, Math.round((totals.kcal - doubt) / 10) * 10));
    const hi = n(Math.round((totals.kcal + doubt) / 10) * 10);
    return (
      <div id="totals">
        <p className="total-kcal is-range tabular">
          <span className="sr-only">{t.scan.rangeLabel(lo, hi)}</span>
          <span aria-hidden>{lo}–{hi} <span>kcal</span></span>
        </p>
        <p className="range-hint">{t.scan.rangeHint(flagged.length)}</p>
      </div>
    );
  }
  return (
    <div id="totals">
      <p className="total-kcal tabular">{n(totals.kcal)} <span>kcal</span></p>
      <MacroLine totals={totals} />
    </div>
  );
}

type AddErrors = { name?: string; grams?: string; kcal?: string };

function AddFood() {
  const { t, n } = useI18n();
  const d = t.scan;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ name: "", grams: "100", kcal: "" });
  const [errors, setErrors] = useState<AddErrors>({});

  if (!open)
    return (
      <button type="button" id="add-open" className="btn btn-secondary btn-block" style={{ marginTop: 16 }} onClick={() => { setOpen(true); focusLater("#add-name"); }}>
        {d.addFood}
      </button>
    );

  const close = () => {
    setOpen(false);
    setErrors({});
    focusLater("#add-open");
  };
  const field = (key: keyof AddErrors) => ({
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [key]: e.target.value }),
    "aria-invalid": errors[key] ? (true as const) : undefined,
    "aria-describedby": errors[key] ? `add-${key}-err` : undefined,
  });
  const message = (key: keyof AddErrors) => (errors[key] ? <p className="error-text" id={`add-${key}-err`}>{errors[key]}</p> : null);

  return (
    <form
      className="card"
      noValidate
      style={{ marginTop: 16 }}
      onSubmit={(e) => {
        e.preventDefault();
        const name = draft.name.trim();
        const grams = Number(draft.grams);
        const kcal = Number(draft.kcal.replace(",", ".")); // Polish keyboards type a decimal comma
        const next: AddErrors = {};
        if (!name) next.name = d.errName;
        if (draft.grams.trim() === "" || !Number.isFinite(grams) || grams < GRAMS_MIN || grams > GRAMS_MAX) next.grams = d.errGrams(n(GRAMS_MIN), n(GRAMS_MAX));
        if (draft.kcal.trim() === "" || !Number.isFinite(kcal) || kcal < 0 || kcal > 900) next.kcal = d.errKcal;
        setErrors(next);
        const firstInvalid = (["name", "grams", "kcal"] as const).find((key) => next[key]);
        if (firstInvalid) {
          focusLater(`#add-${firstInvalid}`);
          return;
        }
        const item = forReview({ id: crypto.randomUUID(), name, grams: clampGrams(grams), kcalPer100g: kcal, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 0 }, true);
        setSession({ items: [...getSession().items, item] });
        say(d.announceAdded(name, itemKcal(item)));
        setDraft({ name: "", grams: "100", kcal: "" });
        close();
      }}
    >
      <h3 style={{ fontSize: "1.125rem", fontWeight: 600, letterSpacing: "-0.01em" }}>{d.addFood}</h3>
      <div style={{ marginTop: 12 }}>
        <label className="label" htmlFor="add-name">{d.name}</label>
        <input className="field on-surface" id="add-name" autoComplete="off" {...field("name")} />
        {message("name")}
      </div>
      <div className="add-grid">
        <div>
          <label className="label" htmlFor="add-grams">{d.weight}</label>
          <input className="field on-surface tabular" id="add-grams" inputMode="numeric" autoComplete="off" {...field("grams")} />
        </div>
        <div>
          <label className="label" htmlFor="add-kcal">{d.kcalPer100}</label>
          <input className="field on-surface tabular" id="add-kcal" inputMode="decimal" autoComplete="off" {...field("kcal")} />
        </div>
      </div>
      {message("grams")}
      {message("kcal")}
      <div className="add-actions">
        <button type="submit" className="btn btn-primary">{d.add}</button>
        <button type="button" className="btn btn-sunk" onClick={close}>{d.cancel}</button>
      </div>
    </form>
  );
}
