#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["click"]
# ///
"""Build `src/live/network.json` from PATH's GTFS: stations, the track between adjacent ones, and running times.

The live map places trains on this network (`specs/live-trains.md`). Station codes are `ridepath.json`'s.
"""
import csv
import io
import json
import sys
import zipfile
from collections import Counter, defaultdict
from functools import partial
from math import cos, hypot, radians
from statistics import median

from click import argument, command, option

err = partial(print, file=sys.stderr)

CODES = {
    'Newark': 'NWK',
    'Harrison': 'HAR',
    'Journal Square': 'JSQ',
    'Grove Street': 'GRV',
    'Exchange Place': 'EXP',
    'World Trade Center': 'WTC',
    'Newport': 'NEW',
    'Hoboken': 'HOB',
    'Christopher Street': 'CHR',
    '9th Street': '09S',
    '14th Street': '14S',
    '23rd Street': '23S',
    '33rd Street': '33S',
}

# Adjacent stations on the track, each written from New Jersey toward Manhattan
EDGES = [
    ('NWK', 'HAR'), ('HAR', 'JSQ'), ('JSQ', 'GRV'), ('GRV', 'EXP'), ('EXP', 'WTC'),
    ('GRV', 'NEW'), ('NEW', 'EXP'), ('NEW', 'HOB'), ('NEW', 'CHR'), ('HOB', 'CHR'),
    ('CHR', '09S'), ('09S', '14S'), ('14S', '23S'), ('23S', '33S'),
]

# Lines as `ridepath.json` colors them, stations listed from New Jersey toward Manhattan; `route` is the GTFS `route_id`
LINES = [
    {'id': 'NWK-WTC', 'route': '862', 'name': 'Newark – World Trade Center', 'colors': ['D93A30'], 'stations': ['NWK', 'HAR', 'JSQ', 'GRV', 'EXP', 'WTC']},
    {'id': 'HOB-WTC', 'route': '860', 'name': 'Hoboken – World Trade Center', 'colors': ['65C100'], 'stations': ['HOB', 'NEW', 'EXP', 'WTC']},
    {'id': 'JSQ-33S', 'route': '861', 'name': 'Journal Square – 33rd Street', 'colors': ['FF9900'], 'stations': ['JSQ', 'GRV', 'NEW', 'CHR', '09S', '14S', '23S', '33S']},
    {'id': 'HOB-33S', 'route': '859', 'name': 'Hoboken – 33rd Street', 'colors': ['4D92FB'], 'stations': ['HOB', 'CHR', '09S', '14S', '23S', '33S']},
    {'id': 'JSQ-HOB-33S', 'route': '1024', 'name': 'Journal Square – 33rd Street via Hoboken', 'colors': ['FF9900', '4D92FB'], 'stations': ['JSQ', 'GRV', 'NEW', 'HOB', 'CHR', '09S', '14S', '23S', '33S']},
    {'id': 'WTC-33S', 'route': '77285', 'name': 'World Trade Center – 33rd Street', 'colors': ['65C100'], 'stations': ['WTC', 'EXP', 'NEW', 'CHR', '09S', '14S', '23S', '33S']},
    {'id': 'NWK-HAR', 'route': '74320', 'name': 'Newark – Harrison shuttle', 'colors': ['8C3C96'], 'stations': ['NWK', 'HAR']},
]


def secs(t: str) -> int:
    h, m, s = map(int, t.split(':'))
    return h * 3600 + m * 60 + s


