// Los fuegos artificiales de la navidad (el regalo de las 00:00, inmailData.ts). No están en el shader: son letras en el
// lienzo de encima, como los nicks, así que no suman compilación. Cada chispa sale de una cuenta (la semilla y el tiempo),
// de modo que por la red solo va quién lo lanzó, hacia dónde y la semilla (net.ts).
// shortcut: van encima de todo, sin quedar detrás de paredes ni cerros; si molesta, compararlos con la profundidad de la foto

import { clamp, hash, type RGB } from "../ascii/math"
import type { V3 } from "./engine/camera"

export const FUEGO_MS = 1500 // entre uno y otro de la misma persona (el servidor deja pasar uno por segundo)
export const FUEGOS_MAX = 6 // los que se dibujan a la vez: a las 00:00 los lanzan todos juntos
export const RISE_MS = 850 // lo que sube antes de abrirse
export const LIFE_MS = 3200
const SPARKS = 44
const COLORS: RGB[] = [
  [255, 215, 70],
  [255, 90, 80],
  [90, 160, 255],
  [110, 255, 140],
  [255, 120, 210],
  [235, 240, 255],
]

export type Fuego = { at: number; from: V3; to: V3; r: number; seed: number }
export type Spark = { pos: V3; ch: string; col: RGB; a: number }

// Sale delante de quien lo lanza (feet, mirando hacia yaw). Al aire libre abre lejos y alto; en una sala, bajo el techo
export const newFuego = (at: number, feet: V3, yaw: number, seed: number, outdoor: boolean): Fuego => {
  const [ahead, up, r] = outdoor ? [12, 6 + hash(seed, 2) * 1.5, 4.2] : [3.8, 2.2, 1.3]
  const a = yaw + (hash(seed, 1) - 0.5) * 0.5
  const go = (d: number, h: number): V3 => [feet[0] - Math.sin(a) * d, feet[1] + h, feet[2] - Math.cos(a) * d]
  return { at, from: go(1.2, 0.8), to: go(ahead, up), r, seed }
}

export const sparksOf = (f: Fuego, now: number): Spark[] => {
  const age = now - f.at
  if (age < 0 || age >= LIFE_MS) return []
  if (age < RISE_MS) {
    // La subida: la punta y su cola, que frena al llegar arriba
    return [0, 1, 2, 3].map((k) => {
      const p = clamp((age - k * 45) / RISE_MS, 0, 1)
      const e = 1 - (1 - p) * (1 - p)
      return { pos: f.from.map((v, i) => v + (f.to[i] - v) * e) as V3, ch: k ? "'" : "*", col: [255, 225, 160], a: 1 - k * 0.25 }
    })
  }
  const t = (age - RISE_MS) / 1000
  const left = (LIFE_MS - age) / (LIFE_MS - RISE_MS)
  const c = Math.floor(hash(f.seed, 3) * COLORS.length)
  const out: Spark[] = []
  for (let k = 0; k < SPARKS; k++) {
    // Repartidas parejo en una esfera (espiral de Fibonacci); la segunda letra es la estela, un instante atrás
    const y = 1 - (2 * k + 1) / SPARKS
    const flat = Math.sqrt(1 - y * y)
    const ang = k * 2.39996 + f.seed
    const col = COLORS[(c + (k % 3 ? 0 : 1)) % COLORS.length]
    for (const lag of [0, 0.1]) {
      const s = Math.max(t - lag, 0)
      const d = f.r * (0.8 + 0.2 * hash(k, f.seed)) * (1 - Math.exp(-3.2 * s))
      const fall = f.r * 0.12 * s * s
      out.push({ pos: [f.to[0] + Math.cos(ang) * flat * d, f.to[1] + y * d - fall, f.to[2] + Math.sin(ang) * flat * d], ch: lag ? "." : left > 0.5 ? "*" : "+", col: t < 0.15 ? [255, 250, 235] : col, a: Math.min(1, left * 2) * (lag ? 0.65 : 1) })
    }
  }
  return out
}
