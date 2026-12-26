import { describe, expect, it } from 'vitest'
import type { DisruptionNote } from './plot-notes'
import { computeBaselines, noteExclusions } from './baselines'
import { MONTHLY_COLS, type MetricDayTypeCol } from './dayTypes'
import type { StationData } from './rides-view'

describe('noteExclusions', () => {
  it('expands notes into station × month × day-type cells (across a year boundary)', () => {
    const note: DisruptionNote = {
      id: 'x', code: 'x', x0: '2018-11', x1: '2019-01', title: '', body: '', refs: [],
      stations: ['WTC', 'Exchange Place'], dayTypes: ['sunday', 'holiday'],
    }
    const cells = noteExclusions([note]).map(({ station, month, dayType }) => `${station}|${month}|${dayType}`)
    expect(cells).toEqual([
      'WTC|2018-11|sunday', 'WTC|2018-11|holiday', 'Exchange Place|2018-11|sunday', 'Exchange Place|2018-11|holiday',
      'WTC|2018-12|sunday', 'WTC|2018-12|holiday', 'Exchange Place|2018-12|sunday', 'Exchange Place|2018-12|holiday',
      'WTC|2019-01|sunday', 'WTC|2019-01|holiday', 'Exchange Place|2019-01|sunday', 'Exchange Place|2019-01|holiday',
    ])
  })
})

/** WTC, Jan of each year 2016–2019, with the given weekend avgs (Saturday's and Sunday's the same; weekday
 *  constant). */
function station(weekends: number[]): Map<string, StationData> {
  const years = [2016, 2017, 2018, 2019]
  const zeros = Object.fromEntries(MONTHLY_COLS.map(c => [c, [0, 0, 0, 0]])) as Record<MetricDayTypeCol, number[]>
  return new Map([['WTC', {
    ...zeros,
    months: years.map(y => new Date(y, 0, 1)),
    avg_weekday: [100, 100, 100, 100],
    avg_weekend: weekends,
    avg_saturday: weekends,
    avg_sunday: weekends,
  }]])
}

/** Jan's baselines, with WTC's Saturdays excluded in `months`. */
const jan = (stations: Map<string, StationData>, nYears: number, months: string[]) => {
  const bl = computeBaselines(stations, nYears, months.map(month => ({ station: 'WTC', month, dayType: 'saturday' })))
  const { avg_weekday, avg_weekend, avg_saturday, avg_sunday } = bl.get('WTC')!
  return { weekday: avg_weekday[0], weekend: avg_weekend[0], saturday: avg_saturday[0], sunday: avg_sunday[0] }
}

describe('computeBaselines', () => {
  const stations = station([10, 20, 30, 3])
  const window = (20 + 30 + 3) / 3
  it('averages the window when nothing is excluded', () => {
    expect(jan(stations, 3, [])).toEqual({ weekday: 100, weekend: window, saturday: window, sunday: window })
  })
  it('skips excluded cells, for the columns covering their day type (a Saturday: Saturday\'s and the weekend\'s)', () => {
    expect(jan(stations, 3, ['2019-01'])).toEqual({ weekday: 100, weekend: 25, saturday: 25, sunday: window })
  })
  it('falls back to the latest non-excluded pre-window year', () => {
    expect(jan(stations, 1, ['2019-01'])).toEqual({ weekday: 100, weekend: 30, saturday: 30, sunday: 3 })
    expect(jan(stations, 1, ['2019-01', '2018-01'])).toEqual({ weekday: 100, weekend: 20, saturday: 20, sunday: 3 })
  })
})
