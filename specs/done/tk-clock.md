# Start `daily.yml` on time

GitHub starts `daily.yml` 5-17 h after its 10:00 UTC schedule. A small Worker can start it within the minute instead, using `clock` from [`tk-cfw`][tk-cfw]. ctbk has had one like it since 2026-12-15, and its daily jobs have started on time since.

The Worker is written, in `tmp/tk-clock/` (gitignored). It's separate from `pa-www`, which isn't deployed yet.

## Steps

1. `mv tmp/tk-clock clock && cd clock && pnpm install --frozen-lockfile && pnpm typecheck && pnpm test`
2. In `.github/workflows/daily.yml`, note beside the cron that `clock/src/jobs.ts` has it too. Nothing in CI runs the test that compares them.
3. Get a Cloudflare token for this project into `.envrc`, as `CLOUDFLARE_API_TOKEN`: HCCS account, "Workers Scripts: Edit". There isn't one there now; CI's is a GitHub secret.
4. `pnpm run deploy`. Until it has its secrets, the Worker does nothing except at 10:00 UTC, when it would fail.
5. Set its two secrets, each with `pnpm exec wrangler secret put <name>` on stdin:
   - `SLACK_BOT_TOKEN`: already in `.envrc`.
   - `GH_DISPATCH_TOKEN`: a new fine-grained GitHub token, for `hudcostreets/path` only, "Actions: read and write". The user has to create it. Note when it expires: after that, the clock posts an error to Slack each day, and GitHub's late run is all that's left.

## Check

After the next 10:00 UTC:

- `gh run list -w daily.yml -L 3` shows a `workflow_dispatch` run created at 10:00 or 10:01.
- That run's "Run pipeline" step ran `dvx run -v --commit --push each`, **not** `-n`. `dry_run` defaults to true for manual runs, so `clock/src/jobs.ts` passes `dry_run: 'false'`. If that didn't take, the job would do nothing every day and still pass.

## What changes

- **Two runs a day.** GitHub's late one stays as a fallback. It finds nothing to do, and adds a second line to the "no new data" Slack thread. Once the clock has proved itself, dropping `schedule:` would stop that, but also the fallback; `jobs.test.ts` compares with it, and would need changing too.
- **Slack** gets a message if GitHub refuses to start the job.

## Already checked

In a clone of `43b512b`, with `tk-cfw` installed from GitHub: typecheck, test and `wrangler deploy --dry-run` pass. Earlier, from a local build of the same code, in `wrangler dev` with fake tokens: a tick at 10:01 did nothing, and one at 10:00 called GitHub, which refused the token. No real run has been started this way yet.

[tk-cfw]: https://github.com/hudcostreets/tk/tree/main/js/packages/tk-cfw

## As checked (2026-12-22)

The clock started `daily.yml` at 10:00:57 UTC on 2026-12-21 (run `50775732146`) and 2026-12-22 (run `51028714250`), both `workflow_dispatch`, both successful. Each one's pipeline ran `dvx run -v --commit --push each`, not `-n`. GitHub's own scheduled run on 2026-12-21 started at 19:40 UTC, as the fallback.
