/**
 * Each minute: starts this repo's scheduled workflows on time (they keep their own `schedule:`, which runs late, as a
 * fallback), and checks that `path-live` is still archiving minutes (`live-health.ts`).
 */
import { SlackClient } from '@open-athena/thrds'
import { clock, slackSync } from 'tk-cfw'
import { JOBS } from './jobs'
import { runLiveAlerts } from './live-health'

interface Env {
    /** Fine-grained PAT `path-clock`: Actions read/write on this repo only. Expires 2027-12-20. */
    GH_DISPATCH_TOKEN: string
    SLACK_BOT_TOKEN: string
    SLACK_CHANNEL_ID: string
    /** Bucket `path`: `path-live`'s archive, and the alert's state */
    LIVE: R2Bucket
}

const start = clock({ repo: 'hudcostreets/path', jobs: JOBS })

export default {
    async scheduled(controller, { GH_DISPATCH_TOKEN, SLACK_BOT_TOKEN, SLACK_CHANNEL_ID, LIVE }) {
        const sync = slackSync(new SlackClient({ token: SLACK_BOT_TOKEN, channel: SLACK_CHANNEL_ID }))
        // Neither waits on the other; either failing fails the tick, for the logs
        const [started, alerts] = await Promise.allSettled([
            start(controller, { token: GH_DISPATCH_TOKEN, sync }),
            runLiveAlerts(LIVE, sync),
        ])
        if (started.status === 'fulfilled' && started.value.length) console.log(`started ${started.value.join(', ')}`)
        const errors = [started, alerts].flatMap(r => r.status === 'rejected' ? [r.reason] : [])
        if (errors.length) throw new AggregateError(errors, errors.map(String).join('; '))
    },
} satisfies ExportedHandler<Env>
