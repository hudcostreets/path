import type { AsyncBuffer } from 'hyparquet'

// hyparquet's `asyncBufferFromUrl` first issues a HEAD to learn the byte length,
// then ranged GETs. R2 returns 503 for the browser's concurrent HEAD probes at
// page load (S3 returned 200), so hyparquet falls back to a ranged GET and the
// HEADs show up as failed requests. Our parquets are all small (≤~450KB), so we
// skip the HEAD entirely: fetch the whole file in one GET and hand hyparquet an
// in-memory AsyncBuffer. No HEAD, one round-trip (faster than HEAD + range here).
//
// Plots that read the same file (the home page's hourly plot and stations map; the rides and by-month plots) share
// one download: their queries run at once, so the browser's cache can't dedupe them (and the data host sends no
// `Cache-Control`). The URLs are content-addressed, so a URL's bytes never change and are kept for the page's life.
const buffers = new Map<string, Promise<ArrayBuffer>>()

export async function bufferFromUrl(url: string): Promise<AsyncBuffer> {
  let pending = buffers.get(url)
  if (!pending) {
    pending = fetch(url).then(res => {
      if (!res.ok) throw new Error(`${res.status} ${res.statusText} fetching ${url}`)
      return res.arrayBuffer()
    })
    buffers.set(url, pending)
    pending.catch(() => buffers.delete(url))
  }
  const buf = await pending
  return { byteLength: buf.byteLength, slice: (start, end) => buf.slice(start, end) }
}
