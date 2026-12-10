// El sonograma: un parkour sobre el vacío donde cada salto es una nota. Hay filas de tres plataformas a
// distintas alturas. Tú eliges tu forma (Q o el botón): la forma da el timbre (cuadrado, círculo,
// triángulo) y la altura de la plataforma el tono (abajo grave, arriba agudo). La pista dice, en cada
// fila, qué altura pisar y con qué forma; lo que suena queda dibujado en el sonograma (Sonograma.tsx).
// Al final, un portal lleva al pasillo. La pista es siempre la misma (course). Las medidas son las mismas
// en el GLSL (scenes/sonograma.ts) y en floor().

import { unlockFeat } from "../useVisited"

export const SHAPES = ["cuadrado", "círculo", "triángulo"] as const
export const SHAPE_COLOR = ["#59e6ff", "#ff6fc4", "#ffbe4d"] // cian, rosa, ámbar: lo mismo en el shader
export const TIER_Y = [0.25, 0.5, 0.75, 1.0, 1.25] // la altura de cada escalón de tono

// Medidas (metros). Las filas van hacia -z desde la puerta
export const ROWS = 8
export const ROW0 = -3 // z de la primera fila
export const GAP = 2.2 // de una fila a la siguiente
export const LANE = 1.8 // de un carril al siguiente
export const PAD = 0.62 // medio lado de cada plataforma
export const START = { x: 3, z0: -1.8, z1: 2.6 } // la losa de la entrada (piso en 0)
export const END = { x: 3, z0: -24, z1: -20.2, y: 0.6 } // la losa del final, con el portal
export const PORTAL: [number, number] = [0, -23]
export const ABYSS = -8 // el fondo del vacío
export const FALL_Y = -2.5 // más abajo que esto ya no hay vuelta: de nuevo a la entrada
// El salto: como forma se salta más alto. Con 1.45 m, para subir de la losa de la entrada al escalón más
// alto (1.25 m, la primera nota de la pista) había que despegar en una franja de 1 m: casi imposible
export const JUMP_H = 1.75
export const GRAVITY = 14 // m/s²
export const COYOTE_MS = 120 // todavía se puede saltar un instante después de pisar el borde
export const BUFFER_MS = 150 // y apretar justo antes de aterrizar también cuenta

// Cada fila: la altura (escalón) de los tres carriles, y la nota de la pista: qué carril y con qué forma
export type Row = { tiers: number[]; lane: number; shape: number }

// La pista, siempre la misma: una frase en hiyaz de re (escalones 0..4 = re, mi bemol, fa sostenido, sol, la),
// la, sol, fa#, mi bemol, fa#, sol, fa#, re: baja hasta el medio tono y vuelve a la tónica. Las formas le dan
// el carácter: el círculo canta (bansuri, voz), el triángulo puntea (oud) y el cuadrado sostiene (armonio).
// Tres escalones distintos por fila (cualquier salto sube a lo más 1 m) y la pista nunca cruza dos carriles
// de una fila a la siguiente (de punta a punta, en diagonal, son 4 m: casi no se llega)
const course: Row[] = [
  { tiers: [1, 4, 2], lane: 1, shape: 1 }, // la
  { tiers: [3, 0, 4], lane: 0, shape: 2 }, // sol
  { tiers: [4, 2, 0], lane: 1, shape: 2 }, // fa#
  { tiers: [0, 3, 1], lane: 2, shape: 1 }, // mi bemol
  { tiers: [4, 0, 2], lane: 2, shape: 0 }, // fa#
  { tiers: [1, 3, 4], lane: 1, shape: 2 }, // sol
  { tiers: [2, 4, 1], lane: 0, shape: 1 }, // fa#
  { tiers: [3, 0, 2], lane: 1, shape: 1 }, // re
]
export const parkourCourse = () => course
// Las alturas de las filas para el shader: un número por fila (izquierda * 25 + centro * 5 + derecha)
export const courseCodes = () => course.map((c) => c.tiers[0] * 25 + c.tiers[1] * 5 + c.tiers[2])

