import { test } from "node:test"
import assert from "node:assert/strict"
import { begin, enter, MAX_PAIRS, newTourney, quit, ready, seatsOf, win } from "./torneo.js"

const all = () => true
const first = () => 0.999 // con este "azar" el sorteo deja las parejas en el orden de inscripción

test("inscripción: pareja nueva, entrar a la de otro, sin repetir y con tope", () => {
  const t = newTourney(50)
  assert.ok(enter(t, "ana"))
  assert.equal(enter(t, "ana"), false) // ya está
  assert.ok(enter(t, "beto", "ana"))
  assert.equal(enter(t, "caro", "ana"), false) // esa pareja ya está completa
  assert.equal(enter(t, "caro", "nadie"), false)
  assert.deepEqual(t.pairs, [["ana", "beto"]])
  for (let i = 1; i < MAX_PAIRS; i++) assert.ok(enter(t, `p${i}`))
  assert.equal(enter(t, "sobra"), false) // lleno
  assert.ok(enter(t, "sobra", "p1")) // pero sí como compañero
})

test("salirse deja al compañero esperando otro, o borra la pareja", () => {
  const t = newTourney(50)
  enter(t, "ana")
  enter(t, "beto", "ana")
  enter(t, "caro")
  assert.ok(quit(t, "ana"))
  assert.deepEqual(t.pairs, [["beto", null], ["caro", null]])
  assert.ok(quit(t, "caro"))
  assert.deepEqual(t.pairs, [["beto", null]])
  assert.equal(quit(t, "caro"), false)
})

test("no arranca con menos de dos parejas presentes, y deja fuera a quien se fue", () => {
  const t = newTourney(50)
  enter(t, "ana")
  enter(t, "beto", "ana")
  enter(t, "caro")
  assert.equal(begin(t, (n) => n !== "caro"), false)
  assert.equal(t.phase, "open")
  enter(t, "dani")
  assert.ok(begin(t, (n) => n !== "ana" && n !== "caro", first))
  assert.deepEqual(t.pairs, [["beto", null], ["dani", null]]) // caro no estaba; beto quedó sin compañera
  assert.equal(enter(t, "eva"), false) // ya arrancó
  assert.equal(quit(t, "beto"), false)
})

test("cuatro parejas: dos semifinales y la final", () => {
  const t = newTourney(100)
  for (const n of ["a", "b", "c", "d"]) enter(t, n)
  begin(t, all, first)
  assert.deepEqual(ready(t), [{ r: 0, m: 0 }, { r: 0, m: 1 }])
  assert.deepEqual(seatsOf(t, 0, 0), ["a", "d", null, null])
  t.rounds[0][0].table = 2
  assert.deepEqual(ready(t), [{ r: 0, m: 1 }]) // el que ya tiene mesa no espera
  assert.ok(win(t, 0, 0, 1))
  assert.equal(win(t, 0, 0, 0), false) // ya tenía ganador
  assert.equal(t.rounds[0][0].table, null)
  assert.deepEqual(ready(t), [{ r: 0, m: 1 }]) // la final espera al otro finalista
  win(t, 0, 1, 0)
  assert.deepEqual(t.rounds[1][0].p, [3, 1])
  assert.deepEqual(ready(t), [{ r: 1, m: 0 }])
  win(t, 1, 0, 0)
  assert.equal(t.phase, "done")
  assert.equal(t.champ, 3)
  assert.deepEqual(ready(t), [])
})

test("de 2 a 8 parejas: las que sobran pasan solas y siempre sale un campeón", () => {
  for (let n = 2; n <= MAX_PAIRS; n++) {
    const t = newTourney(50)
    for (let i = 0; i < n; i++) enter(t, `p${i}`)
    assert.ok(begin(t, all))
    const played = new Set()
    for (let guard = 0; t.phase === "on"; guard++) {
      assert.ok(guard < 20)
      const waiting = ready(t)
      assert.ok(waiting.length > 0) // nunca se queda sin cruces por jugar
      for (const { r, m } of waiting) {
        for (const i of t.rounds[r][m].p) played.add(i)
        win(t, r, m, (r + m) % 2)
      }
    }
    assert.ok(t.champ >= 0 && t.champ < n)
    // Jugaron n - 1 cruces entre todas (cada cruce elimina a una pareja)
    assert.equal(t.rounds.flat().filter((x) => x.p[0] !== null && x.p[1] !== null).length, n - 1)
    assert.equal(played.size, n)
  }
})
