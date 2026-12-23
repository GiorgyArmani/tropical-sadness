// node --experimental-strip-types --test components/ascii3d/obby.test.mjs
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"

// obby.ts importa "./engine/physics" sin extensión, como todo el sitio: aquí se la pone node
registerHooks({ resolve: (s, c, next) => next(s.endsWith("/physics") ? `${s}.ts` : s, c) })
const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
const { BASE, GAP, LAST, LEVELS, ROWS, enterObby, obbyBody, obbyFloor, obbyLevel, obbyView, padOf, playObby, replayObby, restartObby } = await import("./obby.ts")

const SPEED = 2.52 // caminando en la sala (ROAM_SPEED * walk.speed): en el celular no se corre

// Juega como una persona hasta la fila goal: camina al borde, espera a que la siguiente quede a tiro, salta y apunta a su centro
const play = (fps, start, goal = LAST) => {
  let clock = start
  const go = (dx, dz, jump = 0) => {
    clock += Math.round(1000 / fps)
    const d = Math.hypot(dx, dz)
    return playObby(clock, Math.atan2(-dx, -dz), Math.min(SPEED, d < 0.02 ? 0 : d * 8), jump)
  }
  for (let r = Math.round(-obbyBody().z / GAP); r < goal; r++) {
    const z = -(r + 1) * GAP
    let jumped = false
    for (let f = 0; f < 15 * fps; f++) {
      const b = obbyBody()
      const [a, to] = [padOf(r, clock), padOf(r + 1, clock)]
      const later = padOf(r + 1, clock + 900).x
      const ex = Math.max(a.x - a.w + 0.15, Math.min(a.x + a.w - 0.15, later)) - b.x
      const ez = -r * GAP - a.d + 0.2 - b.z
      const ready = !jumped && Math.abs(ez) < 0.12 && Math.abs(later - b.x) < 1.3
      const e = jumped ? go(to.x - b.x, z - b.z) : go(ex, ez, ready ? 1 : 0)
      if (ready) jumped = true
      assert.notEqual(e, "fell", `se cayó de la fila ${r} a la ${r + 1}`)
      if (jumped && !obbyBody().air && Math.round(-obbyBody().z / GAP) === r + 1) break
    }
    assert.equal(Math.round(-obbyBody().z / GAP), r + 1, `no llegó a la fila ${r + 1}`)
  }
  return clock
}

for (const fps of [10, 15, 30, 60]) {
  test(`el obby entero se pasa caminando a ${fps} cuadros, y la web saca el mismo tiempo`, () => {
    for (const start of [1766400000000, 1766400001700, 1766400003300]) {
      store.clear()
      enterObby(start)
      play(fps, start)
      assert.equal(obbyLevel(), LEVELS.length)
      const { ms, run } = obbyView().result
      assert.ok(ms > 40000 && ms < 200000, `${ms} ms`)
      assert.equal(replayObby(JSON.parse(JSON.stringify(run))), ms)
    }
  })
}

test("una carrera cambiada no vale", () => {
  store.clear()
  enterObby(1766400000000)
  play(30, 1766400000000)
  const { run } = obbyView().result
  const cut = run.frames.split(",")
  assert.equal(replayObby({ ...run, frames: cut.slice(0, -1).join(",") }), null) // no llega
  assert.equal(replayObby({ ...run, frames: `${run.frames},33` }), null) // sigue después de llegar
  assert.equal(replayObby({ ...run, frames: cut.map((f) => f.replace(/:252:/g, ":253:")).join(",") }), null) // más rápido que caminando
  assert.equal(replayObby({ ...run, z: -LAST * GAP }), null) // arranca en la meta
  assert.equal(replayObby({ ...run, frames: "" }), null)
  assert.equal(replayObby({}), null)
})

test("quieto en la primera losa el reloj no corre; caerse en otro nivel no lo reinicia", () => {
  store.clear()
  enterObby(1000)
  for (let t = 1033; t < 9000; t += 33) playObby(t, 0, 0, 0)
  assert.equal(obbyView().ms, 0)
  play(30, 9000, ROWS)
  const { ms } = obbyView()
  assert.ok(ms > 0)
  let e = null
  for (let t = 9000 + ms + 33; e !== "fell"; t += 33) e = playObby(t, Math.PI / 2, SPEED, 0)
  assert.equal(obbyLevel(), 1)
  assert.ok(obbyView().ms > ms)
  assert.equal(obbyFloor(obbyBody().x, obbyBody().z), BASE[1])
})

test("al volver a entrar se sigue desde el último punto de control, sin tiempo; de cero, con tiempo", () => {
  enterObby(1000)
  assert.equal(obbyLevel(), 1)
  assert.equal(obbyView().ms, null)
  play(30, 1000)
  assert.equal(obbyView().result, null)
  enterObby(1000) // terminado, la próxima es desde el principio
  assert.equal(obbyLevel(), 0)
  store.set("ts-obby", "99")
  enterObby(1000)
  assert.equal(obbyLevel(), 0)
  store.set("ts-obby", "3")
  enterObby(1000)
  restartObby()
  assert.deepEqual([obbyLevel(), obbyView().ms, store.get("ts-obby")], [0, 0, "0"])
})

test("una plataforma pisada se cae con quien se queda, y después vuelve; los puntos de control no", () => {
  store.clear()
  enterObby(1000)
  let t = play(30, 1000, ROWS + 1)
  const [x, z] = [obbyBody().x, obbyBody().z]
  let ms = 0
  while (playObby((t += 33), 0, 0, 0) !== "fell") ms += 33
  assert.ok(ms > LEVELS[1].hold && ms < LEVELS[1].hold + 1500, `${ms} ms`)
  assert.equal(obbyFloor(x, z), BASE[1]) // al volver al punto de control está otra vez en su lugar
  for (let k = 0; k < 300; k++) assert.equal(playObby((t += 33), 0, 0, 0), null)
  // Pisada y dejada atrás: se cae sola y a los pocos segundos vuelve
  t = play(30, t, ROWS + 2)
  const at = (sec) => {
    for (let k = 0; k < sec * 30; k++) playObby((t += 33), 0, 0, 0)
    return obbyFloor(padOf(ROWS + 1, t).x, -(ROWS + 1) * GAP)
  }
  assert.equal(at(1.5), null)
  assert.equal(at(3), BASE[1])
})

test("entre plataformas hay vacío, y una que se mueve se lleva a quien está parado", () => {
  enterObby(1000)
  for (let r = 0; r < LAST; r++) assert.equal(obbyFloor(padOf(r, 1000).x, -(r + 0.5) * GAP), null)
  enterObby(1000)
  let t = play(30, 1000, 4 * ROWS + 1)
  const x = obbyBody().x - padOf(4 * ROWS + 1, t).x
  for (let k = 0; k < 60; k++) playObby((t += 33), 0, 0, 0) // 2 s: todavía aguanta
  assert.ok(!obbyBody().air && Math.abs(obbyBody().x - padOf(4 * ROWS + 1, t).x - x) < 0.3)
})