// La plataforma que hay en (x, z), si hay
export const padAt = (x: number, z: number) => {
  const r = Math.round((ROW0 - z) / GAP)
  const l = Math.round(x / LANE)
  if (r < 0 || r >= ROWS || Math.abs(l) > 1) return null
  const inside = Math.abs(x - l * LANE) <= PAD && Math.abs(z - (ROW0 - GAP * r)) <= PAD
  const tier = course[r].tiers[l + 1]
  return inside ? { row: r, lane: l + 1, tier, y: TIER_Y[tier] } : null
}
const onStart = (x: number, z: number) => Math.abs(x) <= START.x && z >= START.z0 && z <= START.z1
const onEnd = (x: number, z: number) => Math.abs(x) <= END.x && z >= END.z0 && z <= END.z1
// La altura del piso: la losa, la plataforma o el fondo del vacío
export const floor = (x: number, z: number) => (onStart(x, z) ? 0 : onEnd(x, z) ? END.y : (padAt(x, z)?.y ?? ABYSS))

// --- El juego: lo que sonó en cada fila, la forma que se tiene y la pista ---
export const PARKOUR_EVENT = "ts-sonograma"
export type Mark = { tier: number; shape: number; ok: boolean }
export type ParkourView = { course: Row[]; marks: (Mark | null)[]; shape: number; hint: number; done: boolean; right: number }
type Lit = { row: number; lane: number; shape: number; at: number }

let marks: (Mark | null)[] = course.map(() => null)
let shape = 0 // 0 cuadrado, 1 círculo, 2 triángulo
let hint = -1 // la fila que está sonando en la pista (-1: no suena)
let done = false
let lit: Lit = { row: -1, lane: -1, shape: 0, at: -1e9 }
let timers: ReturnType<typeof setTimeout>[] = []
// Quién hace sonar las notas (sfx.note de Ascii3D: comparte el audio que ya se desbloqueó con el toque)
let voice: ((shape: number, tier: number) => void) | null = null
let chime: (() => void) | null = null
export const setVoice = (v: typeof voice, c: typeof chime) => {
  voice = v
  chime = c
}

const right = () => marks.filter((m) => m?.ok).length
const view = (): ParkourView => ({ course, marks, shape, hint, done, right: right() })
const emit = () => window.dispatchEvent(new CustomEvent<ParkourView>(PARKOUR_EVENT, { detail: view() }))
export const parkourView = view
export const parkourShape = () => shape
// La plataforma que brilla (la que sonó), hace cuánto y de qué color, para el shader
export const parkourLit = (now: number) => [lit.row, lit.lane, (now - lit.at) / 1000, lit.shape] as const

const sound = (row: number, lane: number, s: number) => {
  voice?.(s, course[row].tiers[lane])
  lit = { row, lane, shape: s, at: performance.now() }
}

// Cambiar de forma: la siguiente (o la que se pida)
export const nextShape = (to?: number) => {
  shape = to ?? (shape + 1) % SHAPES.length
  emit()
}

// La pista: cada nota de la fila que toca, una tras otra
export const playHint = (delay = 0) => {
  timers.forEach(clearTimeout)
  timers = course.map((c, r) =>
    setTimeout(() => {
      hint = r
      sound(r, c.lane, c.shape)
      emit()
    }, delay + r * 520),
  )
  timers.push(setTimeout(() => ((hint = -1), emit()), delay + course.length * 520))
}

// Al entrar: el sonograma en blanco y en cuadrado
export const resetParkour = () => {
  timers.forEach(clearTimeout)
  timers = []
  marks = course.map(() => null)
  shape = 0
  hint = -1
  done = false
  emit()
}

// Se cayó al vacío: de vuelta a la entrada, y el sonograma se borra (el recorrido y la forma siguen)
export const fellParkour = () => {
  marks = course.map(() => null)
  done = false
  emit()
}

// Cayó parado en (x, z): suena la plataforma con la forma que se tiene y queda en el sonograma; en la losa
// del final, el resultado
export const landParkour = (x: number, z: number) => {
  const p = padAt(x, z)
  if (p) {
    sound(p.row, p.lane, shape)
    const c = course[p.row]
    marks = marks.map((m, r) => (r === p.row ? { tier: p.tier, shape, ok: p.lane === c.lane && shape === c.shape } : m))
    emit()
  } else if (onEnd(x, z) && !done) {
    done = true
    if (right() === ROWS) {
      chime?.()
      unlockFeat("sonograma-pista")
    }
    emit()
  }
}
