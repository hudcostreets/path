# A lazy chunk that fails to load reloads the page

From the tk session (`~/c/hccs/tk`), 2026-12-22. hbt added this in [`b443186`][hbt fix], along with a fix path doesn't need (below).

## Context

A tab left open across a deploy, or one that loads during the minute a deploy takes to reach every machine at Cloudflare's edge, can ask for a lazy chunk that its edge doesn't have: `main.tsx`'s `Airports`, `BridgeTunnel` and `BannerPage`, `PathPlots.tsx`'s `StationsMap`, or `/files`' `DvcViewer`. `not_found_handling = "single-page-application"` answers that request with `index.html`, the import fails, and the page or section doesn't render until the user reloads.

hbt and two other sites also mark `/assets/*` `immutable` for a year in a `_headers` file, so there the browser kept the HTML as the chunk for a year. path has no `_headers`, so its assets get the asset server's default (`max-age=0, must-revalidate`): the browser asks again on the next load and gets the real chunk. path only needs the reload.

## Requirements

- In `www/src/main.tsx`, before rendering (from hbt's `www/src/main.tsx`@`b443186`):
  ```ts
  // A lazy chunk that won't load means a deploy replaced this build (a tab left open across it, or a load inside the
  // seconds the deploy takes to reach the edges): reload into the new one, at most once a minute so a broken deploy
  // can't loop.
  window.addEventListener('vite:preloadError', () => {
    const last = Number(sessionStorage.getItem('preload-reload') ?? 0)
    if (Date.now() - last < 60_000) return
    sessionStorage.setItem('preload-reload', String(Date.now()))
    location.reload()
  })
  ```
  Vite fires `vite:preloadError` when a dynamic import or its preloaded dependencies fail to load.

## Implementation notes

- **If path ever caches `/assets/*` as `immutable`** (it would save a revalidation per chunk per visit), take hbt's other half at the same time: `/assets/*` in `run_worker_first`, and a `serveAsset` in `www/worker/index.ts` that turns the `index.html` fallback into a 404 marked `no-store`. Without that, the HTML gets cached as the chunk for a year.
- **CI against production:** if `www.yml` tests production right after a deploy, the tests can load new HTML before the new chunks reach every edge. hbt added `www/e2e/await-deploy.sh` for this: it waits until the site has served this build cleanly for 30 s.

## Acceptance criteria

- An e2e test makes the first request for one lazy chunk (e.g. `Airports`) return a 404, using `page.route`. The page should then load twice and render. hbt's version is in `www/e2e/assets.spec.ts`@`b443186`.
- If the chunk keeps failing, the page reloads only once, not in a loop.

[hbt fix]: https://github.com/hudcostreets/hudson-transit/commit/b443186

## What landed

- `www/src/main.tsx`: the listener as given, just before `createRoot(…).render`.
- `www/e2e/chunk-reload.spec.ts`: 404s the first request for the `Airports` chunk, then checks that `/airports` loads twice and renders its heading. A second test 404s it every time and checks for one reload, not a loop. Vite fires `vite:preloadError` only from a build's dynamic imports, so both skip on the dev server and run against `pnpm preview` (`CI=1`), as `path-data deploy` does. Both failed against a build without the listener, then passed with it.
- Neither implementation note applies yet. path has no `_headers`, so `/assets/*` isn't `immutable`. CI's e2e run tests the local build before `wrangler deploy`, not production after it, so there's no `await-deploy.sh`.
