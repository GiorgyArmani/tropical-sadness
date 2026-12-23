// El obby: niveles de parkour seguidos sobre el vacío, distintos cada día (courseOf) y cada vez más difíciles, para jugarlo con los demás de la sala. Entre nivel y nivel hay
// una losa ancha, el punto de control: quien se cae vuelve al último que pisó. Hay una plataforma por fila, las filas
// van hacia -z cada GAP metros, y cada nivel las acomoda con unos números (Level). El shader (scenes/obby.ts) hace la
// misma cuenta que padOf().
//
// Todo el juego es step(): la usan la sala, cuadro a cuadro, y la web (app/api/arcade), que repite los movimientos de una
// carrera para saber cuánto duró. Por eso solo recibe números enteros y no usa nada del navegador

import { BUFFER_MS, GRAVITY, newBody, stepBody, type Body } from "./engine/physics"

export const GAP = 2.4 // de una fila a la siguiente (metros)
export const ROWS = 8 // filas de cada nivel; la primera es su punto de control
export const LEVELS = 6 // cuántos niveles por día
// x: cuánto se corren de lado (centro, un lado, centro, el otro; negativo empieza por la izquierda); rise: cuánto sube (o
// baja) cada fila; w, d: medio ancho y medio fondo; move: van y vienen de lado a lado; hold: ms que aguantan desde que se
// pisan antes de caerse; room: qué sala tiene de fondo (OBBY_ROOMS)
export type Level = { x: number; rise: number; w: number; d: number; move: boolean; hold: number; room: number }
// base: la altura donde empieza cada nivel, y al final la de la losa del portal; low: lo más bajo
export type Course = { day: number; levels: Level[]; base: number[]; low: number }
// Las salas que prestan su fondo, en el orden del shader (scenes/obby.ts)
export const OBBY_ROOMS = ["isla", "cementerio", "orilla", "cresta", "desierto", "valle", "torre", "navidad"]

// Los tipos de nivel: desde qué nivel pueden salir y, para cada medida, de cuánto (fácil) a cuánto (difícil). Todo se pasa
// caminando (en el celular no se corre): obby.test.mjs juega el recorrido de cada día de un año entero
type Kind = { from: number; x: [number, number]; rise: [number, number]; w: [number, number]; d: [number, number]; hold: [number, number]; move?: boolean }
const KINDS: Kind[] = [
  { from: 0, x: [0, 0.4], rise: [0, 0.2], w: [0.95, 0.6], d: [0.9, 0.65], hold: [2600, 1300] }, // derecho
  { from: 0, x: [1, 1.5], rise: [0, 0.2], w: [0.8, 0.5], d: [0.8, 0.6], hold: [2500, 1400] }, // zigzag
  { from: 0, x: [0.5, 1.2], rise: [-0.3, -0.8], w: [0.8, 0.5], d: [0.75, 0.5], hold: [2500, 1400] }, // bajada
  { from: 1, x: [0.5, 1], rise: [0.4, 0.8], w: [0.7, 0.5], d: [0.7, 0.55], hold: [2400, 1500] }, // escalera
  { from: 1, x: [0.7, 1.1], rise: [0, 0.2], w: [0.35, 0.22], d: [1, 0.95], hold: [2400, 1700] }, // vigas angostas
  { from: 2, x: [0.8, 1.3], rise: [0, 0.3], w: [0.8, 0.6], d: [0.8, 0.65], hold: [3200, 2600], move: true }, // móviles
  { from: 2, x: [0.6, 1.1], rise: [0, 0.3], w: [0.9, 0.7], d: [0.85, 0.75], hold: [1300, 1000] }, // de vidrio: grandes, pero casi no aguantan
  { from: 3, x: [0.8, 1.2], rise: [0.3, 0.7], w: [0.5, 0.42], d: [0.5, 0.45], hold: [1900, 1400] }, // chiquitas y subiendo
]

// Azar que siempre sale igual con la misma semilla, en cualquier navegador y en el servidor (mulberry32)
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
// El día de una hora (ms), que cambia a la medianoche de Venezuela (UTC-4, sin horario de verano)
export const dayOf = (ms: number) => Math.floor((ms - 4 * 3600000) / 86400000)

