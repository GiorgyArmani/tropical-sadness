import { test } from "node:test"
import assert from "node:assert/strict"
import { ROWS, boardOf, move, newPit, replay } from "./ladrillos.js"

test("la misma semilla y las mismas jugadas dan la misma partida", () => {
  const rnd = [..."lrusgh"]
  const p = newPit(7)
  let ops = ""
  for (let i = 0; !p.over; i++) {
    const op = rnd[(i * 7 + (i >> 3)) % 6]
    if (move(p, op)) ops += op
  }
  assert.ok(p.score > 0)
  assert.equal(replay(7, ops), p.score)
  assert.equal(replay(7, ops + "h"), null) // después del final no se juega
  assert.equal(replay(7, "x"), null)
  assert.equal(replay(7, "l".repeat(20)), null) // atraviesa la pared
})

test("tumbar filas suma y ataca, y las del rival suben", () => {
  const p = newPit(1)
  // Dos filas llenas menos lo que tapa un cuadrado puesto en el medio
  for (const y of [ROWS - 2, ROWS - 1]) p.grid[y] = p.grid[y].map((_, x) => (x === 4 || x === 5 ? -1 : 0))
  p.cur = { k: 3, cells: [[1, 0], [2, 0], [1, 1], [2, 1]], x: 3, y: ROWS - 2 }
  assert.ok(move(p, "g", 3))
  assert.deepEqual(p.locked, { rows: 2, attack: 1, up: 3 })
  assert.equal(p.score, 300)
  assert.match(boardOf(p), /^\.{150}([7.]{10})\1\1$/)
  assert.ok(move(p, "h", ROWS)) // la pieza se fija y las filas la sacan por arriba
  assert.equal(p.over, true)
})
