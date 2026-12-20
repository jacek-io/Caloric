"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { preparePhoto } from "@/lib/image";
import {
  GRAMS_MAX,
  GRAMS_MIN,
  LOW_CONFIDENCE,
  clampGrams,
  fmt,
  itemKcal,
  sumItems,
} from "@/lib/nutrition";
import { addMeal } from "@/lib/store";
import type { AnalyzeResponse, FoodItem } from "@/lib/types";
import { Button, Notice } from "./ui";

type Photo = { upload: Blob; preview: string; thumbnail: string };

type Phase =
  | { name: "capture"; error?: string }
  | { name: "analysing"; photo: Photo }
  | { name: "failed"; photo: Photo; message: string }
  | { name: "review"; photo: Photo | null; source: AnalyzeResponse["source"] | "manual" };

export function ScanFlow() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ name: "capture" });
  const [items, setItems] = useState<FoodItem[]>([]);
  const [saveError, setSaveError] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);

  // Each phase swaps the whole screen, so move focus to its heading for keyboard and screen reader users.
  useEffect(() => {
    headingRef.current?.focus();
  }, [phase.name]);

  useEffect(() => () => request.current?.abort(), []);

  async function analyse(photo: Photo) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPhase({ name: "analysing", photo });
    try {
      const body = new FormData();
      body.append("image", photo.upload, "meal.jpg");
      const res = await fetch("/api/analyze", { method: "POST", body, signal: controller.signal });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as AnalyzeResponse;
      setItems(data.items.map((i) => ({ ...i, id: crypto.randomUUID() })));
      setPhase({ name: "review", photo, source: data.source });
    } catch {
      if (controller.signal.aborted) return;
      setPhase({
        name: "failed",
        photo,
        message: navigator.onLine
          ? "The estimate didn’t come back. Your photo is still here."
          : "You’re offline. Your photo is still here.",
      });
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      await analyse(await preparePhoto(file));
    } catch {
      setPhase({
        name: "capture",
        error: "That photo couldn’t be opened. Try a JPEG or PNG, or take a new one.",
      });
    }
  }

  function save() {
    const photo = phase.name === "review" ? phase.photo : null;
    const ok = addMeal({
      id: crypto.randomUUID(),
      loggedAt: new Date().toISOString(),
      thumbnail: photo?.thumbnail ?? null,
      items,
    });
    if (!ok) {
      setSaveError(true);
      return;
    }
    // The router keeps this screen mounted while hidden, so clear it for the next scan.
    setItems([]);
    setSaveError(false);
    setPhase({ name: "capture" });
    router.push("/");
  }

  const title =
    phase.name === "capture"
      ? "Scan a meal"
      : phase.name === "analysing"
        ? "Estimating…"
        : phase.name === "failed"
          ? "Couldn’t estimate"
          : "Check the estimate";

  return (
    <>
      <header className="flex items-center justify-between pt-6">
        <Link
          href="/"
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 font-medium hover:bg-sunken"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Today
        </Link>
      </header>

      <main id="main" className="flex flex-1 flex-col pt-4 pb-40">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-4xl font-semibold tracking-tight focus-visible:outline-none"
        >
          {title}
        </h1>

        {phase.name === "capture" && (
          <Capture
            error={phase.error}
            onFile={onFile}
            onManual={() => {
              setItems([]);
              setPhase({ name: "review", photo: null, source: "manual" });
            }}
          />
        )}

        {phase.name === "analysing" && (
          <div className="mt-6">
            <PhotoFrame src={phase.photo.preview} />
            <div role="status" className="mt-6">
              <p className="font-medium">Looking for foods and portion sizes</p>
              <p className="text-sm text-muted">Usually a couple of seconds.</p>
            </div>
            <div aria-hidden className="mt-5 space-y-3">
              <div className="skeleton h-20" />
              <div className="skeleton h-20" />
              <div className="skeleton h-20" />
            </div>
            <Button
              variant="secondary"
              className="mt-6 w-full"
              onClick={() => {
                request.current?.abort();
                setPhase({ name: "capture" });
              }}
            >
              Cancel
            </Button>
          </div>
        )}

        {phase.name === "failed" && (
          <div className="mt-6">
            <PhotoFrame src={phase.photo.preview} />
            <div role="alert" className="mt-6">
              <Notice tone="error" title={phase.message} />
            </div>
            <div className="mt-6 grid gap-3">
              <Button onClick={() => analyse(phase.photo)}>Try again</Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setItems([]);
                  setPhase({ name: "review", photo: phase.photo, source: "manual" });
                }}
              >
                Enter foods myself
              </Button>
            </div>
          </div>
        )}

        {phase.name === "review" && (
          <Review
            photo={phase.photo}
            source={phase.source}
            items={items}
            setItems={setItems}
            saveError={saveError}
            onSave={save}
            onRetake={() => setPhase({ name: "capture" })}
          />
        )}
      </main>
    </>
  );
}

