import { H, W, type Game, type Input, type Sound, type Versus } from "./types"

// Ladrillos: piezas de cuatro bloques caen en un pozo de 10 x 18; se giran y se acomodan, y cada fila llena
// se derrumba. Los bloques son los ladrillos rojos de la torre de david, con sus ventanas encendidas.
// Flechas: mover; arriba: girar; abajo: bajar rápido; disparo: soltarla de una.
// En un duelo (vs), tumbar dos filas o más le manda filas grises al rival, que suben desde el fondo cuando fija su pieza
const COLS = 10
const ROWS = 18
const C = 7 // píxeles por bloque
const X0 = 12
const Y0 = (H - ROWS * C) / 2

// Las siete piezas, en celdas (x, y) dentro de un cuadrado de 4
const SHAPES: [number, number][][] = [
  [[0, 1], [1, 1], [2, 1], [3, 1]],
  [[0, 0], [0, 1], [1, 1], [2, 1]],
  [[2, 0], [0, 1], [1, 1], [2, 1]],
  [[1, 0], [2, 0], [1, 1], [2, 1]],
  [[1, 0], [2, 0], [0, 1], [1, 1]],
  [[1, 0], [0, 1], [1, 1], [2, 1]],
  [[0, 0], [1, 0], [1, 1], [2, 1]],
]
const COLORS = ["#c8553d", "#d9774b", "#a8402e", "#e39b5c", "#8c3a2b", "#cf6a4a", "#b84f36", "#6b6670"] // la última, las filas del rival
const ATTACK = [0, 0, 1, 2, 4] // las filas que se mandan, según cuántas se tumban
const SCORE = [0, 100, 300, 500, 800]

type Piece = { k: number; cells: [number, number][]; x: number; y: number }

