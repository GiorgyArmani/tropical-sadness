import { test } from "node:test"
import assert from "node:assert/strict"
import { act, auto, botMove, canPlay, CAPICUA, deal, ends, handPips, newTable, pass, play, sidesFor, sit, stand, start, viewFor, waitFor, AFK_MS } from "./domino.js"

const at = (hands, line = [], turn = 0) => ({ hands, line, turn, passes: 0, last: null, end: null })

test("reparte 28 fichas distintas y sale quien tiene la cochina", () => {
  const g = deal(null)
  assert.equal(new Set(g.hands.flat().map((t) => t.join())).size, 28)
  assert.ok(g.hands[g.turn].some((t) => t[0] === 6 && t[1] === 6))
})

test("las fichas se voltean para casar por cada punta", () => {
  let g = at([[[6, 6], [3, 6], [6, 1]], [[1, 2]], [[0, 0]], [[0, 1]]])
  g = play(g, 0, 1)
  assert.deepEqual(sidesFor([3, 6], g.line), [0]) // doble en la mesa: una sola punta
  g = play({ ...g, turn: 0 }, 0, 0)
  assert.deepEqual(g.line, [[3, 6], [6, 6]])
  g = play({ ...g, turn: 0 }, 0, 1)
  assert.deepEqual(ends(g.line), [3, 1])
  assert.deepEqual(g.end, { team: 0, points: 3 + 1, tranque: false, capicua: false }) // dominó: solo lo de los perdedores (puestos 1 y 3)
})

test("capicúa: la última casa por las dos puntas y suma", () => {
  const g = play(at([[[2, 5]], [[1, 1]], [[0, 0]], [[0, 3]]], [[2, 4], [4, 5]]), 0, 0)
  assert.equal(g.end.capicua, true)
  assert.equal(g.end.points, 2 + 3 + CAPICUA)
})

test("no se juega lo que no casa, ni se pasa llevando", () => {
  const g = at([[[2, 2], [5, 4]], [[1, 1]], [[0, 0]], [[0, 3]]], [[6, 5]])
  assert.throws(() => play(g, 0, 1))
  assert.ok(canPlay(g, 0))
  assert.throws(() => pass(g))
})

test("cuatro pases trancan: gana la pareja con la mano más liviana", () => {
  let g = at([[[0, 1]], [[2, 2], [3, 3]], [[0, 0]], [[4, 4]]], [[5, 6]])
  for (let i = 0; i < 4; i++) g = pass(g)
  assert.equal(g.end.tranque, true)
  assert.equal(g.end.team, 0) // el 0|0 de la pareja es lo más liviano
  assert.equal(g.end.points, 4 + 6 + 8) // tranque: también solo lo de los perdedores
})

test("al trancar cuenta lo que suma cada pareja, no la mano más liviana de uno", () => {
  // el 0|0 del puesto 2 es lo más liviano, pero su pareja suma 12 + 0 y la otra 1 + 2
  let g = at([[[6, 6]], [[0, 1]], [[0, 0]], [[1, 1]]], [[5, 5]])
  for (let i = 0; i < 4; i++) g = pass(g)
  assert.equal(g.end.team, 1)
  assert.equal(g.end.points, 12)
  g = at([[[1, 2]], [[0, 3]], [[0, 0]], [[0, 0]]], [[5, 5]])
  for (let i = 0; i < 4; i++) g = pass(g)
  assert.equal(g.end.team, null) // empate: nadie se anota
})

test("el bot bota el doble más gordo que casa", () => {
  const g = at([[[6, 1], [6, 6], [2, 3]], [], [], []], [[6, 0]])
  assert.equal(botMove(g).i, 1)
  assert.equal(handPips(g.hands[0]), 24)
})

test("una mano entera de bots siempre termina", () => {
  for (let k = 0; k < 200; k++) {
    let g = deal(null)
    while (!g.end) {
      const m = botMove(g)
      g = m ? play(g, m.i, m.side) : pass(g)
    }
    assert.equal(g.line.length + g.hands.flat().length, 28)
  }
})

test("elegir puesto: libre sí, ocupado no, y cambiarse solo entre manos", () => {
  const tb = newTable()
  assert.equal(sit(tb, { id: 1, nick: "a" }, 2), 2)
  assert.equal(sit(tb, { id: 2, nick: "b" }, 2), 0) // ocupado: el primero libre
  assert.equal(sit(tb, { id: 2, nick: "b" }, 3), 3) // se cambia de silla
  assert.equal(tb.seats[0], null)
  assert.equal(sit(tb, { id: 2, nick: "b" }, 2), 3) // a una ocupada no
  start(tb, 0)
  assert.equal(sit(tb, { id: 2, nick: "b" }, 1), 3) // con la mano en juego no
  // Quien mira no ve fichas
  const w = viewFor(tb, -1)
  assert.equal(w.you, -1)
  assert.deepEqual(w.hand.mine, [])
  assert.deepEqual(w.hand.counts, [7, 7, 7, 7])
})

test("la mesa: sentarse, jugar solo en tu turno, el bot por los vacíos y el que se duerme", () => {
  const tb = newTable()
  assert.equal(sit(tb, { id: 7, nick: "ana" }), 0)
  assert.equal(sit(tb, { id: 7, nick: "ana" }), 0) // ya estaba
  assert.equal(sit(tb, { id: 8, nick: "beto" }), 1)
  assert.ok(start(tb, 0))
  assert.equal(start(tb, 0), false) // ya hay una mano en juego
  const g = tb.hand
  const other = g.turn === 0 ? 1 : 0
  assert.equal(act(tb, other, { a: "pass" }, 0), false) // no es su turno
  // Quien tiene el turno: persona (espera AFK_MS) o bot (un momento)
  const w = waitFor(tb, 0)
  assert.ok(tb.seats[g.turn] ? w === AFK_MS : w < 2000)
  // Lo que ve cada uno: sus fichas, no las de los demás
  const v = viewFor(tb, 0)
  assert.deepEqual(v.hand.mine, g.hands[0])
  assert.equal(v.hand.all, null)
  assert.deepEqual(v.seats, ["ana", "beto", null, null])
  // Juega la partida entera a punta de bot: el marcador suma lo de cada mano
  for (let hands = 0; hands < 100; hands++) {
    while (!tb.hand.end) auto(tb, 0)
    if (tb.score[0] >= 100 || tb.score[1] >= 100) break
    start(tb, 0)
  }
  assert.ok(tb.score[0] >= 100 || tb.score[1] >= 100)
  start(tb, 0)
  assert.deepEqual(tb.score, [0, 0]) // ganada la partida, la próxima mano arranca de cero
  assert.equal(stand(tb, 8), 1)
  assert.deepEqual(tb.seats.map(Boolean), [true, false, false, false])
})

test("una jugada de la persona del turno, por valor de ficha", () => {
  const tb = newTable()
  sit(tb, { id: 1, nick: "a" })
  tb.hand = at([[[3, 4], [1, 1]], [[1, 2]], [[0, 0]], [[0, 1]]], [[5, 4]])
  assert.equal(act(tb, 0, { a: "play", tile: [9, 9], side: 1 }, 0), false) // no la tiene
  assert.equal(act(tb, 0, { a: "play", tile: [4, 3], side: 1 }, 0), true) // al revés también vale
  assert.deepEqual(tb.hand.line, [[5, 4], [4, 3]])
})
