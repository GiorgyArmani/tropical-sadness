// node --experimental-strip-types --test components/ascii3d/engine/physics.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"
import { JUMP_H, newBody, stepBody } from "./physics.ts"

const SPEED = 2.52 // caminar en el espectrograma (m/s)
// Dos plataformas como las del espectrograma: medio lado 0.62, a 2.2 m, y el vacío alrededor
const pads = (x, z) => (Math.abs(x) <= 0.62 && (Math.abs(z) <= 0.62 || Math.abs(z + 2.2) <= 0.62) ? 0 : -8)

// Corre secs segundos a fps cuadros por segundo. wish(t, b) da la velocidad que se quiere; salta en jumpAt
const run = (fps, secs, { floor = () => 0, wish = () => [0, 0], jumpAt = -1, body = newBody() } = {}) => {
  let top = body.y
  let landed = 0
  for (let f = 0; f < secs * fps; f++) {
    if (f === Math.round(jumpAt * fps)) body.pressAt = body.t
    const [wx, wz] = wish(f / fps, body)
    if (stepBody(body, 1 / fps, wx, wz, floor)) landed++
    top = Math.max(top, body.y)
  }
  return { body, top, landed }
}

for (const fps of [10, 30, 60]) {
  test(`a ${fps} cuadros el salto sube lo mismo y cae en la plataforma siguiente`, () => {
    // Desde el centro, parado: empuja y salta a la vez, y suelta al caer
    const { body, top, landed } = run(fps, 2, { floor: pads, wish: (t, b) => (t < 0.15 || b.air ? [0, -SPEED] : [0, 0]), jumpAt: 0 })
    assert.ok(Math.abs(top - JUMP_H) < 0.02, `sube ${top}`)
    assert.equal(landed, 1)
    assert.equal(body.y, 0) // no se fue al vacío
    assert.ok(Math.abs(body.z + 2.2) < 0.4, `cae en z ${body.z}`)
  })
}

test("en el aire: empujando llega más lejos, soltando menos y empujando para atrás menos todavía", () => {
  const fly = (air) => run(60, 1.6, { wish: (t, b) => (t < 0.3 ? [0, -SPEED] : b.air ? air : [0, 0]), jumpAt: 0.2 }).body.z
  const [hold, coast, brake] = [fly([0, -SPEED]), fly([0, 0]), fly([0, SPEED])]
  assert.ok(hold < coast - 1 && coast < brake - 0.2, `${hold} ${coast} ${brake}`)
})

test("en el piso, al soltar se para en menos de 10 cm", () => {
  const body = run(60, 1, { wish: () => [SPEED, 0] }).body
  const x = body.x
  run(60, 0.5, { body })
  assert.equal(body.vx, 0)
  assert.ok(body.x - x < 0.1, `resbala ${body.x - x}`)
})

test("lo más alto que los pies es pared, y al salirse del borde todavía se puede saltar", () => {
  const wall = (x) => (x > 0.5 ? 1 : 0)
  assert.ok(run(60, 1, { floor: wall, wish: () => [SPEED, 0] }).body.x <= 0.5)
  const edge = (x) => (x > 0.5 ? -8 : 0)
  // Sale del borde a los ~0.24 s; a los 0.3 ya está en el aire, pero dentro del margen
  assert.ok(run(60, 0.6, { floor: edge, wish: () => [SPEED, 0], jumpAt: 0.3 }).top > 1)
})
