// El obby: niveles de parkour seguidos sobre el vacío, para jugarlo con los demás de la sala. Entre nivel y nivel hay
// una losa ancha, el punto de control: quien se cae vuelve al último que pisó. Hay una plataforma por fila, las filas
// van hacia -z cada GAP metros, y cada nivel las acomoda con unos números (LEVELS). El shader (scenes/obby.ts) hace la
// misma cuenta que padOf().
//
// Todo el juego es step(): la usan la sala, cuadro a cuadro, y la web (app/api/arcade), que repite los movimientos de una
// carrera para saber cuánto duró. Por eso solo recibe números enteros y no usa nada del navegador

import { BUFFER_MS, GRAVITY, newBody, stepBody, type Body } from "./engine/physics"

export const GAP = 2.4 // de una fila a la siguiente (metros)
export const ROWS = 8 // filas de cada nivel; la primera es su punto de control
// x: cuánto se corren de lado (centro, derecha, centro, izquierda); rise: cuánto sube cada fila; w, d: medio ancho y medio
// fondo; move: van y vienen de lado a lado; hold: ms que aguantan desde que se pisan antes de caerse. Todo se pasa caminando (en el celular no se corre): lo comprueba obby.test.mjs
export const LEVELS = [
  { x: 0, rise: 0, w: 0.9, d: 0.85, move: false, hold: 2500 }, // derecho, para agarrarle el tiempo al salto
  { x: 1.4, rise: 0, w: 0.6, d: 0.7, move: false, hold: 2000 }, // zigzag
  { x: 0.8, rise: 0.7, w: 0.6, d: 0.6, move: false, hold: 2000 }, // escalera
  { x: 1, rise: 0, w: 0.25, d: 1, move: false, hold: 2000 }, // vigas angostas
  { x: 1.2, rise: 0, w: 0.7, d: 0.7, move: true, hold: 3000 }, // móviles
  { x: 1.2, rise: 0.7, w: 0.45, d: 0.45, move: false, hold: 1500 }, // chiquitas y subiendo
]
export const LAST = LEVELS.length * ROWS // la fila de la losa final, con el portal
export const CHECK = { w: 2, d: 1 } // medio ancho y medio fondo de los puntos de control
// La altura donde empieza cada nivel, y al final la de la losa del portal
export const BASE = LEVELS.reduce((ys, l) => [...ys, ys[ys.length - 1] + l.rise * ROWS], [0])
export const PORTAL: [number, number] = [0, -LAST * GAP - 0.85]
const SIDE = [0, 1, 0, -1]
const PERIOD = 5000 // ms de ida y vuelta de las que se mueven
const BACK = 2500 // ms que tarda en volver una que se cayó
export const DROP = 8 // metros: más abajo que esto ya no se dibuja
export const FALLS = 6 // cuántas pisadas se dibujan a la vez (las últimas)
const holdOf = (r: number) => LEVELS[Math.floor(r / ROWS)].hold

// La plataforma de la fila r a la hora clock (ms).
// shortcut: la hora es la de cada aparato; si está corrida, a los demás se los ve un poco fuera de las que se mueven. Si se
// nota, que la mande el servidor de salas en la bienvenida
export const padOf = (r: number, clock: number) => {
  if (r < 0 || r > LAST) return null
  const lv = Math.min(Math.floor(r / ROWS), LEVELS.length - 1)
  const k = r - lv * ROWS
  const l = LEVELS[lv]
  const y = BASE[lv] + l.rise * k
  if (r % ROWS === 0) return { x: 0, y, ...CHECK }
  return { x: l.x * (l.move ? Math.sin(((clock % PERIOD) / PERIOD + k / 4) * 2 * Math.PI) : SIDE[k % 4]), y, w: l.w, d: l.d }
}
const rowAt = (z: number) => Math.round(-z / GAP)
// hit: las plataformas pisadas (fila, hora). Cada quien tumba solo las suyas: si las tumbaran los demás, la web no podría
// repetir la carrera, y cualquiera dañaría la de otro
type Hits = Map<number, number>
const floorAt = (x: number, z: number, clock: number, hit: Hits) => {
  const r = rowAt(z)
  const p = padOf(r, clock)
  if (hit.has(r) && clock - hit.get(r)! >= holdOf(r)) return null // ya se cayó
  return p && Math.abs(x - p.x) <= p.w && Math.abs(z + r * GAP) <= p.d ? p.y : null
}

// --- La simulación ---
const TURN = 4096 // hacia dónde se camina: una vuelta entera
const TOP = 252 // cm por segundo, caminando
const SLOW = 100 // ms: un cuadro más largo que esto mueve lo que este (el reloj sí lo cuenta entero)

// clock: la hora del último cuadro (ms); t0: la del primero
export type Obby = { body: Body; level: number; t0: number; clock: number; hit: Hits }
export const newObby = (t0: number, x: number, z: number, level = 0): Obby => ({ body: { ...newBody(), x, y: BASE[level], z }, level, t0, clock: t0, hit: new Map() })

