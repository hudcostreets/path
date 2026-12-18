/** The banner's "wings": its lines, continued off the logo to the viewport's edges, transit-map style (45° bends with
 *  rounded corners, white station dots). Drawn under the logo, in its viewBox (432 × 144): x < 0 is left of the logo,
 *  x > 432 right of it, y < 0 above it. The header clips them at the viewport's edges. */

const { hypot, min } = Math

const RED = "rgb(81.47583%, 20.057678%, 16.676331%)"
const BLUE = "rgb(26.008606%, 58.648682%, 84.640503%)"
const GREEN = "rgb(24.301147%, 59.521484%, 22.463989%)"
const WIDTH = 9.7
const FAR = 2000

/** Where each of the logo's lines leaves its viewBox (line centers). */
const RED_TOP = 32.35
const RED_MID = 69.95
const BLUE_Y = 107.6
const GREEN_MID = 70.2
const GREEN_LOW = 107.8
const GREEN_UP_X = 110.35
const GREEN_DOWN_X = 360.8

type Pt = [number, number]
type Line = { color: string, pts: Pt[], dots?: Pt[] }

export const WING_VARIANTS = ["straight", "fan", "uptown"] as const
export type WingVariant = typeof WING_VARIANTS[number]

function toward([ax, ay]: Pt, [bx, by]: Pt, r: number): Pt {
  const len = hypot(bx - ax, by - ay)
  const k = min(r, len / 2) / len
  return [ax + (bx - ax) * k, ay + (by - ay) * k]
}

/** A polyline through `pts`, each corner rounded (a quadratic Bézier cutting `r` off both of its segments). */
function rounded(pts: Pt[], r = 12): string {
  const p = (pt: Pt) => `${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`
  let d = `M ${p(pts[0])}`
  for (let i = 1; i < pts.length - 1; i++) {
    d += ` L ${p(toward(pts[i], pts[i - 1], r))} Q ${p(pts[i])} ${p(toward(pts[i], pts[i + 1], r))}`
  }
  return `${d} L ${p(pts[pts.length - 1])}`
}

/** Dots every `step` along a horizontal run at `y`, from `x0` outward (`step` < 0 runs left). */
function dots(y: number, x0: number, step: number, n = 6): Pt[] {
  return Array.from({ length: n }, (_, i) => [x0 + i * step, y])
}

const UP: Line = { color: GREEN, pts: [[GREEN_UP_X, 0], [GREEN_UP_X, -FAR]] }

const LINES: Record<WingVariant, Line[]> = {
  straight: [
    { color: RED, pts: [[0, RED_TOP], [-FAR, RED_TOP]] },
    { color: RED, pts: [[0, RED_MID], [-FAR, RED_MID]] },
    { color: BLUE, pts: [[0, BLUE_Y], [-FAR, BLUE_Y]] },
    { color: GREEN, pts: [[432, GREEN_MID], [FAR, GREEN_MID]] },
    { color: GREEN, pts: [[432, GREEN_LOW], [FAR, GREEN_LOW]] },
    UP,
  ],
  // Outer lines jog 45° away from the middle ones, so each side fans out.
  fan: [
    { color: RED, pts: [[0, RED_TOP], [-28, RED_TOP], [-52, RED_TOP - 24], [-FAR, RED_TOP - 24]], dots: dots(RED_TOP - 24, -95, -62) },
    { color: RED, pts: [[0, RED_MID], [-FAR, RED_MID]], dots: dots(RED_MID, -64, -62) },
    { color: BLUE, pts: [[0, BLUE_Y], [-40, BLUE_Y], [-60, BLUE_Y + 20], [-FAR, BLUE_Y + 20]], dots: dots(BLUE_Y + 20, -110, -62) },
    { color: GREEN, pts: [[432, GREEN_MID], [462, GREEN_MID], [486, GREEN_MID - 24], [FAR, GREEN_MID - 24]], dots: dots(GREEN_MID - 24, 527, 62) },
    { color: GREEN, pts: [[432, GREEN_LOW], [450, GREEN_LOW], [470, GREEN_LOW + 20], [FAR, GREEN_LOW + 20]], dots: dots(GREEN_LOW + 20, 500, 62) },
    UP,
  ],
  // The top red and middle green bend up and leave the page's top, like PATH's uptown (6th Ave.) branch.
  uptown: [
    { color: RED, pts: [[0, RED_TOP], [-36, RED_TOP], [-60, RED_TOP - 24], [-60, -FAR]] },
    { color: RED, pts: [[0, RED_MID], [-FAR, RED_MID]], dots: dots(RED_MID, -40, -62) },
    { color: BLUE, pts: [[0, BLUE_Y], [-40, BLUE_Y], [-60, BLUE_Y + 20], [-FAR, BLUE_Y + 20]], dots: dots(BLUE_Y + 20, -110, -62) },
    { color: GREEN, pts: [[432, GREEN_MID], [470, GREEN_MID], [494, GREEN_MID - 24], [494, -FAR]] },
    { color: GREEN, pts: [[432, GREEN_LOW], [FAR, GREEN_LOW]], dots: dots(GREEN_LOW, 470, 62) },
    UP,
  ],
}

export function BannerWings({ variant }: { variant: WingVariant }) {
  return (
    <svg className="abp-wings" viewBox="0 0 432 144" aria-hidden="true">
      <defs>
        <linearGradient id="abp-wings-fade-down" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={GREEN} stopOpacity={1} />
          <stop offset="100%" stopColor={GREEN} stopOpacity={0} />
        </linearGradient>
      </defs>
      {LINES[variant].map(({ color, pts }, i) => (
        <path key={i} d={rounded(pts)} stroke={color} strokeWidth={WIDTH} fill="none" />
      ))}
      <rect x={GREEN_DOWN_X - WIDTH / 2} y={144} width={WIDTH} height={14.4} fill="url(#abp-wings-fade-down)" />
      {LINES[variant].flatMap(({ dots = [] }, i) => dots.map(([x, y], j) => (
        <circle key={`${i}-${j}`} cx={x} cy={y} r={2.6} fill="white" />
      )))}
    </svg>
  )
}
