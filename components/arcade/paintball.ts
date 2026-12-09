import { H, W, type Game, type Input, type Sound } from "./types"

// Paintball, visto desde arriba: una arena con cajas para cubrirse y unos bots que se mueven entre
// ellas y te disparan cuando te ven. Una mancha los saca; a ti, tres. Al sacarlos a todos viene otra
// ronda con uno más. Las manchas quedan pintadas en el piso
type Box = { x: number; y: number; w: number; h: number }
type Ball = { x: number; y: number; vx: number; vy: number; mine: boolean; col: string }
type Bot = { x: number; y: number; tx: number; ty: number; cool: number; col: string }

const BOXES: Box[] = [
  { x: 24, y: 28, w: 14, h: 10 },
  { x: 72, y: 20, w: 16, h: 8 },
  { x: 122, y: 30, w: 12, h: 14 },
  { x: 40, y: 66, w: 10, h: 16 },
  { x: 108, y: 70, w: 18, h: 10 },
  { x: 70, y: 98, w: 20, h: 8 },
  { x: 18, y: 108, w: 12, h: 10 },
  { x: 128, y: 106, w: 12, h: 12 },
]
const R = 3 // el radio de cada jugador
const BALL = 130 // píxeles por segundo
const COLORS = ["#4fe3ff", "#ffd84f", "#9dff5c", "#c78bff"]

const inBox = (x: number, y: number, pad = 0) =>
  x < pad || y < pad || x > W - pad || y > H - pad || BOXES.some((b) => x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad)
// Si se ve de un punto al otro sin cajas en el medio (mirando cada 3 píxeles)
const sees = (ax: number, ay: number, bx: number, by: number) => {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 3)
  for (let i = 1; i < n; i++) if (inBox(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n)) return false
  return true
}
const freeSpot = () => {
  for (;;) {
    const x = 8 + Math.random() * (W - 16)
    const y = 8 + Math.random() * (H * 0.55)
    if (!inBox(x, y, R + 2)) return { x, y }
  }
}

