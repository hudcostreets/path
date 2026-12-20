import { describe, expect, it } from 'vitest'
import { dayIndex, monthIndex, monthLabel, monthTicks, spread, valueTicks } from './timeseries'

describe('monthIndex / dayIndex / monthLabel', () => {
    it('months as numbers, a padded range\'s days as fractions of one', () => {
        expect([monthIndex(new Date(2020, 0, 1)), monthIndex(new Date(2026, 10, 30))]).toEqual([2020 * 12, 2026 * 12 + 10])
        expect([dayIndex('2019-12-17'), dayIndex('2020-01-01')]).toEqual([2019 * 12 + 11 + 16 / 30, 2020 * 12])
        expect([monthLabel(2020 * 12), monthLabel(2026 * 12 + 10)]).toEqual(['Jan 2020', 'Nov 2026'])
    })
})

describe('monthTicks', () => {
    const labels = (lo: string, hi: string, w: number, fmt: 'month' | 'year') =>
        monthTicks(dayIndex(lo), dayIndex(hi), w, 16, fmt).map(t => [t.v, t.label])
    it('every year (or more) that fits, on Januaries', () => {
        expect(labels('2011-12-17', '2026-12-17', 900, 'year')).toEqual(
            Array.from({ length: 15 }, (_, k) => [(2012 + k) * 12, `'${12 + k}`]),
        )
        expect(labels('2019-12-17', '2026-12-17', 900, 'month')).toEqual(
            Array.from({ length: 7 }, (_, k) => [(2020 + k) * 12, `Jan '${20 + k}`]),
        )
        expect(labels('2019-12-17', '2026-12-17', 200, 'month')).toEqual([[2022 * 12, "Jan '22"], [2025 * 12, "Jan '25"]])
        expect(labels('2025-12-17', '2026-12-17', 900, 'month')).toEqual(
            [0, 3, 6, 9].map(m => [2026 * 12 + m, `${['Jan', 'Apr', 'Jul', 'Oct'][m / 3]} '26`]),
        )
    })
})

describe('valueTicks', () => {
    it('SI counts, or percentages every 20%, from 0 past the max', () => {
        expect(valueTicks(113854, false).map(t => t.label)).toEqual(['0', '20k', '40k', '60k', '80k', '100k', '120k'])
        expect(valueTicks(1.407, true)).toEqual([0, 20, 40, 60, 80, 100, 120, 140, 160].map(v => ({ v: v / 100, label: `${v}%` })))
    })
})

describe('spread', () => {
    it('pushes labels apart, keeping them in order and within bounds', () => {
        expect(spread([300, 100, 105], 18, 50, 400)).toEqual([300, 100, 118])
        expect(spread([390, 395], 18, 50, 400)).toEqual([382, 400])
        expect(spread([40, 45], 18, 50, 400)).toEqual([50, 68])
    })
})