const makeCourse = (day: number): Course => {
  const rnd = random(day)
  const pick = <T>(from: T[]) => from.splice(Math.floor(rnd() * from.length), 1)[0]
  const rooms = OBBY_ROOMS.map((_, i) => i)
  const kinds = [...KINDS]
  const levels: Level[] = []
  for (let i = 0; i < LEVELS; i++) {
    // Sin repetir tipo en el día, y de los últimos niveles se apartan los que solo existen ahí
    const kind = pick(kinds.filter((k) => k.from <= i))
    kinds.splice(kinds.indexOf(kind), 1)
    // Cada nivel más difícil que el anterior: la dificultad avanza con i, y el azar la mueve solo dentro de su tramo
    const at = ([a, b]: [number, number]) => Math.round((a + ((b - a) * (i + rnd())) / LEVELS) * 100) / 100
    const x = at(kind.x)
    levels.push({ x: rnd() < 0.5 ? -x : x, rise: at(kind.rise), w: at(kind.w), d: at(kind.d), hold: Math.round(at(kind.hold)), move: !!kind.move, room: pick(rooms) })
  }
  const base = levels.reduce((ys, l) => [...ys, ys[ys.length - 1] + l.rise * ROWS], [0])
  return { day, levels, base, low: Math.min(...base) }
}
let made: Course | null = null
export const courseOf = (day: number) => (made?.day === day ? made : (made = makeCourse(day)))

export const LAST = LEVELS * ROWS // la fila de la losa final, con el portal
export const CHECK = { w: 2, d: 1 } // medio ancho y medio fondo de los puntos de control
export const PORTAL: [number, number] = [0, -LAST * GAP - 0.85]
const SIDE = [0, 1, 0, -1]
const PERIOD = 5000 // ms de ida y vuelta de las que se mueven
const BACK = 2500 // ms que tarda en volver una que se cayó
export const DROP = 8 // metros: más abajo que esto ya no se dibuja
export const FALLS = 6 // cuántas pisadas se dibujan a la vez (las últimas)
const holdOf = (c: Course, r: number) => c.levels[Math.floor(r / ROWS)].hold

// La plataforma de la fila r a la hora clock (ms).
// shortcut: la hora es la de cada aparato; si está corrida, a los demás se los ve un poco fuera de las que se mueven. Si se
// nota, que la mande el servidor de salas en la bienvenida
export const padOf = (c: Course, r: number, clock: number) => {
  if (r < 0 || r > LAST) return null
  const lv = Math.min(Math.floor(r / ROWS), LEVELS - 1)
  const k = r - lv * ROWS
  const l = c.levels[lv]
  const y = c.base[lv] + l.rise * k
  if (r % ROWS === 0) return { x: 0, y, ...CHECK }
  return { x: l.x * (l.move ? Math.sin(((clock % PERIOD) / PERIOD + k / 4) * 2 * Math.PI) : SIDE[k % 4]), y, w: l.w, d: l.d }
}
const rowAt = (z: number) => Math.round(-z / GAP)
// hit: las plataformas pisadas (fila, hora). Cada quien tumba solo las suyas: si las tumbaran los demás, la web no podría
// repetir la carrera, y cualquiera dañaría la de otro
type Hits = Map<number, number>
const floorAt = (c: Course, x: number, z: number, clock: number, hit: Hits) => {
  const r = rowAt(z)
  const p = padOf(c, r, clock)
  if (hit.has(r) && clock - hit.get(r)! >= holdOf(c, r)) return null // ya se cayó
  return p && Math.abs(x - p.x) <= p.w && Math.abs(z + r * GAP) <= p.d ? p.y : null
}

// --- La simulación ---
const TURN = 4096 // hacia dónde se camina: una vuelta entera
const TOP = 252 // cm por segundo, caminando
const SLOW = 100 // ms: un cuadro más largo que esto mueve lo que este (el reloj sí lo cuenta entero)

// clock: la hora del último cuadro (ms); t0: la del primero
export type Obby = { body: Body; course: Course; level: number; t0: number; clock: number; hit: Hits }
export const newObby = (t0: number, x: number, z: number, level = 0): Obby => {
  const course = courseOf(dayOf(t0)) // quien juega a medianoche termina el recorrido con el que empezó
  return { body: { ...newBody(), x, y: course.base[level], z }, course, level, t0, clock: t0, hit: new Map() }
}

