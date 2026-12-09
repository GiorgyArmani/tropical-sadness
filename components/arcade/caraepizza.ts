import { H, W, type Game, type Input, type Sound } from "./types"

// Caraepizza: eres una cara de pizza en un laberinto de monte, de noche, comiéndote las lucecitas del camino. Tres
// ánimas te persiguen, cada una a su manera (una va directo a ti, otra se adelanta a donde vas, otra
// ronda). Las velas de las esquinas las asustan un rato: azules y lentas, ahí te las puedes comer y
// vuelven a su casa. Recoge todas las luces para pasar a la siguiente noche, más rápida
// # pared, . luz, o vela, - la puerta de la casa de las ánimas, G su casa, P donde arrancas,
// _ fuera del laberinto, espacio: camino vacío. Las filas sin pared en los bordes son el túnel
const MAZE = [
  "###################",
  "#o.......#.......o#",
  "#.##.###.#.###.##.#",
  "#.#.............#.#",
  "#.#.##.##-##.##.#.#",
  "#......#GGG#......#",
  "####.#.#####.#.####",
  "____.#.......#.____",
  "####.#.##.##.#.####",
  "    ...........    ",
  "####.##.###.##.####",
  "#.......#.#.......#",
  "#.##.##.#.#.##.##.#",
  "#o.#.....P.....#.o#",
  "##.#.###.#.###.#.##",
  "#........#........#",
  "###################",
]
const COLS = MAZE[0].length
const ROWS = MAZE.length
const C = 8
const X0 = Math.floor((W - COLS * C) / 2)
const Y0 = Math.floor((H - ROWS * C) / 2)
const DIRS: [number, number][] = [
  [0, -1],
  [-1, 0],
  [0, 1],
  [1, 0],
]
const SCARED = 6 // segundos que duran asustadas

type Mob = { cx: number; cy: number; dx: number; dy: number; t: number }
type Spirit = Mob & { state: "home" | "out" | "eyes"; wait: number; col: string; kind: number }

const find = (ch: string) => {
  const out: [number, number][] = []
  MAZE.forEach((row, y) => [...row].forEach((c, x) => c === ch && out.push([x, y])))
  return out
}
const DOOR = find("-")[0]
const HOME = find("G")
const START = find("P")[0]
const wrap = (x: number) => (x + COLS) % COLS

