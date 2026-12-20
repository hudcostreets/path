/** `/api/dvx?path=` (`worker/files.ts`'s `dvxInfo`): a DVX-tracked file's `.dvc` and versions, for its `.dvc` page in
 *  the `/files` browser. */
export interface DvxCommit {
  sha: string
  /** ISO 8601, with offset. */
  date: string
  subject: string
}

export interface DvxInfo {
  path: string
  size: number
  /** Committed to git itself (`meta.git_tracked`), not the DVX cache. */
  git: boolean
  /** GitHub `owner/name`. */
  repo: string
  /** The `.dvc`'s text. */
  dvc: string
  /** Newest first: the commits that changed its bytes, each with the bytes it introduced; `missing` when those bytes
   *  aren't in the DVX cache (never pushed), so the version can't be opened. */
  versions: (DvxCommit & { md5: string, size: number, missing?: true })[]
  /** Set when the `.dvc` has an uncommitted change: the version it describes, which no commit holds yet. */
  uncommitted?: { md5: string, size: number }
}

/** `@<commit>/`, the prefix of a key in the tree as of a commit (`/files/@<commit>/…`). */
export const AT = /^@[0-9a-f]{7,40}\//

/** A key's path in the current tree: `@1a2b3c4/data/2024.pqt` → `data/2024.pqt`. */
export const currentPath = (key: string) => key.replace(AT, '')