// Un cuadro de dt ms caminando hacia turn (de TURN) a speed cm/s. jump: 0, o 1 + hace cuántos ms se apretó saltar.
// "fell": se cayó y volvió a su punto de control; "check": llegó a uno nuevo
export const step = (o: Obby, dt: number, turn: number, speed: number, jump: number): "fell" | "check" | null => {
  const { body: b, course: c } = o
  const before = o.clock
  const clock = (o.clock += dt)
  for (const [r, at] of o.hit) if (clock - at >= holdOf(c, r) + BACK) o.hit.delete(r) // volvió
  // La plataforma se lleva a quien está parado en ella
  const row = rowAt(b.z)
  if (!b.air) b.x += (padOf(c, row, clock)?.x ?? 0) - (padOf(c, row, before)?.x ?? 0)
  if (jump) b.pressAt = b.t - (jump - 1)
  const a = (turn / TURN) * 2 * Math.PI
  const v = speed / 100
  const landed = stepBody(b, Math.min(dt, SLOW) / 1000, -Math.sin(a) * v, -Math.cos(a) * v, (x, z) => floorAt(c, x, z, clock, o.hit) ?? -Infinity)
  if (b.y < Math.min(c.base[o.level], c.base[o.level + 1] ?? Infinity) - 3) {
    // Corrido de lado según la hora, para que varios que caen no queden uno adentro del otro
    o.body = { ...newBody(), x: ((clock % 7) - 3) * 0.4, y: c.base[o.level], z: -o.level * ROWS * GAP }
    o.hit.clear()
    return "fell"
  }
  const on = rowAt(b.z)
  if (!b.air && on % ROWS && !o.hit.has(on)) o.hit.set(on, clock) // los puntos de control no se caen
  const n = Math.floor(on / ROWS)
  if (!landed || n <= o.level) return null
  o.level = n
  return "check"
}

// --- La carrera, para la tabla de tiempos (supabase/arcade.sql) ---
// frames: los cuadros separados por comas: "dt", o "dt:turn:speed:jump" cuando algo cambió respecto del anterior
export type ObbyRun = { t0: number; x: number; z: number; frames: string }
// La tabla ordena de mayor a menor: un tiempo se guarda como lo que le falta para MAX_MS
const MAX_MS = 9999999
export const timeScore = (ms: number) => MAX_MS - ms

// De qué día fue una carrera y cuánto duró (ms), repitiéndola; null si no termina justo en la losa final o trae algo imposible
export const replayObby = (v: { t0?: unknown; x?: unknown; z?: unknown; frames?: unknown }): { day: number; ms: number } | null => {
  const { t0, x, z, frames } = v
  if (!Number.isSafeInteger(t0) || typeof x !== "number" || typeof z !== "number" || typeof frames !== "string") return null
  if (!(Math.abs(x) <= CHECK.w && Math.abs(z) <= CHECK.d) || (t0 as number) < 0) return null
  const o = newObby(t0 as number, x, z)
  let [turn, speed] = [0, 0]
  for (const f of frames.split(",")) {
    if (o.level === LEVELS || !/^\d{1,7}(:\d{1,4}:\d{1,3}:\d{1,3})?$/.test(f)) return null
    const [dt, a, s, jump = 0] = f.split(":").map(Number)
    if (a !== undefined) [turn, speed] = [a, s]
    if (dt < 1 || turn >= TURN || speed > TOP || jump > BUFFER_MS + 1) return null
    step(o, dt, turn, speed, jump)
    if (o.clock - o.t0 >= MAX_MS) return null
  }
  return o.level === LEVELS ? { day: o.course.day, ms: o.clock - o.t0 } : null
}

// --- Lo de quien juega en esta pestaña ---
const KEY = "ts-obby" // lo de hoy en este aparato: el punto de control donde quedó y su mejor tiempo (ms, 0: ninguno)
type Saved = { day: number; level: number; best: number }
const load = (day: number): Saved => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "")
    if (v?.day === day) return { day, level: Number.isInteger(v.level) && v.level > 0 && v.level < LEVELS ? v.level : 0, best: Number(v.best) || 0 }
  } catch {}
  return { day, level: 0, best: 0 }
}
const save = (level: number, best = load(me.course.day).best) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: me.course.day, level, best }))
  } catch {}
}
let me = newObby(0, 0, 0)
let from = { x: 0, z: 0 } // dónde arrancó la carrera
let frames: string[] | null = [] // sus cuadros; null: se retomó desde un punto de control, así que no lleva tiempo
let last = ""
let bg = { from: 0, to: 0, at: -Infinity } // el fondo: de qué nivel a cuál va cambiando, y desde cuándo
let result: { ms: number; run: ObbyRun } | null = null

