"""`www/deploy.dvc` side-effect stage: build the site and deploy it as a
Cloudflare Worker with static assets (`www/wrangler.toml`: `pa-www`, or
`pa-www-dev` with `-e dev`).

The build embeds each `www/public` DVX artifact's content-addressed URL (via
`vite-plugin-dvc`), so the stage depends on all of them: new data ⇒ rebuild +
redeploy. The artifacts are pushed to the DVX remote first, so every URL the
new build references resolves before it goes live."""
from glob import glob
from os import environ
from os.path import join, relpath
from subprocess import run

import yaml
from click import UsageError, option
from utz import err

from path_data.cli.base import path_data
from path_data.paths import ROOT, WWW, WWW_PUBLIC

HCCS_CF_ACCOUNT_ID = '2363642879f18d37d52dca114059937e'


def public_dvcs() -> list[str]:
    """Repo-root-relative `www/public/*.dvc` artifacts (i.e. with `outs`; not
    side-effect stages like `publish-static.dvc`)."""
    dvcs = []
    for path in sorted(glob(join(WWW_PUBLIC, '*.dvc'))):
        with open(path) as f:
            if yaml.safe_load(f).get('outs'):
                dvcs.append(relpath(path, ROOT))
    return dvcs


def deploy_steps(
    env: str | None,
    e2e: bool,
) -> list[tuple[list[str], str]]:
    """`(argv, cwd)` for each deploy step."""
    dvcs = public_dvcs()
    steps = [
        (['dvx', 'pull', *dvcs], ROOT),
        (['dvx', 'push', *dvcs], ROOT),
        (['pnpm', 'install'], WWW),
        (['pnpm', 'run', 'build'], WWW),
    ]
    if e2e:
        steps.append((['npx', 'playwright', 'test'], WWW))
    # Runs `wrangler.toml`'s `[build]` first: `/files`' manifest, from the `.dvc`s' full `git log`.
    steps.append((['npx', 'wrangler', 'deploy', *(['--env', env] if env else [])], WWW))
    return steps


@path_data.command('deploy')
@option('-e', '--env', help='`wrangler.toml` env (`dev`: `pa-www-dev`, dev.pa.hccs.dev); default: production (`pa-www`)')
@option('-E', '--no-e2e', is_flag=True, help="Skip the Playwright e2e tests (run between build and deploy)")
@option('-n', '--dry-run', is_flag=True, help='Print the steps instead of running them')
def deploy(env: str | None, no_e2e: bool, dry_run: bool):
    """Build `www/` and deploy its Worker (the `www/deploy.dvc` stage).

    Requires `$CLOUDFLARE_API_TOKEN`; `$CLOUDFLARE_ACCOUNT_ID` defaults to HCCS'."""
    steps = deploy_steps(env=env, e2e=not no_e2e)
    if dry_run:
        for argv, cwd in steps:
            print(f"({relpath(cwd, ROOT)}) {' '.join(argv)}")
        return
    if not environ.get('CLOUDFLARE_API_TOKEN'):
        raise UsageError('$CLOUDFLARE_API_TOKEN required')
    run_env = {**environ}
    run_env.setdefault('CLOUDFLARE_ACCOUNT_ID', HCCS_CF_ACCOUNT_ID)
    for argv, cwd in steps:
        err(f"=== ({relpath(cwd, ROOT)}) {' '.join(argv)}")
        run(argv, cwd=cwd, env=run_env, check=True)
    commit_msg_file = environ.get('DVX_COMMIT_MSG_FILE')
    if commit_msg_file:
        with open(commit_msg_file, 'w') as f:
            f.write(f"Deploy www to CF Workers ({f'env {env}' if env else 'production'})\n")