export function createLadrillos(sfx: (s: Sound) => void, en: boolean, vs?: Versus): Game {
  const grid: number[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(-1))
  let bag: number[] = []
  const draw7 = () => {
    if (!bag.length) bag = [0, 1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5) // las siete antes de repetir
    return bag.pop()!
  }
  const make = (k: number): Piece => ({ k, cells: SHAPES[k].map(([x, y]) => [x, y]), x: 3, y: -1 })
  let cur = make(draw7())
  let next = draw7()
  let score = 0
  let lines = 0
  let over = false
  let fall = 0
  const hold = { left: 0, right: 0 } // cuánto lleva apretada cada flecha (se repite sola)
  let soft = 0 // cuánto lleva apretada la de abajo
  let landed = false // la pieza se fijó con la de abajo apretada: hay que soltarla, así la siguiente no sale disparada
  let prev = { up: false, fire: false }
  let flash = 0 // las filas que se derrumban parpadean un momento
  const level = () => 1 + Math.floor(lines / 10)

  const fits = (cells: [number, number][], x: number, y: number) =>
    cells.every(([cx, cy]) => {
      const gx = x + cx
      const gy = y + cy
      return gx >= 0 && gx < COLS && gy < ROWS && (gy < 0 || grid[gy][gx] < 0)
    })
  const rotate = () => {
    if (cur.k === 3) return // el cuadrado no gira
    const n = cur.k === 0 ? 4 : 3
    const cells = cur.cells.map(([x, y]) => [n - 1 - y, x] as [number, number])
    for (const dx of [0, -1, 1, -2, 2])
      if (fits(cells, cur.x + dx, cur.y)) {
        cur = { ...cur, cells, x: cur.x + dx }
        sfx("shot")
        return
      }
  }
  const lock = () => {
    landed = true
    for (const [cx, cy] of cur.cells) {
      if (cur.y + cy < 0) {
        over = true
        sfx("lose")
        return
      }
      grid[cur.y + cy][cur.x + cx] = cur.k
    }
    // Las filas llenas se van y lo de arriba baja
    let n = 0
    for (let y = ROWS - 1; y >= 0; y--) {
      if (grid[y].every((v) => v >= 0)) {
        grid.splice(y, 1)
        grid.unshift(Array(COLS).fill(-1))
        n++
        y++
      }
    }
    if (n) {
      lines += n
      score += SCORE[n] * level()
      flash = 0.15
      sfx(n >= 4 ? "win" : "hit")
      if (ATTACK[n]) vs?.attack(ATTACK[n])
    }
    // Las filas que mandó el rival empujan todo hacia arriba, con un solo hueco; si algo se sale, se acabó
    const up = Math.min(vs?.take() ?? 0, ROWS)
    if (up) {
      const hole = Math.floor(Math.random() * COLS)
      const out = grid.splice(0, up)
      for (let i = 0; i < up; i++) grid.push(Array.from({ length: COLS }, (_, x) => (x === hole ? -1 : 7)))
      sfx("boom")
      if (out.some((row) => row.some((v) => v >= 0))) over = true
    }
    vs?.show(grid.map((row) => row.map((v) => (v < 0 ? "." : v)).join("")).join(""))
    cur = make(next)
    next = draw7()
    if (over || !fits(cur.cells, cur.x, cur.y)) {
      over = true
      sfx("lose")
    }
  }
  const shift = (dx: number) => fits(cur.cells, cur.x + dx, cur.y) && (cur.x += dx)
  const drop = () => {
    if (fits(cur.cells, cur.x, cur.y + 1)) cur.y++
    else lock()
  }

  const softDrop = () => {
    score += 1
    fall = 0
    drop()
  }

  const step = (dt: number, inp: Input) => {
    flash = Math.max(0, flash - dt)
    if (inp.up && !prev.up) rotate()
    if (inp.fire && !prev.fire) {
      while (fits(cur.cells, cur.x, cur.y + 1)) {
        cur.y++
        score += 2
      }
      lock()
      fall = 0
    }
    prev = { up: inp.up, fire: inp.fire }
    // Las flechas: un paso al apretar y, si se deja apretada, se repite
    for (const [k, dx] of [["left", -1], ["right", 1]] as const) {
      if (!inp[k]) hold[k] = 0
      else {
        if (hold[k] === 0) shift(dx)
        hold[k] += dt
        while (hold[k] > 0.17) {
          shift(dx)
          hold[k] -= 0.05
        }
      }
    }
    if (over) return
    // Abajo: una fila al apretar y, si se deja apretada, se repite a un paso que se puede seguir con la vista
    if (!inp.down) {
      soft = 0
      landed = false
    } else if (!landed) {
      if (soft === 0) softDrop()
      soft += dt
      while (!landed && soft > 0.2) {
        soft -= 0.06
        softDrop()
      }
    }
    const every = Math.max(0.08, 0.8 - (level() - 1) * 0.07)
    fall += dt
    while (fall >= every && !over) {
      fall -= every
      drop()
    }
  }

  const block = (g: CanvasRenderingContext2D, x: number, y: number, k: number, ghost = false) => {
    if (ghost) {
      g.fillStyle = "#3a2a2e"
      g.fillRect(x, y, C - 1, C - 1)
      return
    }
    g.fillStyle = COLORS[k]
    g.fillRect(x, y, C - 1, C - 1)
    g.fillStyle = "#ffd27a" // la ventana encendida
    g.fillRect(x + 2, y + 2, 2, 2)
  }
  const draw = (g: CanvasRenderingContext2D) => {
    g.fillStyle = "#0b0a10"
    g.fillRect(0, 0, W, H)
    g.fillStyle = "#1c1824"
    g.fillRect(X0 - 2, Y0 - 1, COLS * C + 3, ROWS * C + 2)
    g.fillStyle = "#08070c"
    g.fillRect(X0, Y0, COLS * C - 1, ROWS * C)
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (grid[y][x] >= 0) block(g, X0 + x * C, Y0 + y * C, grid[y][x])
    if (!over) {
      // Dónde va a caer, en sombra, y la pieza
      let gy = cur.y
      while (fits(cur.cells, cur.x, gy + 1)) gy++
      for (const [cx, cy] of cur.cells) if (gy + cy >= 0) block(g, X0 + (cur.x + cx) * C, Y0 + (gy + cy) * C, cur.k, true)
      for (const [cx, cy] of cur.cells) if (cur.y + cy >= 0) block(g, X0 + (cur.x + cx) * C, Y0 + (cur.y + cy) * C, cur.k)
    }
    if (flash > 0) {
      g.fillStyle = "rgba(255,255,255,0.25)"
      g.fillRect(X0, Y0, COLS * C, ROWS * C)
    }
    // La que sigue, a la derecha, y el nivel en barras
    const px = X0 + COLS * C + 14
    g.fillStyle = "#1c1824"
    g.fillRect(px - 3, Y0 + 4, 4 * C + 6, 3 * C + 6)
    for (const [cx, cy] of SHAPES[next]) block(g, px + cx * C, Y0 + 8 + cy * C, next)
    g.fillStyle = "#7dff9a"
    for (let i = 0; i < Math.min(level(), 10); i++) g.fillRect(px + i * 4, Y0 + 50, 3, 6)
    // En un duelo, el pozo del rival en chiquito y, pegadas al propio, las filas que vienen subiendo
    if (vs) {
      g.fillStyle = "#1c1824"
      g.fillRect(px - 1, Y0 + 63, COLS * 4 + 2, ROWS * 3 + 2)
      const foe = vs.foe()
      for (let i = 0; i < foe.length; i++) {
        if (foe[i] === ".") continue
        g.fillStyle = COLORS[Number(foe[i])]
        g.fillRect(px + (i % COLS) * 4, Y0 + 64 + Math.floor(i / COLS) * 3, 3, 2)
      }
      const n = Math.min(vs.pending(), ROWS)
      g.fillStyle = "#ff4d4d"
      g.fillRect(X0 + COLS * C + 3, Y0 + (ROWS - n) * C, 2, n * C)
    }
  }

  return {
    step,
    draw,
    score: () => score,
    over: () => over,
    status: () => (en ? `level ${level()} · lines ${lines}` : `nivel ${level()} · filas ${lines}`),
  }
}