function Capture({
  error,
  onFile,
  onManual,
}: {
  error?: string;
  onFile: (file: File | undefined) => void;
  onManual: () => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-3 flex flex-1 flex-col">
      <p className="max-w-sm text-muted">
        Shoot from above with the whole plate in frame. Something of known size next to it, like a
        fork, helps with portions.
      </p>

      <div aria-hidden className="relative mt-6 grid aspect-[16/9] place-items-center rounded-(--radius-card) bg-ink text-paper">
        <span className="absolute inset-5 rounded-xl border-2 border-dashed border-paper/40" />
        <span className="size-24 rounded-full border-4 border-paper/70" />
      </div>

      {error ? (
        <div role="alert" className="mt-4">
          <Notice tone="error" title={error} />
        </div>
      ) : null}

      {/* The native file input is the most reliable camera entry point on mobile browsers:
          no permission prompt to design around, and it falls back to a file picker on desktop. */}
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={library}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <div className="mt-6 grid gap-3">
        <Button className="text-lg" onClick={() => camera.current?.click()}>
          Take a photo
        </Button>
        <Button variant="secondary" onClick={() => library.current?.click()}>
          Choose from library
        </Button>
        <Button variant="quiet" onClick={onManual}>
          Log without a photo
        </Button>
      </div>
    </div>
  );
}

function PhotoFrame({ src }: { src: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- local data URL, nothing to optimise
    <img
      src={src}
      alt="The meal photo you took"
      className="aspect-[4/3] w-full rounded-(--radius-card) bg-sunken object-cover"
    />
  );
}

