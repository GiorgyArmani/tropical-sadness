// node --experimental-strip-types --test components/ascii3d/fuegos.test.mjs
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"

registerHooks({ resolve: (s, c, next) => next(s.endsWith("/math") ? `${s}.ts` : s, c) })
const { LIFE_MS, RISE_MS, newFuego, sparksOf } = await import("./fuegos.ts")

test("sube delante de quien lo lanza, se abre alrededor de su punto y se apaga", () => {
  for (const outdoor of [true, false]) {
    const f = newFuego(1000, [5, 2, 5], 0, 42, outdoor) // yaw 0 mira hacia -z
    assert.ok(f.to[2] < f.from[2] && f.from[2] < 5 && f.to[1] > 4)
    assert.deepEqual(sparksOf(f, 1000)[0].pos, f.from)
    const open = sparksOf(f, 1000 + RISE_MS + 700)
    for (const s of open) {
      assert.ok(Math.hypot(...s.pos.map((v, i) => v - f.to[i])) <= f.r * 1.1)
      assert.ok(s.a > 0 && s.a <= 1)
    }
    assert.ok(Math.max(...open.map((s) => s.pos[0])) > f.to[0] && Math.min(...open.map((s) => s.pos[0])) < f.to[0])
    assert.equal(sparksOf(f, 1000 + LIFE_MS).length, 0)
    assert.deepEqual(sparksOf(newFuego(1000, [5, 2, 5], 0, 42, outdoor), 3000), sparksOf(f, 3000)) // todos ven el mismo
  }
})
