// El cuerpo de quien salta (el parkour del espectrograma): velocidad de verdad, en metros por segundo, en vez
// de pasos por cuadro. Así el salto es el mismo a 10, 30 o 60 cuadros por segundo, en el piso se arranca y se
// frena en corto, y en el aire se corrige el rumbo: soltar acorta el salto y empujar para atrás lo frena más.
// No usa nada del navegador: se prueba con node (physics.test.mjs)

// El salto: como forma se salta más alto. Con 1.45 m, para subir de la losa de la entrada al escalón más
// alto (1.25 m, la primera nota de la pista) había que despegar en una franja de 1 m: casi imposible
export const JUMP_H = 1.75
export const GRAVITY = 14 // m/s²
export const COYOTE_MS = 120 // todavía se puede saltar un instante después de pisar el borde
export const BUFFER_MS = 150 // y apretar justo antes de aterrizar también cuenta
const ACCEL = 30 // m/s² en el piso, empujando: a paso de caminar en menos de una décima de segundo
const BRAKE = 40 // m/s² en el piso, al soltar: se para en unos 8 cm, sin resbalar del borde
const AIR = 16 // m/s² en el aire, empujando: se corrige el rumbo o se frena; saltar parado y empujando llega casi tan lejos como con carrera
const DRAG = 5 // m/s² en el aire, al soltar: pierde el impulso de a poco, así se cae donde se quiere y no de largo
const SUB = 1 / 120 // el paso más largo de la cuenta (segundos): un cuadro lento se parte en varios

// t: el reloj del cuerpo (ms). pressAt: el apretón de saltar que todavía no se usó. groundAt: la última vez en el piso
export type Body = { x: number; y: number; z: number; vx: number; vy: number; vz: number; air: boolean; t: number; pressAt: number; groundAt: number }
export const newBody = (): Body => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, air: false, t: 0, pressAt: -Infinity, groundAt: -Infinity })

// Avanza dt segundos. wx, wz: la velocidad que se quiere (0, 0 sin empujar). floor: la altura del piso en
// (x, z); lo que queda más alto que los pies es pared. Devuelve true si aterrizó en este tramo
export const stepBody = (b: Body, dt: number, wx: number, wz: number, floor: (x: number, z: number) => number) => {
  let landed = false
  const n = Math.max(1, Math.ceil(dt / SUB))
  const h = dt / n
  const push = wx !== 0 || wz !== 0
  for (let i = 0; i < n; i++) {
    b.t += h * 1000
    const dx = wx - b.vx
    const dz = wz - b.vz
    const d = Math.hypot(dx, dz)
    const rate = b.air ? (push ? AIR : DRAG) : push ? ACCEL : BRAKE
    const k = d > 0 ? Math.min(1, (rate * h) / d) : 0
    b.vx += dx * k
    b.vz += dz * k
    // Contra una pared se resbala por su borde, en x o en z (las plataformas van derechas)
    const open = (x: number, z: number) => floor(x, z) <= b.y + 0.05
    const nx = b.x + b.vx * h
    const nz = b.z + b.vz * h
    if (open(nx, nz)) (b.x = nx), (b.z = nz)
    else if (open(nx, b.z)) b.x = nx
    else if (open(b.x, nz)) b.z = nz
    if (b.t - b.pressAt < BUFFER_MS && (!b.air || b.t - b.groundAt < COYOTE_MS)) {
      b.vy = Math.sqrt(2 * GRAVITY * JUMP_H)
      b.pressAt = b.groundAt = -Infinity // este apretón ya se usó, y no hay otro salto en el aire
    }
    b.y += b.vy * h - 0.5 * GRAVITY * h * h
    b.vy -= GRAVITY * h
    const ground = floor(b.x, b.z)
    if (b.y <= ground) {
      b.y = ground
      b.vy = 0
    }
    // Aterrizó: estaba en el aire y ya no (a menos de 2 cm del piso también cuenta)
    const was = b.air
    b.air = b.y > ground + 0.02
    if (was && !b.air) landed = true
    if (!b.air) b.groundAt = b.t
  }
  return landed
}
