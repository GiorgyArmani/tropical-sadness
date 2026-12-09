import { H, W, type Game, type Input, type Sound } from "./types"

// Pinball tropical: una mesa con tres bumpers de coco, dos flippers y el carril del lanzador a la
// derecha. Arriba, tres carriles: al pasar por los tres se encienden y dan un bono. Izquierda y derecha
// mueven cada flipper; el disparo lanza la bola (más fuerte mientras más se aguanta). Tres bolas
const R = 2.5 // el radio de la bola
const G = 150 // gravedad, píxeles por segundo al cuadrado
const MAXV = 300
type V = { x: number; y: number }
type Seg = { a: V; b: V; kick?: number }

// Las paredes (x de 30 a 130): el borde, el techo en ángulo, el carril del lanzador y los embudos de los flippers
const WALLS: Seg[] = [
  { a: { x: 30, y: 150 }, b: { x: 30, y: 24 } },
  { a: { x: 30, y: 24 }, b: { x: 48, y: 6 } },
  { a: { x: 48, y: 6 }, b: { x: 112, y: 6 } },
  { a: { x: 112, y: 6 }, b: { x: 130, y: 24 } },
  { a: { x: 130, y: 24 }, b: { x: 130, y: 150 } },
  { a: { x: 121, y: 150 }, b: { x: 121, y: 44 } }, // la pared del carril del lanzador
  { a: { x: 30, y: 100 }, b: { x: 54, y: 120 } },
  { a: { x: 121, y: 100 }, b: { x: 98, y: 120 } },
  { a: { x: 38, y: 80 }, b: { x: 46, y: 96 }, kick: 70 }, // las gomas de los costados, que empujan
  { a: { x: 113, y: 80 }, b: { x: 105, y: 96 }, kick: 70 },
]
const BUMPERS = [
  { x: 60, y: 42, r: 7 },
  { x: 92, y: 42, r: 7 },
  { x: 76, y: 64, r: 7 },
]
const LANES = [56, 76, 96] // los carriles de arriba (x), en y = 16
// Entre las puntas en reposo queda un hueco de unos 7 px: la bola (5) se cae por ahí si no la golpeas
const FLIP_LEN = 21
const PIVOTS: V[] = [
  { x: 54, y: 120 },
  { x: 98, y: 120 },
]
const REST = 0.5 // radianes hacia abajo en reposo
const UP = -0.45 // arriba

const closest = (p: V, s: Seg) => {
  const dx = s.b.x - s.a.x
  const dy = s.b.y - s.a.y
  const t = Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / (dx * dx + dy * dy)))
  return { x: s.a.x + dx * t, y: s.a.y + dy * t }
}