@command
@option('-o', '--out', default='src/live/network.json', help='Output path')
@argument('gtfs_zip')
def main(out: str, gtfs_zip: str):
    """Build the live map's network from PATH's GTFS zip (e.g. Trillium's `path-nj-us.zip`)."""
    with zipfile.ZipFile(gtfs_zip) as z:
        read = lambda name: list(csv.DictReader(io.TextIOWrapper(z.open(name), encoding='utf-8-sig')))
        stops = {s['stop_id']: s for s in read('stops.txt')}
        trips = {t['trip_id']: t for t in read('trips.txt')}
        stop_times = read('stop_times.txt')
        shape_rows = read('shapes.txt')
        feed_info = read('feed_info.txt')[0]

    def code(stop_id: str) -> str:
        s = stops[stop_id]
        return CODES[stops[s['parent_station'] or stop_id]['stop_name']]

    stations = {
        CODES[s['stop_name']]: {'name': s['stop_name'], 'lon': round(float(s['stop_lon']), 5), 'lat': round(float(s['stop_lat']), 5)}
        for s in stops.values() if s['location_type'] == '1'
    }

    # Running times between adjacent stations, by line: median over the line's trips that stop at both
    by_trip = defaultdict(list)
    for r in stop_times:
        by_trip[r['trip_id']].append(r)
    edges = set(EDGES) | {(b, a) for a, b in EDGES}
    times = defaultdict(list)
    for trip_id, rows in by_trip.items():
        rows.sort(key=lambda r: int(r['stop_sequence']))
        for a, b in zip(rows, rows[1:]):
            key = (code(a['stop_id']), code(b['stop_id']))
            if key in edges:
                t = secs(b['arrival_time']) - secs(a['departure_time'])
                times[trips[trip_id]['route_id'], *key].append(t)
                times[None, *key].append(t)

    def run(route: str, a: str, b: str) -> float:
        """The line's own median, else that of every line between `a` and `b`"""
        ts = times.get((route, a, b)) or times.get((None, a, b))
        if not ts:
            raise ValueError(f'No trips run from {a} to {b}')
        return median(ts)

    lines = [
        {
            **{k: v for k, v in line.items() if k != 'route'},
            'secs': [
                [run(line['route'], a, b) for a, b in zip(line['stations'], line['stations'][1:])],
                [run(line['route'], b, a) for a, b in zip(line['stations'], line['stations'][1:])],
            ],
        }
        for line in LINES
    ]

    # Track between adjacent stations: the stretch of the most-used shape that passes both
    shapes = defaultdict(list)
    for r in shape_rows:
        shapes[r['shape_id']].append((int(r['shape_pt_sequence']), float(r['shape_pt_lon']), float(r['shape_pt_lat'])))
    shapes = {k: [(lon, lat) for _, lon, lat in sorted(v)] for k, v in shapes.items()}
    uses = Counter(t['shape_id'] for t in trips.values())
    kx = cos(radians(40.73)) * 111_320
    dist = lambda p, q: hypot((p[0] - q[0]) * kx, (p[1] - q[1]) * 111_320)

    def nearest(pts, s):
        i = min(range(len(pts)), key=lambda i: dist(pts[i], s))
        return i, dist(pts[i], s)

    def track(a: str, b: str) -> list[list[float]]:
        sa, sb = [(stations[c]['lon'], stations[c]['lat']) for c in (a, b)]
        others = [(st['lon'], st['lat']) for c, st in stations.items() if c not in (a, b)]
        for shape_id, _ in uses.most_common():
            pts = shapes[shape_id]
            (ia, da), (ib, db) = nearest(pts, sa), nearest(pts, sb)
            if da > 200 or db > 200 or ia == ib:
                continue
            seg = pts[ia:ib + 1] if ia < ib else pts[ib:ia + 1][::-1]
            # Not a shape that runs past a third station in between (an express or a detour)
            if any(dist(p, o) < 100 for p in seg[1:-1] for o in others):
                continue
            seg = [sa, *seg[1:-1], sb]
            return [[round(lon, 5), round(lat, 5)] for lon, lat in seg]
        raise ValueError(f'No shape passes {a} and {b}')

    network = {
        'source': f"{feed_info['feed_publisher_name']} GTFS `{feed_info['feed_id']}`, {feed_info['feed_version']}",
        'stations': dict(sorted(stations.items(), key=lambda kv: list(CODES.values()).index(kv[0]))),
        'edges': [
            {'from': a, 'to': b, 'track': track(a, b)}
            for a, b in EDGES
        ],
        'lines': lines,
    }
    with open(out, 'w') as f:
        json.dump(network, f, indent=1)
        f.write('\n')
    err(f'Wrote {out}: {len(stations)} stations, {len(EDGES)} edges, {sum(len(e["track"]) for e in network["edges"])} track points')


if __name__ == '__main__':
    main()