export function createPaintball(sfx: (s: Sound) => void, en: boolean): Game {
  let px = W / 2
  let py = H - 14
  let hits = 0
  let round = 1
  let score = 0
  let over = false
  let cool = 0
  let hurt = 0
  let aimX = 0
  let aimY = -1 // hacia dónde miraste por última vez
  let balls: Ball[] = []
  let splats: { x: number; y: number; r: number; col: string }[] = []
  let bots: Bot[] = []

  const newRound = () => {
    bots = Array.from({ length: Math.min(2 + round, 6) }, (_, i) => {
      const s = freeSpot()
      const t = freeSpot()
      return { ...s, tx: t.x, ty: t.y, cool: 1 + Math.random() * 1.5, col: COLORS[i % COLORS.length] }
    })
    balls = []
  }
  newRound()

  const shoot = (x: number, y: number, dx: number, dy: number, mine: boolean, col: string) => {
    const l = Math.hypot(dx, dy) || 1
    balls.push({ x: x + (dx / l) * (R + 1), y: y + (dy / l) * (R + 1), vx: (dx / l) * BALL, vy: (dy / l) * BALL, mine, col })
  }
  // Moverse sin meterse en las cajas (cada eje por separado: así se resbala por los bordes)
  const move = (x: number, y: number, dx: number, dy: number) => {
    const nx = inBox(x + dx, y, R) ? x : x + dx
    const ny = inBox(nx, y + dy, R) ? y : y + dy
    return [nx, ny]
  }

  const step = (dt: number, inp: Input) => {
    const mx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0)
    const my = (inp.down ? 1 : 0) - (inp.up ? 1 : 0)
    if (mx || my) {
      ;[px, py] = move(px, py, (mx / Math.hypot(mx, my)) * 55 * dt, (my / Math.hypot(mx, my)) * 55 * dt)
      aimX = mx
      aimY = my
    }
    cool -= dt
    hurt = Math.max(0, hurt - dt)
    if (inp.fire && cool <= 0) {
      // Al mouse o al toque; sin eso, al bot más cercano que se vea, o hacia donde caminaste
      const seen = bots.filter((b) => sees(px, py, b.x, b.y)).sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0]
      const [dx, dy] = inp.aim ? [inp.aim.x - px, inp.aim.y - py] : seen ? [seen.x - px, seen.y - py] : [aimX, aimY]
      shoot(px, py, dx, dy, true, "#ff5fb4")
      cool = 0.35
      sfx("shot")
    }

    // Los bots: caminan hacia un punto libre y, si te ven, te disparan (con algo de puntería errada)
    for (const b of bots) {
      const dx = b.tx - b.x
      const dy = b.ty - b.y
      const d = Math.hypot(dx, dy)
      const [nx, ny] = d > 2 ? move(b.x, b.y, (dx / d) * 32 * dt, (dy / d) * 32 * dt) : [b.x, b.y]
      if (d <= 2 || (nx === b.x && ny === b.y)) {
        const t = freeSpot() // llegó o se trabó contra una caja: otro destino
        b.tx = t.x
        b.ty = t.y
      }
      b.x = nx
      b.y = ny
      b.cool -= dt
      if (b.cool <= 0 && sees(b.x, b.y, px, py)) {
        const miss = (Math.random() - 0.5) * 0.5
        const a = Math.atan2(py - b.y, px - b.x) + miss
        shoot(b.x, b.y, Math.cos(a), Math.sin(a), false, b.col)
        b.cool = Math.max(0.7, 1.8 - round * 0.15) + Math.random()
      }
    }

    // Las bolas: se revientan contra una caja, el borde o alguien, y dejan su mancha
    const splat = (b: Ball) => {
      splats.push({ x: b.x, y: b.y, r: 2 + Math.random() * 2, col: b.col })
      if (splats.length > 120) splats.shift()
      b.vx = b.vy = NaN
    }
    for (const b of balls) {
      b.x += b.vx * dt
      b.y += b.vy * dt
      if (inBox(b.x, b.y)) {
        splat(b)
        continue
      }
      if (b.mine) {
        const i = bots.findIndex((o) => Math.hypot(o.x - b.x, o.y - b.y) <= R + 1)
        if (i >= 0) {
          bots.splice(i, 1)
          score += 100
          sfx("hit")
          splat(b)
        }
      } else if (hurt === 0 && Math.hypot(px - b.x, py - b.y) <= R + 1) {
        hits++
        hurt = 1
        sfx(hits >= 3 ? "lose" : "boom")
        splat(b)
      }
    }
    balls = balls.filter((b) => !Number.isNaN(b.vx))
    if (hits >= 3) over = true
    else if (!bots.length) {
      round++
      score += 50
      sfx("win")
      newRound()
    }
  }

  const dot = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 1) g.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1)
  }
  const draw = (g: CanvasRenderingContext2D) => {
    g.fillStyle = "#16201a"
    g.fillRect(0, 0, W, H)
    for (const s of splats) {
      g.fillStyle = s.col
      g.globalAlpha = 0.55
      dot(g, s.x, s.y, s.r)
    }
    g.globalAlpha = 1
    for (const b of BOXES) {
      g.fillStyle = "#6b4a2a"
      g.fillRect(b.x, b.y, b.w, b.h)
      g.fillStyle = "#8a6238"
      g.fillRect(b.x, b.y, b.w, 2)
    }
    for (const b of bots) {
      g.fillStyle = b.col
      dot(g, b.x, b.y, R)
    }
    if (Math.floor(hurt * 10) % 2 === 0) {
      g.fillStyle = "#ff5fb4"
      dot(g, px, py, R)
      g.fillStyle = "#ffffff"
      g.fillRect(Math.round(px), Math.round(py), 1, 1)
    }
    for (const b of balls) {
      g.fillStyle = b.col
      g.fillRect(Math.round(b.x), Math.round(b.y), 2, 2)
    }
  }

  return {
    step,
    draw,
    score: () => score,
    over: () => over,
    status: () => (en ? `round ${round} · hits ${hits}/3 · rivals ${bots.length}` : `ronda ${round} · manchas ${hits}/3 · rivales ${bots.length}`),
  }
}