export function createPinball(sfx: (s: Sound) => void, en: boolean): Game {
  let ball = { x: 125.5, y: 136, vx: 0, vy: 0 }
  let inLane = true // en el lanzador, esperando
  let charge = 0
  let balls = 3
  let score = 0
  let over = false
  const ang = [REST, REST] // el ángulo de cada flipper (0 = horizontal; el derecho va espejado)
  const lit = [false, false, false]
  let glow = [0, 0, 0] // el destello de cada bumper al pegarle

  const tip = (i: number, a: number): V => {
    const s = i === 0 ? 1 : -1
    return { x: PIVOTS[i].x + s * FLIP_LEN * Math.cos(a), y: PIVOTS[i].y + FLIP_LEN * Math.sin(a) }
  }
  // Choque con un segmento que se puede mover (sv: la velocidad de su superficie en el punto)
  const hit = (s: Seg, e: number, sv: (p: V) => V = () => ({ x: 0, y: 0 })) => {
    const c = closest(ball, s)
    const dx = ball.x - c.x
    const dy = ball.y - c.y
    const d = Math.hypot(dx, dy)
    if (d >= R || d === 0) return false
    const nx = dx / d
    const ny = dy / d
    ball.x = c.x + nx * R
    ball.y = c.y + ny * R
    const v = sv(c)
    const vn = (ball.vx - v.x) * nx + (ball.vy - v.y) * ny
    if (vn < 0) {
      ball.vx -= (1 + e) * vn * nx
      ball.vy -= (1 + e) * vn * ny
      if (s.kick) {
        ball.vx += nx * s.kick
        ball.vy += ny * s.kick
        score += 10
        sfx("hit")
      }
    }
    return true
  }

  const step = (dt: number, inp: Input) => {
    glow = glow.map((g) => Math.max(0, g - dt * 4))
    // Los flippers suben rápido y bajan un poco más lento; su velocidad de giro empuja la bola
    const omega = [0, 0]
    for (const i of [0, 1]) {
      const want = (i === 0 ? inp.left : inp.right) ? UP : REST
      const prev = ang[i]
      const sp = want < ang[i] ? 22 : 12
      ang[i] = want < ang[i] ? Math.max(want, ang[i] - sp * dt) : Math.min(want, ang[i] + sp * dt)
      omega[i] = dt > 0 ? (ang[i] - prev) / dt : 0
    }
    if (inLane) {
      // Se carga mientras se aguanta el disparo y sale al soltarlo
      if (inp.fire) charge = Math.min(1, charge + dt * 1.2)
      else if (charge > 0) {
        ball.vy = -(170 + 130 * charge)
        inLane = false
        charge = 0
        sfx("shot")
      }
      return
    }
    // Varios pasos chicos por cuadro: así la bola no atraviesa las paredes
    const N = 6
    const h = dt / N
    for (let k = 0; k < N; k++) {
      ball.vy += G * h
      const sp = Math.hypot(ball.vx, ball.vy)
      if (sp > MAXV) {
        ball.vx *= MAXV / sp
        ball.vy *= MAXV / sp
      }
      ball.x += ball.vx * h
      ball.y += ball.vy * h
      for (const s of WALLS) hit(s, 0.45)
      for (const i of [0, 1]) {
        const s = i === 0 ? 1 : -1
        const p = PIVOTS[i]
        // La velocidad de un punto del flipper: el giro por la distancia al eje (el derecho gira al revés)
        hit({ a: p, b: tip(i, ang[i]) }, 0.3, (c) => ({ x: -s * omega[i] * (c.y - p.y), y: s * omega[i] * (c.x - p.x) }))
      }
      BUMPERS.forEach((b, i) => {
        const dx = ball.x - b.x
        const dy = ball.y - b.y
        const d = Math.hypot(dx, dy)
        if (d < b.r + R && d > 0) {
          const nx = dx / d
          const ny = dy / d
          ball.x = b.x + nx * (b.r + R)
          ball.y = b.y + ny * (b.r + R)
          const vn = ball.vx * nx + ball.vy * ny
          if (vn < 0) {
            ball.vx -= 2 * vn * nx
            ball.vy -= 2 * vn * ny
          }
          ball.vx += nx * 90
          ball.vy += ny * 90
          glow[i] = 1
          score += 100
          sfx("hit")
        }
      })
    }
    // Los carriles de arriba: los tres encendidos dan el bono
    LANES.forEach((x, i) => {
      if (!lit[i] && Math.abs(ball.x - x) < 4 && Math.abs(ball.y - 16) < 4) {
        lit[i] = true
        score += 50
        if (lit.every(Boolean)) {
          score += 1000
          lit.fill(false)
          sfx("win")
        }
      }
    })
    // Si vuelve al carril del lanzador, se queda ahí para lanzarla otra vez
    if (ball.x > 121 && ball.y > 128 && ball.vy > 0) {
      ball = { x: 125.5, y: 136, vx: 0, vy: 0 }
      inLane = true
    }
    // Se fue por abajo
    if (ball.y > H + 6) {
      balls--
      sfx(balls > 0 ? "boom" : "lose")
      if (balls <= 0) over = true
      else {
        ball = { x: 125.5, y: 136, vx: 0, vy: 0 }
        inLane = true
      }
    }
  }

  // Una línea de píxeles (sin suavizado)
  const line = (g: CanvasRenderingContext2D, a: V, b: V, w = 1) => {
    const n = Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)))
    for (let i = 0; i <= n; i++) g.fillRect(Math.round(a.x + ((b.x - a.x) * i) / n - w / 2), Math.round(a.y + ((b.y - a.y) * i) / n - w / 2), w, w)
  }
  const disc = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) g.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1)
  }
  const draw = (g: CanvasRenderingContext2D) => {
    g.fillStyle = "#050a14"
    g.fillRect(0, 0, W, H)
    g.fillStyle = "#0c2030"
    g.fillRect(31, 7, 90, H)
    // Una palmera pintada en la mesa
    g.fillStyle = "#123a2a"
    line(g, { x: 76, y: 108 }, { x: 72, y: 84 }, 2)
    for (const [dx, dy] of [[-12, 4], [12, 4], [-9, -4], [9, -4]]) line(g, { x: 72, y: 84 }, { x: 72 + dx, y: 84 + dy }, 2)
    g.fillStyle = "#7fd8ff"
    for (const s of WALLS) line(g, s.a, s.b, s.kick ? 2 : 1)
    LANES.forEach((x, i) => {
      g.fillStyle = lit[i] ? "#ffd84f" : "#3a4a5a"
      g.fillRect(x - 2, 14, 4, 4)
    })
    BUMPERS.forEach((b, i) => {
      g.fillStyle = glow[i] > 0 ? "#ffffff" : "#ff5fb4"
      disc(g, b.x, b.y, b.r)
      g.fillStyle = "#5a2a1a"
      disc(g, b.x, b.y, b.r - 3)
    })
    g.fillStyle = "#ffd84f"
    for (const i of [0, 1]) line(g, PIVOTS[i], tip(i, ang[i]), 3)
    // La fuerza del lanzador y las bolas que quedan
    g.fillStyle = "#ff9a3a"
    g.fillRect(123, 140 - Math.round(charge * 10), 5, Math.round(charge * 10))
    g.fillStyle = "#ffffff"
    for (let i = 0; i < balls - 1; i++) disc(g, 10, 20 + i * 8, 2)
    if (!over) disc(g, ball.x, ball.y, 2)
  }

  return {
    step,
    draw,
    score: () => score,
    over: () => over,
    status: () => (en ? `balls ${Math.max(balls, 0)}` : `bolas ${Math.max(balls, 0)}`),
  }
}