// Un cuadro de dt ms caminando hacia turn (de TURN) a speed cm/s. jump: 0, o 1 + hace cuántos ms se apretó saltar.
// "fell": se cayó y volvió a su punto de control; "check": llegó a uno nuevo
export const step = (o: Obby, dt: number, turn: number, speed: number, jump: number): "fell" | "check" | null => {
  const b = o.body
  const before = o.clock
  const clock = (o.clock += dt)
  for (const [r, at] of o.hit) if (clock - at >= holdOf(r) + BACK) o.hit.delete(r) // volvió
  // La plataforma se lleva a quien está parado en ella
  const row = rowAt(b.z)
  if (!b.air) b.x += (padOf(row, clock)?.x ?? 0) - (padOf(row, before)?.x ?? 0)
  if (jump) b.pressAt = b.t - (jump - 1)
  const a = (turn / TURN) * 2 * Math.PI
  const v = speed / 100
  const landed = stepBody(b, Math.min(dt, SLOW) / 1000, -Math.sin(a) * v, -Math.cos(a) * v, (x, z) => floorAt(x, z, clock, o.hit) ?? -Infinity)
  if (b.y < BASE[o.level] - 3) {
    // Corrido de lado según la hora, para que varios que caen no queden uno adentro del otro
    o.body = newObby(clock, ((clock % 7) - 3) * 0.4, -o.level * ROWS * GAP, o.level).body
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

// Cuánto duró una carrera (ms), repitiéndola; null si no termina justo en la losa final o trae algo imposible
export const replayObby = (v: { t0?: unknown; x?: unknown; z?: unknown; frames?: unknown }): number | null => {
  const { t0, x, z, frames } = v
  if (!Number.isSafeInteger(t0) || typeof x !== "number" || typeof z !== "number" || typeof frames !== "string") return null
  if (!(Math.abs(x) <= CHECK.w && Math.abs(z) <= CHECK.d) || (t0 as number) < 0) return null
  const o = newObby(t0 as number, x, z)
  let [turn, speed] = [0, 0]
  for (const f of frames.split(",")) {
    if (o.level === LEVELS.length || !/^\d{1,7}(:\d{1,4}:\d{1,3}:\d{1,3})?$/.test(f)) return null
    const [dt, a, s, jump = 0] = f.split(":").map(Number)
    if (a !== undefined) [turn, speed] = [a, s]
    if (dt < 1 || turn >= TURN || speed > TOP || jump > BUFFER_MS + 1) return null
    step(o, dt, turn, speed, jump)
    if (o.clock - o.t0 >= MAX_MS) return null
  }
  return o.level === LEVELS.length ? o.clock - o.t0 : null
}

// --- Lo de quien juega en esta pestaña ---
const KEY = "ts-obby" // el punto de control donde quedó
const save = (level: number) => {
  try {
    localStorage.setItem(KEY, String(level))
  } catch {}
}
let me = newObby(0, 0, 0)
let from = { x: 0, z: 0 } // dónde arrancó la carrera
let frames: string[] | null = [] // sus cuadros; null: se retomó desde un punto de control, así que no lleva tiempo
let last = ""
let result: { ms: number; run: ObbyRun } | null = null

const place = (clock: number, level: number) => {
  const x = Math.random() * 3 - 1.5 // cada quien un poco corrido
  const z = -level * ROWS * GAP + Math.random() * 0.8 - 0.4
  me = newObby(clock, x, z, level)
  from = { x, z }
  frames = level ? null : []
  last = ""
  result = null
}
// Al entrar a la sala: desde el último punto de control que se pisó en este aparato
export const enterObby = (clock: number) => {
  let saved = 0
  try {
    saved = Number(localStorage.getItem(KEY))
  } catch {}
  place(clock, Number.isInteger(saved) && saved > 0 && saved < LEVELS.length ? saved : 0)
}
export const restartObby = () => {
  save(0)
  place(me.clock, 0)
}
export const obbyBody = () => me.body
export const obbyLevel = () => me.level
export const obbyPhase = () => (me.clock % PERIOD) / PERIOD
export const obbyFloor = (x: number, z: number) => floorAt(x, z, me.clock, me.hit)
// Para el shader, por cada plataforma pisada: su fila, cuánto cayó (metros), cuánto se corre al temblar y cuánto le falta (0 a 1)
const falls = new Float32Array(FALLS * 4)
export const obbyFalls = () => {
  falls.fill(-1)
  ;[...me.hit].slice(-FALLS).forEach(([r, at], i) => {
    const ms = me.clock - at
    const k = Math.min(1, ms / holdOf(r))
    const s = Math.max(0, ms - holdOf(r)) / 1000
    falls.set([r, 0.5 * GRAVITY * s * s, k < 1 ? Math.sin(ms * 0.06) * 0.05 * k : 0, k], i * 4)
  })
  return falls
}
// ms: el tiempo de la carrera (null: no lleva)
export const obbyView = () => ({ level: me.level, ms: result ? result.ms : frames?.length ? me.clock - me.t0 : frames && me.level === 0 ? 0 : null, result })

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
  if (frames && me.level < LEVELS.length) {
    const now = `${turn}:${s}`
    frames.push(now === last && !jump ? `${dt}` : `${dt}:${now}:${jump}`)
    last = now
  }
  const e = step(me, dt, turn, s, jump)
  if (e === "fell" && me.level === 0) place(me.clock, 0) // cayó en el primer nivel: carrera nueva
  if (e === "check") {
    const end = me.level === LEVELS.length
    save(end ? 0 : me.level)
    if (end && frames) result = { ms: me.clock - me.t0, run: { t0: me.t0, ...from, frames: frames.join(",") } }
  }
  return e
}
