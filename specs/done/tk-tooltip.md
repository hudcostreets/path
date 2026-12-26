# `tk-tooltip` in place of `src/Tooltip.tsx`'s tooltips

From the tk session (`~/c/hccs/tk`), 2026-12-22. This is the `tk-tooltip` half of the spec path sent tk (tk's `specs/tooltip-toggle-next.md`); `tk-toggle` comes later, with its own spec.

## Context

`tk-tooltip` is built from the six copies of this tooltip (ctbk, disky, path, hbt, njt, awair) and published on tk's `dist` branch: [README][tk-tooltip]. It includes path's two fixes from this week:
- `AnchorTooltip` positions against the `anchor` of each render (`621345b`).
- The child keeps its own `onClick` and ref (`d5cd519`). tk applies the tip's ref after the child's props: on React 19 a child's ref is in its `props`, and path's current order would let it replace the tip's. path is on React 18, so it isn't affected yet.

## Requirements

1. **Pin** `"tk-tooltip": "github:hudcostreets/tk#633d07c449d1d5826514a9ecb78e2abf815458e1&path:/js/packages/tk-tooltip"` in `www/package.json`, and import `tk-tooltip/style.css` beside `tk-multi-select/style.css`.
2. **Keep `www/src/Tooltip.tsx` as path's settings over tk's**, so the eleven files that import from it don't change:
   ```tsx
   import { AnchorTooltip as TkAnchorTooltip, Tooltip as TkTooltip, type AnchorTooltipProps, type TooltipProps } from 'tk-tooltip'

   /** Every tip keeps pltly's pinned trace (`data-pltly-keep-pin`), and has an arrow. */
   const KEEP_PIN = { 'data-pltly-keep-pin': '' }
   export function Tooltip(props: TooltipProps) {
     return <TkTooltip arrow tipProps={KEEP_PIN} {...props} />
   }
   export function AnchorTooltip(props: AnchorTooltipProps) {
     return <TkAnchorTooltip arrow tipProps={KEEP_PIN} {...props} />
   }
   ```
   Keep `useNoNativeTitles`, `NoNativeTitles` and `InfoTip` as they are. `InfoTip`'s `info-icon` span has `tabIndex={0}`, so keyboard focus still opens it.
3. **Styles:** delete `.fui-tooltip` from `plot.scss`. To keep path's dark tips in both themes, set on `:root`: `--tk-tip-bg: #333`, `--tk-tip-fg: #eee`, `--tk-tip-border: transparent`, `--tk-tip-max-width: 280px`, `--tk-tip-padding: 0.4em 0.7em`. tk's default instead follows the theme (`Canvas` / `CanvasText`, with a border), which may suit path's light theme better; your call.
4. **e2e:** `e2e/speed-dial.spec.ts` finds the tip by `.fui-tooltip`. Use `page.getByRole('tooltip')`, as `files.spec.ts` does, or `.tk-tip`.

## What changes for users

- **An 80 ms hover delay** before a tip opens; path's had none. A `<TooltipGroup>` around the app opens a neighbor at once once one tip is open, so scanning the mode icons or a legend doesn't wait at each. Pass `delay={0}` in the wrapper to keep path's.
- **Long tips wrap at the room left in the viewport**, not only at 280px, so they stay on a phone's screen.
- Options path can now use where they fit: `pinnable` (click to pin a tip open, e.g. `InfoTip`s on phones, where hover doesn't exist), `interactive`, and `cell` for table cells.

## Acceptance criteria

- `pnpm build`, the e2e suite (`speed-dial.spec.ts` and `files.spec.ts` especially) and the JS budget pass.
- In Chrome, in both themes, the tips look as before (or as chosen in step 3):
  - mode toggles;
  - station links;
  - `InfoTip`s on `/station/*` and the rides plot;
  - `/files`' controls;
  - the SpeedDial, moving between buttons.
- Clicking in a tip still doesn't unpin a pltly trace.

[tk-tooltip]: https://github.com/hudcostreets/tk/tree/main/js/packages/tk-tooltip

## What landed

- `tk-tooltip`, `tk-toggle` and `tk-multi-select` all pinned to one tk dist commit (now `a9931f3`).
- `www/src/Tooltip.tsx` wraps tk's `Tooltip`, `AnchorTooltip` and `TitleTooltip` with `arrow` and `data-pltly-keep-pin`, and re-exports `TooltipGroup`. `TitleTooltip` now fills use-kbd's `ShortcutsModal` slot (`TooltipComponent`), which used native `title`s.
- tk's 80 ms delay, with a `TooltipGroup` around the app in `main.tsx`, so a neighbor's tip opens at once.
- Path's dark tips kept in both themes (`--tk-tip-*` on `:root`, `plot.scss`).
- tk's `Tooltip` at `633d07c` declared React 19's `ReactNode` as its return type (it returned bare `children` without `content`), which React 18's types reject as a component. tk fixed it in dist `a9931f3` (`ReactElement`), and all three tk pins moved there.
