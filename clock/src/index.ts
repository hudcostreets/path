/** Starts this repo's scheduled workflows on time. They keep their own `schedule:`, which runs late, as a fallback. */
import { SlackClient } from '@open-athena/thrds'
import { clock, slackSync } from 'tk-cfw'
import { JOBS } from './jobs'

interface Env {
    /** Fine-grained PAT `path-clock`: Actions read/write on this repo only. Expires 2027-12-20. */
    GH_DISPATCH_TOKEN: string
    SLACK_BOT_TOKEN: string
    SLACK_CHANNEL_ID: string
}

const start = clock({ repo: 'hudcostreets/path', jobs: JOBS })

export default {
    async scheduled(controller, { GH_DISPATCH_TOKEN, SLACK_BOT_TOKEN, SLACK_CHANNEL_ID }) {
        const slack = new SlackClient({ token: SLACK_BOT_TOKEN, channel: SLACK_CHANNEL_ID })
        const started = await start(controller, { token: GH_DISPATCH_TOKEN, sync: slackSync(slack) })
        if (started.length) console.log(`started ${started.join(', ')}`)
    },
} satisfies ExportedHandler<Env>
