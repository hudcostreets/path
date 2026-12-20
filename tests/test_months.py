import pandas as pd
from pandas.testing import assert_frame_equal

from path_data.months import _system_totals

MONTHS = pd.to_datetime(['2019-01-01', '2019-02-01'])


def stations(order: list[int]) -> pd.DataFrame:
    """Three stations × two months; each station's weekday total is 1 in January (10 weekdays) and 2 in February (20)."""
    rows = [
        dict(
            month=MONTHS[i], station=s,
            **{'total weekday': i + 1, 'total weekend': 4, 'total sat': 2, 'total sun': 2, 'total holiday': 0},
            **{'avg weekday': (i + 1) / ((i + 1) * 10), 'avg weekend': 4 / 8, 'avg sat': 2 / 4, 'avg sun': 2 / 4, 'avg holiday': float('nan')},
            weekdays=(i + 1) * 10, weekends=8, sats=4, suns=4, holidays=0,
        )
        for i in range(2)
        for s in ['Hoboken', 'Newport', 'WTC']
    ]
    return pd.DataFrame([rows[k] for k in order])


def test_system_totals():
    mt = _system_totals(stations(list(range(6))))
    expected = pd.DataFrame(
        {
            'total weekday': [3, 6], 'total weekend': [12, 12], 'total sat': [6, 6], 'total sun': [6, 6], 'total holiday': [0, 0],
            # 3 / 10, where summing the stations' averages gives 0.1 + 0.1 + 0.1 = 0.30000000000000004.
            'avg weekday': [0.3, 0.3], 'avg weekend': [1.5, 1.5], 'avg sat': [1.5, 1.5], 'avg sun': [1.5, 1.5], 'avg holiday': [float('nan')] * 2,
            # Per month, not summed over stations.
            'weekdays': [10, 20], 'weekends': [8, 8], 'sats': [4, 4], 'suns': [4, 4], 'holidays': [0, 0],
        },
        index=pd.Index(MONTHS, name='month'),
    )
    assert_frame_equal(mt, expected, check_dtype=False, check_exact=True)


def test_system_totals_independent_of_row_order():
    a = _system_totals(stations([0, 1, 2, 3, 4, 5]))
    b = _system_totals(stations([5, 3, 1, 4, 2, 0]))
    assert_frame_equal(a, b, check_exact=True)
