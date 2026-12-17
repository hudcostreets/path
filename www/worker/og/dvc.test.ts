import { describe, expect, it } from 'vitest'
import { dvcUrl } from './dvc'

describe('dvcUrl', () => {
    it("is the md5's path in the R2 cache, as `vite-plugin-dvc` builds it", () => {
        const dvc = 'outs:\n- md5: c9686b5f02ff1c76f5ac6fc2d8ff615d\n  size: 449785\n  hash: md5\n  path: hourly.pqt\nmeta:\n  computation:\n    deps:\n      /data/2018-hourly.pqt: 2f9e3129640511b6d4e3264f964fa23e\n'
        expect(dvcUrl(dvc)).toBe('https://data.pa.hccs.dev/.dvc/cache/files/md5/c9/686b5f02ff1c76f5ac6fc2d8ff615d')
        expect(() => dvcUrl('outs: []\n')).toThrow('.dvc: no md5')
    })
})
