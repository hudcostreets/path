/**
 * Archives PATH's live arrival predictions to R2: each cron tick polls `ridepath.json` for a minute, then writes one
 * object (`archive.ts`). Keep this Worker to fetching and storing; trains and tables are built elsewhere.
 */
import { gzip, minuteKey, tick } from './archive'

interface Env {
    BUCKET: R2Bucket
}

export default {
    async scheduled(controller, env) {
        const minute = await tick(controller.scheduledTime, { fetch: (url, init) => fetch(url, init) })
        const key = minuteKey(controller.scheduledTime)
        const written = await env.BUCKET.put(key, await gzip(JSON.stringify(minute)), {
            httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' },
            // A minute is written once: never overwrite one
            onlyIf: new Headers({ 'if-none-match': '*' }),
        })
        const errors = minute.polls.filter(p => p.error)
        if (!written) console.warn(`${key}: already written`)
        if (errors.length) console.warn(`${key}: ${errors.length}/${minute.polls.length} polls failed: ${errors[0].error}`)
        console.log(`${key}: ${minute.snapshots.length} snapshots from ${minute.polls.length} polls`)
    },
} satisfies ExportedHandler<Env>
