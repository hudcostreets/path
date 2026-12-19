import { describe, expect, it } from 'vitest'
import { AIRPORTS_SECTIONS, BT_SECTIONS, HOME_SECTIONS, SECTION_CODES, STATION_SECTIONS, canonicalSectionSearch, sectionCode, sectionId } from './sections'

describe('section codes', () => {
  it('code every route\'s sections, uniquely', () => {
    const ids = [...new Set([...HOME_SECTIONS, ...STATION_SECTIONS, ...BT_SECTIONS, ...AIRPORTS_SECTIONS])].sort()
    expect(Object.keys(SECTION_CODES).sort()).toEqual(ids)
    const codes = Object.values(SECTION_CODES)
    expect(new Set(codes).size).toBe(codes.length)
  })

  it('round-trip; an id (an older link\'s value) decodes to itself', () => {
    expect(['hourly', 'eve-bars', 'flow-map'].map(sectionCode)).toEqual(['h', 'b', 'f'])
    expect(['h', 'b', 'f', 'hourly', 'no-such'].map(sectionId)).toEqual(['hourly', 'eve-bars', 'flow-map', 'hourly', 'no-such'])
  })
})

describe('canonicalSectionSearch', () => {
  it('codes an older link\'s `?p=<id>`, leaving the other params as written', () => {
    expect([
      '?hx=w&p=hourly',
      '?p=eve-bars&hw&ym=25-06,26-05',
      '?p=h&hx=w',
      '?hx=w',
      '?p=no-such',
      '',
    ].map(canonicalSectionSearch)).toEqual([
      '?hx=w&p=h',
      '?p=b&hw&ym=25-06,26-05',
      '?p=h&hx=w',
      '?hx=w',
      '?p=no-such',
      '',
    ])
  })
})
