# Caloric

Test deployment: https://caloric-eight.vercel.app

A mobile-first PWA for logging calories from a photo of your food: **scan → check the estimate → log**.

## Status

| Area | State |
| --- | --- |
| Today view (budget, macros, meals, daily goal) | Working |
| Scan flow (camera or library, review, edit portions, add/remove foods) | Working |
| Food recognition | **Stubbed.** `/api/analyze` ignores the photo and returns one of three fixed plates |
| Languages | English and Polish (`/en`, `/pl`), chosen from the browser language, switchable on the Today screen |
| Storage | `localStorage` on the device only; no accounts, no sync |
| Offline / service worker | Not built |
| Dark theme | Not built |

## Run

```bash
pnpm install
pnpm dev
```

Camera capture needs HTTPS (or `localhost`). To try it on a phone, use a tunnel or deploy a preview.

## Where things are

- `src/app/api/analyze/route.ts` validates the upload and calls the recogniser.
- `src/lib/analyze-stub.ts` is the placeholder recogniser. Replace `analyzePhoto` with a real vision call and return the same `AnalyzeResponse` shape, with `source: "model"`.
- `src/lib/i18n.ts` holds every UI string for both languages; `src/proxy.ts` redirects to the right language.
- `src/lib/store.ts` is the only module that touches persistence.
- `src/components/scan-flow.tsx` is the capture → analysing → review state machine.
- `src/app/app.css` is the one stylesheet: Warm Neutral UI tokens, the dark theme and data colours (both proposals beyond the style spec), and every component class. There is no CSS framework. The artifact uses a copy of it.
- `src/lib/session.ts` holds the scan in progress, outside the scan screen, so an estimate keeps running while you are elsewhere. `src/lib/store.ts` is the saved log and validates everything it reads.
- A past day is `/#day-YYYY-MM-DD` on the Today screen.

## Artifact prototype

`artifact/` is a static, no-build copy of the app for sharing as a Claude artifact: `index.html`, `styles.css`, `app.js` (view layer) and `lib/` and `styles.css`, which are generated from `src/lib` and `src/app/app.css` with `node artifact/build-lib.mjs`. It has no server: `recognise.js` asks Claude to read the photo through the artifact `sample` capability (declared with `images: true`), and falls back to the sample plates where that is unavailable.

## Product notes

- Estimates from a photo are weakest on portion size and invisible ingredients (oil, butter, sauces). The review step is therefore mandatory, and low-confidence items are flagged in text, not only colour.
- Nutrition is stored per 100 g so that editing the weight recalculates calories and macros.
- Foods typed in by hand only carry calories; their macros count as zero.

## Food recognition

`/api/analyze` asks Claude to read the photo when the server has `ANTHROPIC_API_KEY` set (in Vercel: Project → Settings → Environment Variables). Without it the app serves sample plates and labels them as such.

`CALORIC_MODEL` (optional) picks the model; it defaults to `claude-opus-5-6`. Each scan is one API call billed to the key's account.
