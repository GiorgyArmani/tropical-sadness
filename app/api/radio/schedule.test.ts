// node --experimental-strip-types --test app/api/radio/schedule.test.ts
import { test } from "node:test"
import assert from "node:assert/strict"
// @ts-ignore: node --experimental-strip-types necesita la extensión .ts
import { buildDay, onAir, DAY, type Track, type Kind } from "./schedule.ts"

const mk = (kind: Kind, n: number, dur: number): Track[] =>
  Array.from({ length: n }, (_, i) => ({ key: `${kind}/${i}.mp3`, kind, dur, title: `${kind} ${i}`, artist: "" }))
const tracks = [...mk("song", 40, 200), ...mk("cortina", 5, 8), ...mk("publicidad", 6, 30), ...mk("skit", 4, 45), ...mk("entrevista", 2, 300)]

test("el mismo día da la misma lista y cubre las 24 horas sin huecos", () => {
  const a = buildDay(tracks, 20000)
  assert.deepEqual(a, buildDay(tracks, 20000))
  assert.notDeepEqual(a.map((s) => s.track.key), buildDay(tracks, 20001).map((s) => s.track.key))
  for (let i = 1; i < a.length; i++) assert.equal(a[i].start, a[i - 1].start + a[i - 1].track.dur)
  assert.ok(a.at(-1)!.start + a.at(-1)!.track.dur >= DAY)
  for (const k of ["cortina", "publicidad", "skit", "entrevista"]) assert.ok(a.some((s) => s.track.kind === k), k)
  // Toda pieza que no es canción ni cortina va entre cortinas
  a.forEach((s, i) => {
    if (s.track.kind !== "song" && s.track.kind !== "cortina") {
      assert.equal(a[i - 1].track.kind, "cortina")
      assert.equal(a[i + 1].track.kind, "cortina")
    }
  })
  // Nunca dos temas iguales seguidos dentro de un mazo
  const songs = a.filter((s) => s.track.kind === "song").map((s) => s.track.key)
  assert.equal(new Set(songs.slice(0, 40)).size, 40)
})

test("onAir ubica el instante dentro del tema y corta a la medianoche", () => {
  const now = Date.UTC(2026, 11, 5, 18, 0, 0)
  const air = onAir(tracks, now)!
  assert.ok(air.start <= now && now < air.end)
  const mid = Date.UTC(2026, 11, 6, 4, 0, 0) // medianoche en Venezuela
  assert.ok(onAir(tracks, mid - 1000)!.end <= mid)
  assert.equal(onAir([], now), null)
})
