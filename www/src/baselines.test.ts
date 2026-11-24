import { describe, expect, it } from 'vitest'
import type { PlotNote } from './annotations'
import { computeBaselines, noteExclusions } from './baselines'
import type { StationData } from './RidesPlot'

describe('noteExclusions', () => {
  it('expands notes into station × month × day-type cells (across a year boundary)', () => {
    const note: PlotNote = {
      id: 'x', code: 'x', start: '2018-11', end: '2019-01', title: '', body: '', refs: [],
      stations: ['WTC', 'Exchange Place'], dayTypes: ['weekend', 'holiday'],
    }
    const cells = noteExclusions([note]).map(({ station, month, dayType }) => `${station}|${month}|${dayType}`)
    expect(cells).toEqual([
      'WTC|2018-11|weekend', 'WTC|2018-11|holiday', 'Exchange Place|2018-11|weekend', 'Exchange Place|2018-11|holiday',
      'WTC|2018-12|weekend', 'WTC|2018-12|holiday', 'Exchange Place|2018-12|weekend', 'Exchange Place|2018-12|holiday',
      'WTC|2019-01|weekend', 'WTC|2019-01|holiday', 'Exchange Place|2019-01|weekend', 'Exchange Place|2019-01|holiday',
    ])
  })
})

/** WTC, Jan of each year 2016–2019, with the given weekend avgs (weekday constant). */
function station(weekends: number[]): Map<string, StationData> {
  const years = [2016, 2017, 2018, 2019]
  return new Map([['WTC', {
    months: years.map(y => new Date(y, 0, 1)),
    avg_weekday: [100, 100, 100, 100],
    avg_weekend: weekends,
    avg_holiday: [0, 0, 0, 0],
    total_weekday: [0, 0, 0, 0],
    total_weekend: [0, 0, 0, 0],
    total_holiday: [0, 0, 0, 0],
  }]])
}

const jan = (stations: Map<string, StationData>, nYears: number, months: string[]) => {
  const bl = computeBaselines(stations, nYears, months.map(month => ({ station: 'WTC', month, dayType: 'weekend' })))
  const { avg_weekday, avg_weekend } = bl.get('WTC')!
  return { weekday: avg_weekday[0], weekend: avg_weekend[0] }
}

describe('computeBaselines', () => {
  const stations = station([10, 20, 30, 3])
  it('averages the window when nothing is excluded', () => {
    expect(jan(stations, 3, [])).toEqual({ weekday: 100, weekend: (20 + 30 + 3) / 3 })
  })
  it('skips excluded cells, only for their day type', () => {
    expect(jan(stations, 3, ['2019-01'])).toEqual({ weekday: 100, weekend: 25 })
  })
  it('falls back to the latest non-excluded pre-window year', () => {
    expect(jan(stations, 1, ['2019-01'])).toEqual({ weekday: 100, weekend: 30 })
    expect(jan(stations, 1, ['2019-01', '2018-01'])).toEqual({ weekday: 100, weekend: 20 })
  })
})
