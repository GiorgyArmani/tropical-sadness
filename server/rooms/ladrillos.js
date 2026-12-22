// Las reglas de ladrillos (el tetris del arcade), sin pantalla ni reloj. Las usan la página (components/arcade/ladrillos.ts), que
// lleva el tiempo y las teclas; el servidor de salas (index.js), que lleva los dos pozos de un duelo; y app/api/arcade, que repite
// una partida para saber cuánto vale. Con la misma semilla y las mismas jugadas sale siempre la misma partida.
//
// Una jugada es una letra: l y r mover, u girar, s bajar una fila (un punto), h soltarla (dos por fila), g la baja la gravedad.
// shortcut: nadie comprueba que la gravedad vaya a su ritmo ni que quien juega sea una persona (un programa podría jugar por
// alguien); si algún día hay premios, hay que medir el tiempo en el servidor
export const COLS = 10
export const ROWS = 18

// Las siete piezas, en celdas (x, y) dentro de un cuadrado de 4
export const SHAPES = [
  [[0, 1], [1, 1], [2, 1], [3, 1]],
  [[0, 0], [0, 1], [1, 1], [2, 1]],
  [[2, 0], [0, 1], [1, 1], [2, 1]],
  [[1, 0], [2, 0], [1, 1], [2, 1]],
  [[1, 0], [2, 0], [0, 1], [1, 1]],
  [[1, 0], [0, 1], [1, 1], [2, 1]],
  [[0, 0], [1, 0], [1, 1], [2, 1]],
]
const ATTACK = [0, 0, 1, 2, 4] // las filas que se mandan en un duelo, según cuántas se tumban
const SCORE = [0, 100, 300, 500, 800]

// Azar con semilla (mulberry32): igual en todos los navegadores y en el servidor
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export const newSeed = () => Math.floor(Math.random() * 2 ** 32)

const make = (k) => ({ k, cells: SHAPES[k], x: 3, y: -1 })
const draw7 = (p) => {
  if (!p.bag.length) {
    p.bag = [0, 1, 2, 3, 4, 5, 6] // las siete antes de repetir
    for (let i = 6; i > 0; i--) {
      const j = Math.floor(p.rand() * (i + 1))
      ;[p.bag[i], p.bag[j]] = [p.bag[j], p.bag[i]]
    }
  }
  return p.bag.pop()
}

// Un pozo. locked: si la última jugada fijó la pieza, cuántas filas tumbó (rows), cuántas le manda al rival (attack) y
// cuántas le subieron (up)
export const newPit = (seed) => {
  const p = { rand: random(seed), grid: Array.from({ length: ROWS }, () => Array(COLS).fill(-1)), bag: [], cur: make(0), next: 0, score: 0, lines: 0, over: false, locked: null }
  p.cur = make(draw7(p))
  p.next = draw7(p)
  return p
}
export const levelOf = (p) => 1 + Math.floor(p.lines / 10)
// El pozo en texto, por filas ("." vacía)
export const boardOf = (p) => p.grid.map((row) => row.map((v) => (v < 0 ? "." : v)).join("")).join("")

export const fits = (p, cells, x, y) =>
  cells.every(([cx, cy]) => {
    const gx = x + cx
    const gy = y + cy
    return gx >= 0 && gx < COLS && gy < ROWS && (gy < 0 || p.grid[gy][gx] < 0)
  })

const lock = (p, garbage) => {
  const { cur, grid } = p
  p.locked = { rows: 0, attack: 0, up: 0 }
  for (const [cx, cy] of cur.cells) {
    if (cur.y + cy < 0) return void (p.over = true)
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
  p.lines += n
  p.score += SCORE[n] * levelOf(p)
  // Las filas que mandó el rival empujan todo hacia arriba, con un solo hueco; si algo se sale, se acabó
  const up = Math.min(garbage, ROWS)
  if (up) {
    const hole = Math.floor(p.rand() * COLS)
    const out = grid.splice(0, up)
    for (let i = 0; i < up; i++) grid.push(Array.from({ length: COLS }, (_, x) => (x === hole ? -1 : 7)))
    if (out.some((row) => row.some((v) => v >= 0))) p.over = true
  }
  p.locked = { rows: n, attack: ATTACK[n], up }
  p.cur = make(p.next)
  p.next = draw7(p)
  if (!fits(p, p.cur.cells, p.cur.x, p.cur.y)) p.over = true
}

// Hace una jugada; false si no se puede (no cambia nada). garbage: las filas del rival que suben si con ella se fija la pieza
export const move = (p, op, garbage = 0) => {
  p.locked = null
  if (p.over) return false
  const { cur } = p
  if (op === "l" || op === "r") {
    const x = cur.x + (op === "l" ? -1 : 1)
    if (!fits(p, cur.cells, x, cur.y)) return false
    cur.x = x
  } else if (op === "u") {
    if (cur.k === 3) return false // el cuadrado no gira
    const n = cur.k === 0 ? 4 : 3
    const cells = cur.cells.map(([x, y]) => [n - 1 - y, x])
    const dx = [0, -1, 1, -2, 2].find((d) => fits(p, cells, cur.x + d, cur.y))
    if (dx === undefined) return false
    cur.cells = cells
    cur.x += dx
  } else if (op === "s" || op === "g") {
    if (op === "s") p.score++
    if (fits(p, cur.cells, cur.x, cur.y + 1)) cur.y++
    else lock(p, garbage)
  } else if (op === "h") {
    while (fits(p, cur.cells, cur.x, cur.y + 1)) {
      cur.y++
      p.score += 2
    }
    lock(p, garbage)
  } else return false
  return true
}

// Cuánto vale una partida en solitario: se repite desde su semilla. null si alguna jugada no se podía hacer
export const replay = (seed, ops) => {
  const p = newPit(seed)
  for (const op of ops) if (!move(p, op)) return null
  return p.score
}
