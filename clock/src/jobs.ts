import type { Job } from 'tk-cfw'

/** Workflows to start, at the times in their own `schedule:` (`jobs.test.ts` compares them). */
export const JOBS: Job[] = [
    // `dry_run` defaults to true, for manual runs
    { workflow: 'daily.yml', cron: '0 10 * * *', inputs: { dry_run: 'false' } },
]
