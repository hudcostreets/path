/**
 * `path-live`'s health (`specs/live-trains.md`, phase 1b): a Slack message when no minute has been archived for
 * `STALE_MIN` minutes, and a reply in its thread when minutes land again.
 */
import { type AlertState, EMPTY_ALERTS, getJson, putJson, type ReadBucket, type Rule, runRules, type Sync, type WriteBucket } from 'tk-cfw'
import { PREFIX, minuteKey } from '../../live/src/archive'

const MINUTE = 60_000
/** Minutes with none archived before the alert fires */
export const STALE_MIN = 10
/** Minutes back to look for the newest archived one, past `STALE_MIN` so the alert can name it */
export const LOOKBACK = 15
/** The alert's state, in the archive's bucket */
export const ALERTS_KEY = 'clock/live-alerts.json'

export interface HeadBucket {
    head(key: string): Promise<{ uploaded: Date } | null>
}

export interface LiveHealth {
    /** Epoch seconds */
    computed_at: number
    /** The newest minute archived in the last `LOOKBACK` minutes (`YYYY-MM-DD/HH-MM`, UTC), and when it was written (epoch s) */
    latest: { minute: string, uploaded: number } | null
}

/**
 * The newest archived minute, looking back from `now` (epoch ms). A minute is written ~1:42 after it starts, so a
 * healthy archive costs three `head`s: this minute, the last, and the one before, which is there.
 */
export async function liveHealth(bucket: HeadBucket, now: number): Promise<LiveHealth> {
    for (let i = 0; i <= LOOKBACK; i++) {
        const key = minuteKey(now - i * MINUTE)
        const obj = await bucket.head(key)
        if (obj) return { computed_at: now / 1000, latest: { minute: key.slice(PREFIX.length).replace(/\.json\.gz$/, ''), uploaded: obj.uploaded.getTime() / 1000 } }
    }
    return { computed_at: now / 1000, latest: null }
}

export const LIVE_RULES: Rule<LiveHealth>[] = [{
    id: 'live-archive',
    description: '`path-live` is archiving PATH\'s arrival predictions again',
    check: ({ computed_at, latest }) => {
        if (!latest) return `:warning: \`path-live\` hasn't archived a minute in over ${LOOKBACK} min. Its logs are in the Cloudflare dashboard.`
        const min = Math.floor((computed_at - latest.uploaded) / 60)
        if (min < STALE_MIN) return null
        return `:warning: \`path-live\` hasn't archived a minute for ${min} min; the last is \`${latest.minute}\`. Its logs are in the Cloudflare dashboard.`
    },
}]

/**
 * Check the archive, post or resolve the alert, and keep its state at `ALERTS_KEY`. The age of the newest minute is
 * the debounce, so the alert fires on the first check that finds it `STALE_MIN` old. The state is written only when it
 * changes, not every minute.
 */
export async function runLiveAlerts(
    bucket: HeadBucket & ReadBucket & WriteBucket,
    sync: Sync,
    now: number = Date.now(),
): Promise<AlertState> {
    const health = await liveHealth(bucket, now)
    const prev = await getJson<AlertState>(bucket, ALERTS_KEY) ?? EMPTY_ALERTS
    const next = await runRules(LIVE_RULES, health, prev, sync, { threshold: 1, now: new Date(now) })
    if (JSON.stringify(next) !== JSON.stringify(prev)) await putJson(bucket, ALERTS_KEY, next)
    return next
}
