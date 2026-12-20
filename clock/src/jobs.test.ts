import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { JOBS } from './jobs'

const WORKFLOWS = `${import.meta.dirname}/../../.github/workflows`

test("the jobs are the workflows' own `schedule:` crons", () => {
    const scheduled = readdirSync(WORKFLOWS).sort().flatMap(workflow =>
        [...readFileSync(`${WORKFLOWS}/${workflow}`, 'utf8').matchAll(/^\s*- cron: *['"]([^'"]+)['"]/gm)]
            .map(([, cron]) => ({ workflow, cron })))
    expect(JOBS.map(({ workflow, cron }) => ({ workflow, cron }))).toEqual(scheduled)
})
