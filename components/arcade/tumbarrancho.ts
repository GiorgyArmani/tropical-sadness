import { H, W, type Game, type Input, type Sound } from "./types"

// Tumbarrancho: un patio en cuadrícula con columnas fijas y cajas que se rompen. Pones un tumbarrancho
// (el cohete de diciembre) y a los dos segundos revienta en cruz: rompe la primera caja que encuentra y
// saca a quien agarre, a ti también. Los rivales caminan, ponen los suyos y huyen de los que van a
// reventar. Sácalos a todos para pasar al siguiente patio
const COLS = 15
const ROWS = 13
const C = 10
const X0 = (W - COLS * C) / 2
const Y0 = (H - ROWS * C) / 2
const FUSE = 2
const BLAST = 0.45
const RANGE = 2
const SPEED = 4.5 // celdas por segundo

type Cell = 0 | 1 | 2 // 0 libre, 1 columna, 2 caja
type Mob = { x: number; y: number; tx: number; ty: number; alive: boolean; col: string; cool: number }
type Bomb = { x: number; y: number; t: number; mine: boolean }
const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

export function createTumbarrancho(sfx: (s: Sound) => void, en: boolean): Game {
  let map: Cell[][] = []
  let me: Mob
  let bots: Mob[] = []
  let bombs: Bomb[] = []
  let fire: { x: number; y: number; t: number }[] = []
  let lives = 3
  let round = 1
  let score = 0
  let over = false
  let hurt = 0
  let prevFire = false

  const solid = (x: number, y: number) => x < 0 || y < 0 || x >= COLS || y >= ROWS || map[y][x] !== 0
  const bombAt = (x: number, y: number) => bombs.some((b) => b.x === x && b.y === y)
  // Las celdas que va a barrer cada cohete (la cruz, hasta la primera columna o caja)
  const cross = (bx: number, by: number) => {
    const out: [number, number][] = [[bx, by]]
    for (const [dx, dy] of DIRS)
      for (let i = 1; i <= RANGE; i++) {
        const x = bx + dx * i
        const y = by + dy * i
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS || map[y][x] === 1) break
        out.push([x, y])
        if (map[y][x] === 2) break
      }
    return out
  }
  const danger = () => {
    const d = new Set<number>()
    for (const b of bombs) for (const [x, y] of cross(b.x, b.y)) d.add(y * COLS + x)
    for (const f of fire) d.add(f.y * COLS + f.x)
    return d
  }
  // La celda segura más cercana a la que se llega caminando (null si no hay)
  const escape = (sx: number, sy: number, d: Set<number>) => {
    const seen = new Set([sy * COLS + sx])
    const q: [number, number, [number, number] | null][] = [[sx, sy, null]]
    while (q.length) {
      const [x, y, first] = q.shift()!
      if (!d.has(y * COLS + x)) return first ?? [x, y]
      for (const [dx, dy] of DIRS) {
        const nx = x + dx
        const ny = y + dy
        if (solid(nx, ny) || bombAt(nx, ny) || seen.has(ny * COLS + nx)) continue
        seen.add(ny * COLS + nx)
        q.push([nx, ny, first ?? [nx, ny]])
      }
    }
    return null
  }

  const newRound = () => {
    map = Array.from({ length: ROWS }, (_, y) =>
      Array.from({ length: COLS }, (_, x): Cell => {
        if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1 || (x % 2 === 0 && y % 2 === 0)) return 1
        const corner = (x <= 2 || x >= COLS - 3) && (y <= 2 || y >= ROWS - 3) // las esquinas quedan libres para arrancar
        return !corner && Math.random() < 0.55 ? 2 : 0
      }),
    )
    me = { x: 1, y: 1, tx: 1, ty: 1, alive: true, col: "#ff5fb4", cool: 0 }
    const spots: [number, number][] = [
      [COLS - 2, ROWS - 2],
      [COLS - 2, 1],
      [1, ROWS - 2],
    ]
    bots = spots.slice(0, Math.min(1 + round, 3)).map(([x, y], i) => ({ x, y, tx: x, ty: y, alive: true, col: ["#4fe3ff", "#ffd84f", "#9dff5c"][i], cool: 1 + i }))
    bombs = []
    fire = []
  }
  newRound()

  // Caminar de celda en celda: x, y van hacia tx, ty; al llegar se puede elegir otra
  const walk = (m: Mob, dt: number, speed: number) => {
    const dx = m.tx - m.x
    const dy = m.ty - m.y
    const d = Math.hypot(dx, dy)
    const s = speed * dt
    if (d <= s) {
      m.x = m.tx
      m.y = m.ty
      return true
    }
    m.x += (dx / d) * s
    m.y += (dy / d) * s
    return false
  }
  const cellOf = (m: Mob): [number, number] => [Math.round(m.x), Math.round(m.y)]
  const canStep = (x: number, y: number) => !solid(x, y) && !bombAt(x, y)

  const step = (dt: number, inp: Input) => {
    hurt = Math.max(0, hurt - dt)
    // Tú: con la flecha apretada, al llegar a una celda sigues a la de al lado
    if (walk(me, dt, SPEED)) {
      const dir: [number, number] = inp.left ? [-1, 0] : inp.right ? [1, 0] : inp.up ? [0, -1] : inp.down ? [0, 1] : [0, 0]
      if ((dir[0] || dir[1]) && canStep(me.x + dir[0], me.y + dir[1])) {
        me.tx = me.x + dir[0]
        me.ty = me.y + dir[1]
      }
    }
    if (inp.fire && !prevFire) {
      const [cx, cy] = cellOf(me)
      if (!bombAt(cx, cy) && bombs.filter((b) => b.mine).length < 2) {
        bombs.push({ x: cx, y: cy, t: FUSE, mine: true })
        sfx("shot")
      }
    }
    prevFire = inp.fire

    // Los rivales: si están en peligro huyen; si no, a veces ponen uno junto a una caja o cerca tuyo
    // (solo si tienen por dónde escapar), y si no, caminan al azar por celdas seguras
    const d = danger()
    for (const b of bots) {
      if (!b.alive) continue
      b.cool -= dt
      if (!walk(b, dt, SPEED * (0.55 + round * 0.05))) continue
      const [bx, by] = [b.x, b.y]
      if (d.has(by * COLS + bx)) {
        const e = escape(bx, by, d)
        if (e) [b.tx, b.ty] = e
        continue
      }
      const nearCrate = DIRS.some(([dx, dy]) => map[by + dy]?.[bx + dx] === 2)
      const nearMe = Math.abs(me.x - bx) + Math.abs(me.y - by) <= 2
      if (b.cool <= 0 && (nearCrate || nearMe) && !bombAt(bx, by)) {
        const trial = new Set(d)
        for (const [x, y] of cross(bx, by)) trial.add(y * COLS + x)
        bombs.push({ x: bx, y: by, t: FUSE, mine: false })
        const e = escape(bx, by, trial)
        if (e) {
          ;[b.tx, b.ty] = e
          b.cool = 2.5 + Math.random() * 2
          continue
        }
        bombs.pop() // sin salida no lo pone
      }
      const opts = DIRS.map(([dx, dy]) => [bx + dx, by + dy] as [number, number]).filter(([x, y]) => canStep(x, y) && !d.has(y * COLS + x))
      if (opts.length) [b.tx, b.ty] = opts[Math.floor(Math.random() * opts.length)]
    }

    // Los cohetes: al cumplirse la mecha revientan en cruz (y hacen reventar a los que alcanzan)
    for (const b of bombs) b.t -= dt
    while (bombs.some((b) => b.t <= 0)) {
      const b = bombs.find((o) => o.t <= 0)!
      bombs = bombs.filter((o) => o !== b)
      for (const [x, y] of cross(b.x, b.y)) {
        fire.push({ x, y, t: BLAST })
        if (map[y][x] === 2) {
          map[y][x] = 0
          if (b.mine) score += 10
        }
        for (const o of bombs) if (o.x === x && o.y === y) o.t = 0
      }
      sfx("boom")
    }
    for (const f of fire) f.t -= dt
    fire = fire.filter((f) => f.t > 0)

    // Quien está en el fuego queda fuera
    const burning = new Set(fire.map((f) => f.y * COLS + f.x))
    for (const b of bots) {
      const [x, y] = cellOf(b)
      if (b.alive && burning.has(y * COLS + x)) {
        b.alive = false
        score += 200
        sfx("hit")
      }
    }
    const [mx, my] = cellOf(me)
    if (hurt === 0 && burning.has(my * COLS + mx)) {
      lives--
      hurt = 2
      sfx(lives > 0 ? "boom" : "lose")
      if (lives <= 0) over = true
    }
    if (!over && !bots.some((b) => b.alive)) {
      round++
      score += 300
      sfx("win")
      newRound()
    }
  }

  const draw = (g: CanvasRenderingContext2D) => {
    g.fillStyle = "#0e1410"
    g.fillRect(0, 0, W, H)
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const px = X0 + x * C
        const py = Y0 + y * C
        if (map[y][x] === 1) {
          g.fillStyle = "#4a4f5c"
          g.fillRect(px, py, C, C)
          g.fillStyle = "#5f6575"
          g.fillRect(px, py, C, 2)
        } else if (map[y][x] === 2) {
          g.fillStyle = "#7a5230"
          g.fillRect(px + 1, py + 1, C - 2, C - 2)
          g.fillStyle = "#9b6a3e"
          g.fillRect(px + 1, py + 4, C - 2, 1)
        } else {
          g.fillStyle = (x + y) % 2 ? "#1a2418" : "#1d281b"
          g.fillRect(px, py, C, C)
        }
      }
    // Los cohetes: rojos con la mecha que parpadea más rápido cuando falta poco
    for (const b of bombs) {
      const px = X0 + b.x * C
      const py = Y0 + b.y * C
      g.fillStyle = "#d8322a"
      g.fillRect(px + 3, py + 3, 4, 6)
      g.fillStyle = Math.floor(b.t * (b.t < 0.7 ? 16 : 6)) % 2 ? "#ffe27a" : "#ffffff"
      g.fillRect(px + 4, py + 1, 2, 2)
    }
    for (const f of fire) {
      g.fillStyle = f.t > BLAST * 0.5 ? "#fff2b0" : "#ff9a3a"
      g.fillRect(X0 + f.x * C + 1, Y0 + f.y * C + 1, C - 2, C - 2)
    }
    const person = (m: Mob) => {
      const px = Math.round(X0 + m.x * C)
      const py = Math.round(Y0 + m.y * C)
      g.fillStyle = m.col
      g.fillRect(px + 3, py + 1, 4, 4)
      g.fillRect(px + 2, py + 5, 6, 4)
    }
    for (const b of bots) if (b.alive) person(b)
    if (Math.floor(hurt * 10) % 2 === 0) person(me)
  }

  return {
    step,
    draw,
    score: () => score,
    over: () => over,
    status: () => (en ? `yard ${round} · lives ${Math.max(lives, 0)}` : `patio ${round} · vidas ${Math.max(lives, 0)}`),
  }
}
