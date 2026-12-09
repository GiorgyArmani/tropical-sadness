import { H, W, type Game, type Input, type Sound } from "./types"

// Zamuros: una bandada de zamuros baja en formación, de lado a lado, y deja caer plumas. Abajo, tu
// cañón dispara hacia arriba. Si la bandada llega al piso o te quedas sin vidas, se acaba; si la
// limpias, viene otra más rápida. Los de arriba valen más
const COLS = 8
const ROWS = 4
const GAP_X = 15
const GAP_Y = 11
const PLAYER_Y = H - 12
const FLOOR = H - 18 // si la bandada baja hasta acá, se acabó

// El zamuro en dos cuadros (alas arriba y abajo): 9 x 5, # el cuerpo, o la cabeza pelada
const BIRD = [
  ["#.......#", ".##.o.##.", "..#####..", "...###...", "....#...."],
  [".........", "...#o#...", ".#######.", "#..###..#", "....#...."],
]

export function createZamuros(sfx: (s: Sound) => void, en: boolean): Game {
  let x = W / 2
  let lives = 3
  let wave = 1
  let score = 0
  let over = false
  let cool = 0
  let hurt = 0 // segundos de parpadeo después de un golpe
  let shots: { x: number; y: number }[] = []
  let feathers: { x: number; y: number }[] = []
  let flock: { x: number; y: number; row: number; alive: boolean }[] = []
  let dir = 1
  let flap = 0
  let ox = 0 // la bandada entera se corre en x
  let oy = 0

  const newWave = () => {
    flock = []
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) flock.push({ x: 14 + c * GAP_X, y: 16 + r * GAP_Y, row: r, alive: true })
    ox = 0
    oy = Math.min(wave - 1, 4) * 4 // cada ola arranca un poco más abajo
    dir = 1
    shots = []
    feathers = []
  }
  newWave()

  const step = (dt: number, inp: Input) => {
    x = Math.max(6, Math.min(W - 6, x + ((inp.right ? 1 : 0) - (inp.left ? 1 : 0)) * 80 * dt))
    cool -= dt
    hurt = Math.max(0, hurt - dt)
    if (inp.fire && cool <= 0 && shots.length < 2) {
      shots.push({ x, y: PLAYER_Y - 4 })
      cool = 0.3
      sfx("shot")
    }
    for (const s of shots) s.y -= 160 * dt
    shots = shots.filter((s) => s.y > -4)

    // La bandada: más rápida mientras menos quedan y en cada ola; en el borde baja y da la vuelta
    const alive = flock.filter((b) => b.alive)
    const speed = (8 + (COLS * ROWS - alive.length) * 1.1) * (1 + (wave - 1) * 0.2)
    ox += dir * speed * dt
    flap += dt * (2 + speed / 15)
    const minX = Math.min(...alive.map((b) => b.x)) + ox
    const maxX = Math.max(...alive.map((b) => b.x)) + ox
    if ((dir > 0 && maxX > W - 7) || (dir < 0 && minX < 7)) {
      dir = -dir
      oy += 5
    }
    // Las plumas caen de los de más abajo de cada columna
    if (Math.random() < dt * (0.6 + wave * 0.25) && feathers.length < 3) {
      const b = alive[Math.floor(Math.random() * alive.length)]
      const lowest = alive.filter((o) => o.x === b.x).reduce((a, o) => (o.y > a.y ? o : a), b)
      feathers.push({ x: lowest.x + ox, y: lowest.y + oy + 4 })
    }
    for (const f of feathers) f.y += 55 * dt
    feathers = feathers.filter((f) => f.y < H)

    // Choques: tiro contra zamuro, pluma contra el cañón
    for (const s of shots)
      for (const b of alive)
        if (b.alive && Math.abs(s.x - (b.x + ox)) <= 4.5 && Math.abs(s.y - (b.y + oy)) <= 3) {
          b.alive = false
          s.y = -10
          score += (ROWS - b.row) * 10
          sfx("hit")
        }
    for (const f of feathers)
      if (hurt === 0 && Math.abs(f.x - x) <= 5 && Math.abs(f.y - PLAYER_Y) <= 4) {
        f.y = H + 10
        lives--
        hurt = 1.2
        sfx(lives > 0 ? "boom" : "lose")
      }
    if (lives <= 0) over = true
    else if (alive.some((b) => b.alive && b.y + oy >= FLOOR)) {
      over = true
      sfx("lose")
    } else if (!flock.some((b) => b.alive)) {
      wave++
      sfx("win")
      newWave()
    }
  }

  const draw = (g: CanvasRenderingContext2D) => {
    g.fillStyle = "#05070c"
    g.fillRect(0, 0, W, H)
    // Unas estrellas quietas y la línea del piso
    g.fillStyle = "#2a3350"
    for (let i = 0; i < 30; i++) g.fillRect(Math.floor(((Math.sin(i * 12.9898) * 43758.5) % 1 + 1) % 1 * W), Math.floor(((Math.sin(i * 78.233) * 12345.6) % 1 + 1) % 1 * (H - 30)), 1, 1)
    g.fillStyle = "#3b6b3f"
    g.fillRect(0, PLAYER_Y + 4, W, 1)
    // La bandada
    const frame = BIRD[Math.floor(flap) % 2]
    for (const b of flock) {
      if (!b.alive) continue
      const bx = Math.round(b.x + ox) - 4
      const by = Math.round(b.y + oy) - 2
      frame.forEach((row, ry) =>
        [...row].forEach((c, rx) => {
          if (c === ".") return
          g.fillStyle = c === "o" ? "#ff9a9a" : b.row === 0 ? "#d8e6ff" : "#8fa0c0"
          g.fillRect(bx + rx, by + ry, 1, 1)
        }),
      )
    }
    // Las plumas, los tiros y el cañón (parpadea después de un golpe)
    g.fillStyle = "#e8e0d0"
    for (const f of feathers) g.fillRect(Math.round(f.x), Math.round(f.y), 1, 3)
    g.fillStyle = "#ffffff"
    for (const s of shots) g.fillRect(Math.round(s.x), Math.round(s.y), 1, 3)
    if (Math.floor(hurt * 10) % 2 === 0) {
      g.fillStyle = "#7dff9a"
      const px = Math.round(x)
      g.fillRect(px - 5, PLAYER_Y, 11, 3)
      g.fillRect(px - 2, PLAYER_Y - 2, 5, 2)
      g.fillRect(px, PLAYER_Y - 4, 1, 2)
    }
    // Las vidas que quedan, abajo a la izquierda
    for (let i = 0; i < lives; i++) g.fillRect(4 + i * 8, H - 5, 5, 2)
  }

  return { step, draw, score: () => score, over: () => over, status: () => (en ? `wave ${wave} · lives ${Math.max(lives, 0)}` : `ola ${wave} · vidas ${Math.max(lives, 0)}`) }
}