export function createCaraepizza(sfx: (s: Sound) => void, en: boolean): Game {
  let dots = new Set<number>()
  let velas = new Set<number>()
  let me: Mob
  let want: [number, number] = [0, 0]
  let spirits: Spirit[] = []
  let night = 1
  let lives = 3
  let score = 0
  let over = false
  let scared = 0
  let chain = 0 // cuántas se comió con la misma vela (cada una vale el doble)
  let dying = 0 // la pausa después de que te agarran
  let clock = 0

  const wall = (x: number, y: number, door: boolean) => {
    if (y < 0 || y >= ROWS) return true
    const c = MAZE[y][wrap(x)]
    return c === "#" || c === "_" || (c === "-" && !door) || (c === "G" && !door)
  }
  const fill = () => {
    dots = new Set(find(".").map(([x, y]) => y * COLS + x))
    velas = new Set(find("o").map(([x, y]) => y * COLS + x))
  }
  const place = () => {
    me = { cx: START[0], cy: START[1], dx: 0, dy: 0, t: 0 }
    want = [0, 0]
    spirits = ["#9cf0ff", "#ff8ac8", "#ffb347"].map((col, i) => ({ cx: HOME[i][0], cy: HOME[i][1], dx: 0, dy: 0, t: 0, state: "home", wait: 1 + i * 3, col, kind: i }))
    scared = 0
  }
  fill()
  place()

  const pos = (m: Mob) => ({ x: m.cx + m.dx * m.t, y: m.cy + m.dy * m.t })
  // Avanza de celda en celda; al llegar a una, decide (choose) hacia dónde sigue o se para
  const advance = (m: Mob, dist: number, choose: (m: Mob) => [number, number] | null) => {
    if (!m.dx && !m.dy) {
      const d = choose(m)
      if (!d) return
      ;[m.dx, m.dy] = d
    }
    m.t += dist
    while (m.t >= 1) {
      m.cx = wrap(m.cx + m.dx)
      m.cy += m.dy
      m.t -= 1
      onCell(m)
      const d = choose(m)
      if (!d) {
        m.dx = m.dy = 0
        m.t = 0
        return
      }
      ;[m.dx, m.dy] = d
    }
  }
  // Lo que pasa al llegar a una celda: la caraepizza se come lo que hay ahí
  const onCell = (m: Mob) => {
    if (m !== me) return
    const k = m.cy * COLS + m.cx
    if (dots.delete(k)) score += 10
    if (velas.delete(k)) {
      score += 50
      scared = SCARED
      chain = 0
      sfx("win")
      for (const s of spirits) if (s.state === "out") [s.dx, s.dy] = [-s.dx, -s.dy] // se dan la vuelta al asustarse
    }
  }
  const choosePlayer = (m: Mob): [number, number] | null => {
    if ((want[0] || want[1]) && !wall(m.cx + want[0], m.cy + want[1], false)) return want
    if ((m.dx || m.dy) && !wall(m.cx + m.dx, m.cy + m.dy, false)) return [m.dx, m.dy]
    return null
  }
  // Las ánimas: en cada cruce toman el camino que más las acerca a su objetivo (sin dar la vuelta);
  // asustadas, uno al azar
  const target = (s: Spirit): [number, number] => {
    if (s.state === "home") return DOOR
    if (s.state === "eyes") return HOME[1]
    if (s.kind === 0) return [me.cx, me.cy]
    if (s.kind === 1) return [me.cx + me.dx * 4, me.cy + me.dy * 4]
    const far = Math.hypot(s.cx - me.cx, s.cy - me.cy) > 6
    return far ? [me.cx, me.cy] : [0, ROWS] // la tercera se acerca y, ya cerca, se va a su esquina
  }
  const chooseSpirit = (s: Spirit): [number, number] => {
    const door = s.state !== "out"
    if (s.state === "home" && s.cy < DOOR[1]) s.state = "out" // ya salió por la puerta
    if (s.state === "eyes" && HOME.some(([x, y]) => x === s.cx && y === s.cy)) {
      s.state = "home"
      s.wait = 1
    }
    const opts = DIRS.filter(([dx, dy]) => !(dx === -s.dx && dy === -s.dy) && !wall(s.cx + dx, s.cy + dy, door))
    if (!opts.length) return [-s.dx, -s.dy]
    if (scared > 0 && s.state === "out") return opts[Math.floor(Math.random() * opts.length)]
    const [tx, ty] = target(s)
    return opts.reduce((best, d) => (Math.hypot(s.cx + d[0] - tx, s.cy + d[1] - ty) < Math.hypot(s.cx + best[0] - tx, s.cy + best[1] - ty) ? d : best))
  }

  const step = (dt: number, inp: Input) => {
    clock += dt
    if (dying > 0) {
      dying -= dt
      if (dying <= 0) {
        if (lives <= 0) over = true
        else place()
      }
      return
    }
    const w: [number, number] = inp.up ? [0, -1] : inp.down ? [0, 1] : inp.left ? [-1, 0] : inp.right ? [1, 0] : [0, 0]
    if (w[0] || w[1]) want = w
    // Dar la vuelta a mitad de camino, sin esperar al cruce
    if (want[0] === -me.dx && want[1] === -me.dy && (me.dx || me.dy)) {
      me.cx = wrap(me.cx + me.dx)
      me.cy += me.dy
      me.dx = want[0]
      me.dy = want[1]
      me.t = 1 - me.t
    }
    const fast = 1 + (night - 1) * 0.08
    advance(me, 5.5 * fast * dt, choosePlayer)
    scared = Math.max(0, scared - dt)
    for (const s of spirits) {
      if (s.state === "home" && s.wait > 0) {
        s.wait -= dt
        continue
      }
      const sp = s.state === "eyes" ? 10 : scared > 0 && s.state === "out" ? 3 : 4.8 * fast
      advance(s, sp * dt, (m) => chooseSpirit(m as Spirit))
    }
    // Choques: asustada, te la comes; si no, te agarra
    const p = pos(me)
    for (const s of spirits) {
      const q = pos(s)
      if (s.state !== "out" || Math.hypot(wrapDx(p.x - q.x), p.y - q.y) > 0.6) continue
      if (scared > 0) {
        s.state = "eyes"
        chain++
        score += 200 * 2 ** (chain - 1)
        sfx("hit")
      } else {
        lives--
        dying = 1.2
        sfx(lives > 0 ? "boom" : "lose")
        return
      }
    }
    if (!dots.size && !velas.size) {
      night++
      score += 500
      sfx("win")
      fill()
      place()
    }
  }
  const wrapDx = (d: number) => (Math.abs(d) > COLS / 2 ? d - Math.sign(d) * COLS : d)

  const draw = (g: CanvasRenderingContext2D) => {
    g.fillStyle = "#03060a"
    g.fillRect(0, 0, W, H)
    MAZE.forEach((row, y) =>
      [...row].forEach((c, x) => {
        const px = X0 + x * C
        const py = Y0 + y * C
        if (c === "#") {
          g.fillStyle = "#123a22"
          g.fillRect(px, py, C, C)
          g.fillStyle = "#1f5a33"
          g.fillRect(px + 1, py + 1, C - 2, C - 2)
        } else if (c === "-") {
          g.fillStyle = "#6a5a8a"
          g.fillRect(px, py + 3, C, 2)
        }
        const k = y * COLS + x
        if (dots.has(k)) {
          g.fillStyle = "#d8ff8a"
          g.fillRect(px + 3, py + 3, 2, 2)
        } else if (velas.has(k)) {
          g.fillStyle = "#f2ead8"
          g.fillRect(px + 3, py + 3, 2, 4)
          g.fillStyle = Math.floor(clock * 6) % 2 ? "#ffd84f" : "#ff9a3a"
          g.fillRect(px + 3, py + 1, 2, 2)
        }
      }),
    )
    // Las ánimas: una llama con dos ojos; asustadas, azul oscuro que titila al final; comidas, solo los ojos
    for (const s of spirits) {
      const q = pos(s)
      const px = Math.round(X0 + q.x * C)
      const py = Math.round(Y0 + q.y * C)
      if (s.state !== "eyes") {
        const end = scared > 0 && scared < 1.5 && Math.floor(clock * 8) % 2
        g.fillStyle = scared > 0 && s.state === "out" ? (end ? "#ffffff" : "#2a3aa8") : s.col
        g.fillRect(px + 2, py, 4, 2)
        g.fillRect(px + 1, py + 2, 6, 4)
        g.fillRect(px + 1 + (Math.floor(clock * 6) % 2), py + 6, 2, 2)
        g.fillRect(px + 4 + (Math.floor(clock * 6 + 1) % 2), py + 6, 2, 2)
      }
      g.fillStyle = "#ffffff"
      g.fillRect(px + 2, py + 3, 1, 1)
      g.fillRect(px + 5, py + 3, 1, 1)
    }
    // La caraepizza: redonda, de queso con el borde de masa y pepperonis; al agarrarla se pone gris
    const p = pos(me)
    const pizza = (px: number, py: number, dead: boolean) => {
      g.fillStyle = dead ? "#6a6458" : "#c98a3a" // el borde
      g.fillRect(px + 2, py, 4, 8)
      g.fillRect(px, py + 2, 8, 4)
      g.fillRect(px + 1, py + 1, 6, 6)
      g.fillStyle = dead ? "#9a9488" : "#ffd25a" // el queso
      g.fillRect(px + 2, py + 1, 4, 6)
      g.fillRect(px + 1, py + 2, 6, 4)
      g.fillStyle = dead ? "#5a544a" : "#d8322a" // los pepperonis, como la cara picada
      g.fillRect(px + 2, py + 2, 1, 1)
      g.fillRect(px + 5, py + 3, 1, 1)
      g.fillRect(px + 3, py + 5, 1, 1)
      g.fillRect(px + 5, py + 5, 1, 1)
    }
    pizza(Math.round(X0 + p.x * C), Math.round(Y0 + p.y * C), dying > 0)
    for (let i = 0; i < lives - 1; i++) {
      g.fillStyle = "#ffd25a"
      g.fillRect(2, H - 6 - i * 6, 3, 3)
    }
  }

  return {
    step,
    draw,
    score: () => score,
    over: () => over,
    status: () => (en ? `night ${night} · lives ${Math.max(lives, 0)}` : `noche ${night} · vidas ${Math.max(lives, 0)}`),
  }
}