function Review({
  photo,
  source,
  items,
  setItems,
  saveError,
  onSave,
  onRetake,
}: {
  photo: Photo | null;
  source: AnalyzeResponse["source"] | "manual";
  items: FoodItem[];
  setItems: React.Dispatch<React.SetStateAction<FoodItem[]>>;
  saveError: boolean;
  onSave: () => void;
  onRetake: () => void;
}) {
  const totals = sumItems(items);
  const [announce, setAnnounce] = useState("");
  const update = (id: string, patch: Partial<FoodItem>) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  return (
    <div className="mt-3">
      <p className="max-w-sm text-muted">
        {source === "manual"
          ? "Add what you ate. Weights are for the food as served."
          : "Portions are the least reliable part. Adjust anything that looks off before you log it."}
      </p>

      {photo ? (
        <div className="mt-5">
          <PhotoFrame src={photo.preview} />
          <button
            type="button"
            onClick={onRetake}
            className="mt-1 min-h-11 text-sm font-semibold underline decoration-line-strong underline-offset-4 hover:decoration-ink"
          >
            Retake photo
          </button>
        </div>
      ) : null}

      {source === "stub" ? (
        <div className="mt-4">
          <Notice tone="caution" title="Sample data, not your photo">
            Food recognition isn’t connected yet, so these items are a fixed example. Edit them to
            match your plate.
          </Notice>
        </div>
      ) : null}

      <h2 className="mt-8 font-display text-2xl font-semibold">
        {items.length === 0 ? "No foods yet" : `${items.length} ${items.length === 1 ? "food" : "foods"}`}
      </h2>

      {items.length === 0 ? (
        <p className="mt-2 text-muted">
          {source === "manual"
            ? "Add the first one below."
            : "Nothing was recognised in this photo. Add foods below or retake it."}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              onChange={(patch) => update(item.id, patch)}
              onRemove={() => {
                setItems((list) => list.filter((i) => i.id !== item.id));
                setAnnounce(`${item.name} removed.`);
              }}
            />
          ))}
        </ul>
      )}

      <AddItem
        onAdd={(item) => {
          setItems((list) => [...list, item]);
          setAnnounce(`${item.name} added, ${itemKcal(item)} kcal.`);
        }}
      />

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-xl px-5 sm:px-6">
          {saveError ? (
            <p role="alert" className="mb-2 text-sm font-medium text-danger">
              Couldn’t save: this browser’s storage is full or blocked. Free up space or leave
              private browsing, then try again.
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="font-display text-3xl leading-none font-semibold tabular">
                {fmt.format(totals.kcal)} <span className="font-sans text-base font-medium">kcal</span>
              </p>
              <p className="mt-1 text-sm text-muted tabular">
                P {totals.protein} g · C {totals.carbs} g · F {totals.fat} g
              </p>
            </div>
            <Button disabled={items.length === 0} onClick={onSave} className="shrink-0">
              Log meal
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ItemRow({
  item,
  onChange,
  onRemove,
}: {
  item: FoodItem;
  onChange: (patch: Partial<FoodItem>) => void;
  onRemove: () => void;
}) {
  const uid = useId();
  const unsure = item.confidence !== undefined && item.confidence < LOW_CONFIDENCE;
  // Keep the raw text while typing so the field can be empty mid-edit; commit a clamped number on blur.
  const [draft, setDraft] = useState<string | null>(null);
  const step = (delta: number) => onChange({ grams: clampGrams(item.grams + delta) });

  return (
    <li className="rounded-(--radius-card) border border-line bg-surface p-4 shadow-(--shadow-card)">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor={`${uid}-name`} className="sr-only">
            Food name
          </label>
          <input
            id={`${uid}-name`}
            value={item.name}
            onChange={(e) => onChange({ name: e.target.value })}
            className="-mx-2 min-h-11 w-[calc(100%+1rem)] rounded-lg border border-transparent bg-transparent px-2 text-lg font-semibold hover:border-line focus:border-line-strong focus:bg-paper"
          />
          {unsure ? (
            <p id={`${uid}-unsure`} className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-caution-bg px-2.5 py-0.5 text-sm font-medium text-caution-ink">
              <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="currentColor">
                <path d="M8 1l7 13H1L8 1zm-.75 5v4h1.5V6h-1.5zm0 5v1.5h1.5V11h-1.5z" />
              </svg>
              Not sure about this one
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${item.name}`}
          className="-mr-1 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-sunken hover:text-ink"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <div role="group" aria-label={`Portion of ${item.name}`} className="flex items-center rounded-(--radius-control) border border-line-strong">
          <StepButton label={`10 grams less ${item.name}`} disabled={item.grams <= GRAMS_MIN} onClick={() => step(-10)}>
            <path d="M5 12h14" />
          </StepButton>
          <label htmlFor={`${uid}-grams`} className="sr-only">
            Grams of {item.name}
          </label>
          <input
            id={`${uid}-grams`}
            inputMode="numeric"
            aria-describedby={unsure ? `${uid}-unsure` : undefined}
            value={draft ?? String(item.grams)}
            onChange={(e) => {
              const text = e.target.value.replace(/[^\d]/g, "").slice(0, 4);
              setDraft(text);
              if (text) onChange({ grams: clampGrams(Number(text)) });
            }}
            onBlur={() => setDraft(null)}
            className="min-h-12 w-16 border-x border-line bg-transparent text-center text-lg font-semibold tabular"
          />
          <span aria-hidden className="pr-1 pl-2 text-muted">
            g
          </span>
          <StepButton label={`10 grams more ${item.name}`} disabled={item.grams >= GRAMS_MAX} onClick={() => step(10)}>
            <path d="M5 12h14M12 5v14" />
          </StepButton>
        </div>
        <p className="text-right">
          <span className="text-xl font-semibold tabular">{fmt.format(itemKcal(item))}</span>{" "}
          <span className="text-sm text-muted">kcal</span>
        </p>
      </div>
    </li>
  );
}

function StepButton({
  label,
  children,
  ...props
}: { label: string; children: React.ReactNode } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      {...props}
      className="grid size-12 place-items-center rounded-(--radius-control) hover:bg-sunken active:bg-line disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent"
    >
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        {children}
      </svg>
    </button>
  );
}

function AddItem({ onAdd }: { onAdd: (item: FoodItem) => void }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; grams?: string; kcal?: string }>({});
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) nameRef.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <Button variant="secondary" className="mt-4 w-full" onClick={() => setOpen(true)}>
        Add a food
      </Button>
    );
  }

  const field =
    "mt-1.5 min-h-12 w-full rounded-(--radius-control) border border-line-strong bg-surface px-4 text-base aria-invalid:border-2 aria-invalid:border-danger";

  return (
    <form
      noValidate
      className="mt-4 rounded-(--radius-card) border border-line-strong bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        const name = String(data.get("name")).trim();
        const grams = Number(data.get("grams"));
        const kcal = Number(data.get("kcal"));
        const next: typeof errors = {};
        if (!name) next.name = "Enter a name, for example “Greek yoghurt”.";
        if (!Number.isFinite(grams) || grams < GRAMS_MIN || grams > GRAMS_MAX)
          next.grams = `Enter a weight from ${GRAMS_MIN} to ${fmt.format(GRAMS_MAX)} g.`;
        if (data.get("kcal") === "" || !Number.isFinite(kcal) || kcal < 0 || kcal > 900)
          next.kcal = "Enter calories per 100 g, from 0 to 900. It’s on the nutrition label.";
        setErrors(next);
        const firstInvalid = (["name", "grams", "kcal"] as const).find((k) => next[k]);
        if (firstInvalid) {
          (form.elements.namedItem(firstInvalid) as HTMLInputElement).focus();
          return;
        }
        onAdd({
          id: crypto.randomUUID(),
          name,
          grams: clampGrams(grams),
          kcalPer100g: kcal,
          proteinPer100g: 0,
          carbsPer100g: 0,
          fatPer100g: 0,
        });
        setOpen(false);
      }}
    >
      <h3 className="font-semibold">Add a food</h3>
      <div className="mt-3">
        <label htmlFor={`${uid}-n`} className="text-sm font-medium">
          Name
        </label>
        <input ref={nameRef} id={`${uid}-n`} name="name" autoComplete="off" aria-invalid={errors.name ? true : undefined} aria-describedby={errors.name ? `${uid}-ne` : undefined} className={field} />
        {errors.name ? <p id={`${uid}-ne`} className="mt-1 text-sm font-medium text-danger">{errors.name}</p> : null}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${uid}-g`} className="text-sm font-medium">
            Weight (g)
          </label>
          <input id={`${uid}-g`} name="grams" inputMode="numeric" defaultValue="100" aria-invalid={errors.grams ? true : undefined} aria-describedby={errors.grams ? `${uid}-ge` : undefined} className={`${field} tabular`} />
        </div>
        <div>
          <label htmlFor={`${uid}-k`} className="text-sm font-medium">
            kcal per 100 g
          </label>
          <input id={`${uid}-k`} name="kcal" inputMode="numeric" aria-invalid={errors.kcal ? true : undefined} aria-describedby={errors.kcal ? `${uid}-ke` : undefined} className={`${field} tabular`} />
        </div>
      </div>
      {errors.grams ? <p id={`${uid}-ge`} className="mt-1 text-sm font-medium text-danger">{errors.grams}</p> : null}
      {errors.kcal ? <p id={`${uid}-ke`} className="mt-1 text-sm font-medium text-danger">{errors.kcal}</p> : null}
      <div className="mt-4 flex gap-3">
        <Button type="submit" className="flex-1">
          Add
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
