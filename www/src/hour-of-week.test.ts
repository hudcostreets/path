import { HOUR_LABELS, hourTicks } from 'pltly/plotly'
import { describe, it, expect } from 'vitest'
import { WEEK_DIVIDERS, WEEK_HOURS, hourlyMeans, weekTicks, weekValues } from './hour-of-week'

const hours = <T,>(f: (h: number) => T): T[] => Array.from({ length: 24 }, (_, h) => f(h))

describe('WEEK_HOURS', () => {
  it('runs Sun 12a → Mon–Fri → Sat 11p', () => {
    expect(WEEK_HOURS.length).toBe(72)
    expect([WEEK_HOURS[0], WEEK_HOURS[3], WEEK_HOURS[23], WEEK_HOURS[24], WEEK_HOURS[47], WEEK_HOURS[48], WEEK_HOURS[71]]).toEqual([
      'Sun 12a', 'Sun 3a', 'Sun 11p', 'Mon–Fri 12a', 'Mon–Fri 11p', 'Sat 12a', 'Sat 11p',
    ])
  })
})

describe('hourTicks', () => {
  const at = (width: number) => { const { idxs, text } = hourTicks(width); return idxs.map((h, j) => `${h}:${text[j]}`).join(' ') }
  it('labels every hour when wide (1052px: the 1480px-window plot)', () => {
    expect(at(1052)).toBe(hours(h => `${h}:${HOUR_LABELS[h]}`).join(' '))
  })
  it('drops "a" / "p" (but not at 12) before dropping ticks', () => {
    expect(at(640)).toBe('0:12a 1:1 2:2 3:3 4:4 5:5 6:6 7:7 8:8 9:9 10:10 11:11 12:12p 13:1 14:2 15:3 16:4 17:5 18:6 19:7 20:8 21:9 22:10 23:11')
  })
  it('thins to every 2nd, 3rd, 6th hour as the plot narrows', () => {
    expect(at(400)).toBe('0:12a 2:2a 4:4a 6:6a 8:8a 10:10a 12:12p 14:2p 16:4p 18:6p 20:8p 22:10p')
    expect(at(300)).toBe('0:12a 3:3a 6:6a 9:9a 12:12p 15:3p 18:6p 21:9p')
    expect(at(150)).toBe('0:12a 6:6a 12:12p 18:6p')
  })
  it('falls back to the sparsest, shortest ticks', () => {
    expect(at(100)).toBe('0:12a 6:6 12:12p 18:6')
  })
})

describe('weekTicks', () => {
  const at = (width: number) => { const { idxs, text } = weekTicks(width); return idxs.map((i, j) => `${WEEK_HOURS[i]}:${text[j]}`).join(', ') }
  it('labels segments at midnight and hours every 6h between, when wide', () => {
    expect(at(1052)).toBe([
      'Sun 12a:Sun', 'Sun 6a:6a', 'Sun 12p:12p', 'Sun 6p:6p',
      'Mon–Fri 12a:Mon–Fri', 'Mon–Fri 6a:6a', 'Mon–Fri 12p:12p', 'Mon–Fri 6p:6p',
      'Sat 12a:Sat', 'Sat 6a:6a', 'Sat 12p:12p', 'Sat 6p:6p',
    ].join(', '))
  })
  it('thins to noons, then segments only, as the plot narrows', () => {
    expect(at(300)).toBe('Sun 12a:Sun, Sun 12p:12p, Mon–Fri 12a:Mon–Fri, Mon–Fri 12p:12p, Sat 12a:Sat, Sat 12p:12p')
    expect(at(150)).toBe('Sun 12a:Sun, Mon–Fri 12a:Mon–Fri, Sat 12a:Sat')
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
