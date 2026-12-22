import { describe, expect, it } from 'vitest'
import { dayCols, dayTypesLabel, dayTypesParam } from './dayTypes'

describe('dayTypesParam', () => {
  it('decodes `e` as Saturday + Sunday (older links\' Weekend), and `s` / `u` as each', () => {
    expect([undefined, '', 'weh', 'wh', 'h', 'ws', 'uh', 'hsw', 'esu', 'x', 'xh'].map(dayTypesParam.decode)).toEqual([
      ['weekday', 'saturday', 'sunday'],
      [],
      ['weekday', 'saturday', 'sunday', 'holiday'],
      ['weekday', 'holiday'],
      ['holiday'],
      ['weekday', 'saturday'],
      ['sunday', 'holiday'],
      ['weekday', 'saturday', 'holiday'],
      ['saturday', 'sunday'],
      ['weekday', 'saturday', 'sunday'],
      ['holiday'],
    ])
  })

  it('accepts a value only if it has a known code (`x` reads as the default instead)', () => {
    expect(['x', 'xh'].map(v => dayTypesParam.accepts?.(v))).toEqual([false, true])
  })

  it('encodes the default as absent, Saturday + Sunday as `e`, and any click order the same way', () => {
    expect([
      ['weekday', 'saturday', 'sunday'],
      ['sunday', 'weekday', 'saturday'],
      [],
      ['weekday', 'saturday', 'sunday', 'holiday'],
      ['weekday', 'holiday'],
      ['weekday', 'saturday'],
      ['sunday', 'holiday'],
      ['holiday', 'sunday', 'saturday'],
    ].map(dayTypesParam.encode)).toEqual([undefined, undefined, '', 'weh', 'wh', 'ws', 'uh', 'eh'])
  })
})

describe('dayCols', () => {
  it('reads Saturday + Sunday as `weekend`, unless split', () => {
    expect([
      dayCols(['weekday', 'saturday', 'sunday']),
      dayCols(['weekday', 'saturday', 'sunday'], true),
      dayCols(['sunday', 'holiday']),
      dayCols(['holiday', 'sunday', 'saturday']),
      dayCols([]),
    ]).toEqual([
      ['weekday', 'weekend'],
      ['weekday', 'saturday', 'sunday'],
      ['sunday', 'holiday'],
      ['weekend', 'holiday'],
      [],
    ])
  })

  it('labels a selection by its columns', () => {
    expect([
      dayTypesLabel(['weekday', 'saturday', 'sunday']),
      dayTypesLabel(['weekday', 'saturday']),
      dayTypesLabel(['saturday', 'sunday', 'holiday']),
    ]).toEqual(['Weekday, Weekend', 'Weekday, Saturday', 'Weekend, Holiday'])
  })
})
