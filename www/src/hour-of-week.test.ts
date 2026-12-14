import { describe, it, expect } from 'vitest'
import { WEEK_DIVIDERS, WEEK_HOURS, WEEK_TICKS, hourlyMeans, weekValues } from './hour-of-week'

const hours = <T,>(f: (h: number) => T): T[] => Array.from({ length: 24 }, (_, h) => f(h))

describe('WEEK_HOURS', () => {
  it('runs Sun 12a → Mon–Fri → Sat 11p', () => {
    expect(WEEK_HOURS.length).toBe(72)
    expect([WEEK_HOURS[0], WEEK_HOURS[3], WEEK_HOURS[23], WEEK_HOURS[24], WEEK_HOURS[47], WEEK_HOURS[48], WEEK_HOURS[71]]).toEqual([
      'Sun 12a', 'Sun 3a', 'Sun 11p', 'Mon–Fri 12a', 'Mon–Fri 11p', 'Sat 12a', 'Sat 11p',
    ])
  })
})

describe('WEEK_TICKS', () => {
  it('labels segments at midnight and hours every 6h between', () => {
    expect(WEEK_TICKS.tickvals).toEqual([
      'Sun 12a', 'Sun 6a', 'Sun 12p', 'Sun 6p',
      'Mon–Fri 12a', 'Mon–Fri 6a', 'Mon–Fri 12p', 'Mon–Fri 6p',
      'Sat 12a', 'Sat 6a', 'Sat 12p', 'Sat 6p',
    ])
    expect(WEEK_TICKS.ticktext).toEqual([
      'Sun', '6a', '12p', '6p',
      'Mon–Fri', '6a', '12p', '6p',
      'Sat', '6a', '12p', '6p',
    ])
  })
})

describe('WEEK_DIVIDERS', () => {
  it('sits between segments', () => {
    expect(WEEK_DIVIDERS).toEqual([23.5, 47.5])
  })
})

describe('hourlyMeans', () => {
  type Row = { hour: number, a: number, b: number }
  const rows: Row[] = [
    { hour: 0, a: 10, b: 30 },
    { hour: 0, a: 20, b: 40 },
    { hour: 5, a: 7, b: 0 },
  ]

  it('averages one getter per hour; empty hours are 0', () => {
    expect(hourlyMeans(rows, [r => r.a])).toEqual(hours(h => h === 0 ? 15 : h === 5 ? 7 : 0))
  })

  it('averages across getters too, then scales and rounds', () => {
    // hour 0: (10+30+20+40)/4 = 25, ×3 = 75; hour 5: (7+0)/2 = 3.5, ×3 = 10.5 → 11
    expect(hourlyMeans(rows, [r => r.a, r => r.b], 3)).toEqual(hours(h => h === 0 ? 75 : h === 5 ? 11 : 0))
  })
})

describe('weekValues', () => {
  const weekday = hours(h => 100 + h)
  const saturday = hours(h => 200 + h)
  const sunday = hours(h => 300 + h)

  it('goes Sunday, weekday, Saturday', () => {
    expect(weekValues({ weekday, saturday, sunday })).toEqual([...sunday, ...weekday, ...saturday])
  })

  it('leaves unselected day types empty', () => {
    expect(weekValues({ weekday })).toEqual([...hours(() => null), ...weekday, ...hours(() => null)])
  })
})
