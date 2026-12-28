import { afterEach, describe, expect, it, vi } from 'vitest'
import { bufferFromUrl } from './parquet-buffer'

const bytes = (...xs: number[]) => new Uint8Array(xs).buffer

function stubFetch(responses: (() => Response)[]) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    const next = responses.shift()
    if (!next) throw new Error(`unexpected fetch ${url}`)
    return next()
  })
  return calls
}

afterEach(() => { vi.unstubAllGlobals() })

describe('bufferFromUrl', () => {
  it('fetches a URL once for concurrent and later callers', async () => {
    const calls = stubFetch([() => new Response(bytes(1, 2, 3, 4))])
    const [a, b] = await Promise.all([bufferFromUrl('https://x/a'), bufferFromUrl('https://x/a')])
    const c = await bufferFromUrl('https://x/a')
    expect(calls).toEqual(['https://x/a'])
    expect([a.byteLength, b.byteLength, c.byteLength]).toEqual([4, 4, 4])
    expect([...new Uint8Array(await c.slice(1, 3))]).toEqual([2, 3])
  })

  it('fetches again after a failure', async () => {
    const calls = stubFetch([
      () => new Response('', { status: 503, statusText: 'Service Unavailable' }),
      () => new Response(bytes(9)),
    ])
    await expect(bufferFromUrl('https://x/b')).rejects.toThrow('503 Service Unavailable fetching https://x/b')
    const buf = await bufferFromUrl('https://x/b')
    expect(calls).toEqual(['https://x/b', 'https://x/b'])
    expect(buf.byteLength).toEqual(1)
  })
})