const place = (clock: number, level: number) => {
  const x = Math.random() * 3 - 1.5 // cada quien un poco corrido
  const z = -level * ROWS * GAP + Math.random() * 0.8 - 0.4
  me = newObby(clock, x, z, level)
  bg = { from: level, to: level, at: -Infinity }
  from = { x, z }
  frames = level ? null : []
  last = ""
  result = null
}
// Al entrar a la sala: desde el último punto de control que se pisó en este aparato
export const enterObby = (clock: number) => {
  place(clock, load(dayOf(clock)).level)
}
export const restartObby = () => {
  save(0)
  place(me.clock, 0)
}
export const obbyCourse = () => me.course
// El fondo: la sala de la que se viene, la del nivel en que se está y cuánto va del cambio (0 a 1)
export const obbyBg = (): [number, number, number] => {
  const room = (n: number) => me.course.levels[Math.min(n, LEVELS - 1)].room
  return [room(bg.from), room(bg.to), Math.min(1, (me.clock - bg.at) / 1500)]
}
export const obbyBody = () => me.body
export const obbyLevel = () => me.level
export const obbyPhase = () => (me.clock % PERIOD) / PERIOD
export const obbyFloor = (x: number, z: number) => floorAt(me.course, x, z, me.clock, me.hit)
// Para el shader, por cada plataforma pisada: su fila, cuánto cayó (metros), cuánto se corre al temblar y cuánto le falta (0 a 1)
const falls = new Float32Array(FALLS * 4)
export const obbyFalls = () => {
  falls.fill(-1)
  ;[...me.hit].slice(-FALLS).forEach(([r, at], i) => {
    const ms = me.clock - at
    const k = Math.min(1, ms / holdOf(me.course, r))
    const s = Math.max(0, ms - holdOf(me.course, r)) / 1000
    falls.set([r, 0.5 * GRAVITY * s * s, k < 1 ? Math.sin(ms * 0.06) * 0.05 * k : 0, k], i * 4)
  })
  return falls
}
// ms: el tiempo de la carrera (null: no lleva)
export const obbyView = () => ({ day: me.course.day, best: load(me.course.day).best, level: me.level, ms: result ? result.ms : frames?.length ? me.clock - me.t0 : frames && me.level === 0 ? 0 : null, result })

// Un cuadro de la sala: la hora, hacia dónde se camina (radianes), a cuántos m/s y el salto (como en step)
export const playObby = (clock: number, angle: number, speed: number, jump: number) => {
  const turn = ((Math.round((angle / (2 * Math.PI)) * TURN) % TURN) + TURN) % TURN
  const s = Math.min(TOP, Math.round(speed * 100))
  const b = me.body
  // Quieto en la primera losa, el reloj no corre: la carrera arranca al moverse
  if (frames && me.level === 0 && rowAt(b.z) === 0 && !b.air && !b.vx && !b.vz && !s && !jump) {
    me = newObby(clock, b.x, b.z)
    from = { x: b.x, z: b.z }
    frames = []
    last = ""
    return null
  }
  const dt = Math.max(1, clock - me.clock)
  if (frames && me.level < LEVELS) {
    const now = `${turn}:${s}`
    frames.push(now === last && !jump ? `${dt}` : `${dt}:${now}:${jump}`)
    last = now
  }
  const e = step(me, dt, turn, s, jump)
  if (e === "fell" && me.level === 0) place(me.clock, 0) // cayó en el primer nivel: carrera nueva
  if (e === "check") {
    const end = me.level === LEVELS
    bg = { from: bg.to, to: me.level, at: me.clock }
    save(end ? 0 : me.level)
    if (end && frames) {
      const ms = me.clock - me.t0
      save(0, Math.min(ms, load(me.course.day).best || Infinity))
      result = { ms, run: { t0: me.t0, ...from, frames: frames.join(",") } }
    }
  }
  return e
}
