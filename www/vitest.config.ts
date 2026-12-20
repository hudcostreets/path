import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // `e2e/*.spec.ts` is Playwright's; vitest would pick them up otherwise.
    include: ['src/**/*.test.ts', 'worker/**/*.test.ts', 'scripts/**/*.test.mjs'],
    // Through Vite's resolver: `pltly`'s dist imports its modules without extensions, which Node's ESM loader rejects
    // (`yearColor`'s `pltly/plotly`).
    server: { deps: { inline: ['pltly'] } },
  },
})
