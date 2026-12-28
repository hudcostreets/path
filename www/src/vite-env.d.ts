/// <reference types="vite/client" />
/// <reference types="vite-plugin-dvc/client" />

interface ImportMetaEnv {
  /** A Stadia Maps API key for the dev server's map tiles (`src/tiles.ts`); unset in builds. */
  readonly VITE_STADIA_API_KEY?: string
}
