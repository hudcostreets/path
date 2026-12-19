import { describe, expect, it } from 'vitest'
import { parseDvc } from './files-manifest.mjs'

describe('parseDvc', () => {
    it("is the output's repo path, md5 and size", () => {
        const dvc = 'outs:\n- md5: 6a35b65e58d0e083211448d17b4e73a1\n  size: 1711\n  hash: md5\n  path: 2012-day-types.pqt\nmeta:\n  computation:\n    cmd: path-data monthly -y 2012\n'
        expect(parseDvc('data/2012-day-types.pqt.dvc', dvc)).toEqual({
            path: 'data/2012-day-types.pqt',
            md5: '6a35b65e58d0e083211448d17b4e73a1',
            size: 1711,
        })
    })

    it('is null for a stage with no outputs', () => {
        const dvc = 'meta:\n  computation:\n    cmd: path-data publish-static\n    deps:\n      pie-map-24h.gif: f1538bd3fe639665f85c18433976b5c0\n'
        expect(parseDvc('www/public/publish-static.dvc', dvc)).toBe(null)
    })

    it('refuses several outputs, and directories', () => {
        const two = 'outs:\n- md5: 6a35b65e58d0e083211448d17b4e73a1\n  size: 1\n  path: a\n- md5: 6a35b65e58d0e083211448d17b4e73a2\n  size: 2\n  path: b\n'
        expect(() => parseDvc('x.dvc', two)).toThrow('x.dvc: 2 outs, expected 1')
        const dir = 'outs:\n- md5: 6a35b65e58d0e083211448d17b4e73a1.dir\n  size: 1\n  nfiles: 3\n  path: d\n'
        expect(() => parseDvc('d.dvc', dir)).toThrow('d.dvc: md5 6a35b65e58d0e083211448d17b4e73a1.dir (a directory?)')
    })
})
