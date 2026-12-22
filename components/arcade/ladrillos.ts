import { COLS, ROWS, SHAPES, fits, levelOf, move, newPit, newSeed } from "../../server/rooms/ladrillos.js"
import { H, W, type Game, type Input, type Sound, type Versus } from "./types"

// Ladrillos: piezas de cuatro bloques caen en un pozo de 10 x 18; se giran y se acomodan, y cada fila llena
// se derrumba. Los bloques son los ladrillos rojos de la torre de david, con sus ventanas encendidas.
// Flechas: mover; arriba: girar; abajo: bajar rápido; disparo: soltarla de una.
// En un duelo (vs), tumbar dos filas o más le manda filas grises al rival, que suben desde el fondo cuando fija su pieza.
// Las reglas están en server/rooms/ladrillos.js, compartidas con los servidores; aquí van el tiempo, las teclas y el dibujo.
// Cada jugada queda anotada: así un servidor puede repetir la partida y no hay que creerle el puntaje al navegador
const C = 7 // píxeles por bloque
const X0 = 12
const Y0 = (H - ROWS * C) / 2

const COLORS = ["#c8553d", "#d9774b", "#a8402e", "#e39b5c", "#8c3a2b", "#cf6a4a", "#b84f36", "#6b6670"] // la última, las filas del rival

export function createLadrillos(sfx: (s: Sound) => void, en: boolean, vs?: Versus): Game {
  const seed = vs ? vs.seed() : newSeed()
  const pit = newPit(seed)
  let ops = "" // las jugadas: en un duelo, las de la pieza que cae; si no, las de toda la partida
  let fall = 0
  const hold = { left: 0, right: 0 } // cuánto lleva apretada cada flecha (se repite sola)
  let soft = 0 // cuánto lleva apretada la de abajo
  let landed = false // la pieza se fijó con la de abajo apretada: hay que soltarla, así la siguiente no sale disparada
  let prev = { up: false, fire: false }
  let flash = 0 // las filas que se derrumban parpadean un momento

  const play = (op: string) => {
    const garbage = vs?.pending() ?? 0
    if (!move(pit, op, garbage)) return
    ops += op
    if (op === "u") sfx("shot")
    if (!pit.locked) return
    landed = true
    const { rows, up } = pit.locked
    if (rows) {
      flash = 0.15
      sfx(rows >= 4 ? "win" : "hit")
    }
    if (up) sfx("boom")
    if (pit.over) sfx("lose")
    if (vs) {
      vs.sent(ops, garbage)
      ops = ""
    }
  }
  const softDrop = () => {
    fall = 0
    play("s")
  }

  const step = (dt: number, inp: Input) => {
    flash = Math.max(0, flash - dt)
    if (inp.up && !prev.up) play("u")
    if (inp.fire && !prev.fire) {
      play("h")
      fall = 0
    }
    prev = { up: inp.up, fire: inp.fire }
    // Las flechas: un paso al apretar y, si se deja apretada, se repite
    for (const [k, op] of [["left", "l"], ["right", "r"]] as const) {
      if (!inp[k]) hold[k] = 0
      else {
        if (hold[k] === 0) play(op)
        hold[k] += dt
        while (hold[k] > 0.17) {
          play(op)
          hold[k] -= 0.05
        }
      }
    }
    if (pit.over) return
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
    const every = Math.max(0.08, 0.8 - (levelOf(pit) - 1) * 0.07)
    fall += dt
    while (fall >= every && !pit.over) {
      fall -= every
      play("g")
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
    const { grid, cur, next } = pit
    g.fillStyle = "#0b0a10"
    g.fillRect(0, 0, W, H)
    g.fillStyle = "#1c1824"
    g.fillRect(X0 - 2, Y0 - 1, COLS * C + 3, ROWS * C + 2)
    g.fillStyle = "#08070c"
    g.fillRect(X0, Y0, COLS * C - 1, ROWS * C)
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (grid[y][x] >= 0) block(g, X0 + x * C, Y0 + y * C, grid[y][x])
    if (!pit.over) {
      // Dónde va a caer, en sombra, y la pieza
      let gy = cur.y
      while (fits(pit, cur.cells, cur.x, gy + 1)) gy++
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
    for (let i = 0; i < Math.min(levelOf(pit), 10); i++) g.fillRect(px + i * 4, Y0 + 50, 3, 6)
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
    score: () => pit.score,
    over: () => pit.over,
    status: () => (en ? `level ${levelOf(pit)} · lines ${pit.lines}` : `nivel ${levelOf(pit)} · filas ${pit.lines}`),
    run: () => ({ seed, ops }),
  }
}
