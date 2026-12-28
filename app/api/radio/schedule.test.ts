// node --experimental-strip-types --test app/api/radio/schedule.test.ts
import { test } from "node:test"
import assert from "node:assert/strict"
// @ts-ignore: node --experimental-strip-types necesita la extensión .ts
import { buildDay, onAir, ANCHOR, ARTIST_GAP, DAY, GAP, artistsOf, type Track, type Kind } from "./schedule.ts"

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
  // Toda pieza que no es canción ni cortina va entre cortinas (la de cierre puede caer pasada la medianoche, en el día siguiente)
  a.forEach((s, i) => {
    if (s.track.kind !== "song" && s.track.kind !== "cortina" && i < a.length - 1) {
      assert.equal(a[i - 1].track.kind, "cortina")
      assert.equal(a[i + 1].track.kind, "cortina")
    }
  })
  // Nunca dos temas iguales seguidos dentro de un mazo
  const songs = a.filter((s) => s.track.kind === "song").map((s) => s.track.key)
  assert.equal(new Set(songs.slice(0, 40)).size, 40)
})

test("nada se repite antes de su separación, tampoco al pasar la medianoche", () => {
  // Tamaño del catálogo real a diciembre de 2026
  const real = [...mk("song", 241, 218), ...mk("cortina", 3, 14), ...mk("publicidad", 1, 8), ...mk("skit", 8, 143), ...mk("entrevista", 1, 304)]
  const d = ANCHOR + 5
  const slots = [d, d + 1].flatMap((day) => buildDay(real, day).map((s) => ({ ...s, at: day * DAY + s.start })))
  const last = new Map<string, number>()
  for (const s of slots) {
    const prev = last.get(s.track.key)
    // Las piezas de una tanda se eligen al empezarla: pueden arrancar unos minutos después
    if (prev !== undefined && s.track.kind !== "cortina") assert.ok(s.at - prev >= GAP[s.track.kind] - 600, `${s.track.key} a ${s.at - prev} s`)
    last.set(s.track.key, s.at)
  }
  // Nada suena pegado a sí mismo: ni la misma cortina alrededor de una pieza, ni la misma pieza dos veces en una tanda
  slots.forEach((s, i) => assert.ok(i < 2 || slots[i - 2].track.key !== s.track.key, `${s.track.key} repetido en ${i}`))
  // Publicidad y programas (skit o entrevista) no desaparecen: la tanda llega tras 12 temas o más (unos 45 min), y a veces sin programa
  const maxGap = (kinds: Kind[]) => {
    const at = slots.filter((s) => kinds.includes(s.track.kind)).map((s) => s.at)
    return Math.max(...at.slice(1).map((x, i) => x - at[i]))
  }
  // Con una sola publicidad, vuelve en cuanto se cumple su separación (más una tanda o dos)
  assert.ok(maxGap(["publicidad"]) < GAP.publicidad + 3600, `publicidad cada ${maxGap(["publicidad"])} s`)
  assert.ok(maxGap(["skit", "entrevista"]) < 7200, `programas cada ${maxGap(["skit", "entrevista"])} s`)
  // Es determinista sin importar desde dónde se pida: armar el día d+1 desde cero da lo mismo
  const before = slots.filter((s) => s.at >= (d + 1) * DAY).map((s) => s.track.key)
  assert.deepEqual(buildDay([...real], d + 1).map((s) => s.track.key), before)
})

test("los temas de un mismo artista quedan repartidos", () => {
  assert.deepEqual(artistsOf("03. Questyn"), ["questyn"])
  assert.deepEqual(artistsOf("2) TSB (the boys) feat. Yizu x 1xxe"), ["tsb", "yizu", "1xxe"])
  assert.deepEqual(artistsOf("6to Sentido"), ["6to sentido"])
  assert.deepEqual(artistsOf("01"), [])
  // 30 temas de A (con número de pista o en colaboración), 12 de B y 200 sueltos; a mitad del día entran 10 más de B
  const who = (i: number) => (i < 30 ? ["A", `0${i} A`, "A & Z"][i % 3] : i < 42 ? "B" : i >= 242 ? "B" : `s${i}`)
  const added = ((ANCHOR + 1) * DAY + 4 * 3600 + 43200) * 1000
  const list = mk("song", 252, 218).map((x, i) => ({ ...x, artist: who(i), ...(i >= 242 ? { added } : {}) }))
  const slots = [0, 1, 2, 3, 4].flatMap((d) => buildDay(list, ANCHOR + d).map((s) => ({ at: (ANCHOR + d) * DAY + s.start, who: artistsOf(s.track.artist) })))
  const a = slots.filter((s) => s.who.includes("a")).map((s) => s.at)
  const b = slots.filter((s) => s.who.includes("b")).map((s) => s.at)
  for (const l of [a, b]) l.slice(1).forEach((x, i) => assert.ok(x - l[i] >= ARTIST_GAP, `a ${x - l[i]} s`))
  // Repartidos de verdad: A suena cada media hora larga, sin tramos de muchas horas sin él
  assert.ok(Math.max(...a.slice(1).map((x, i) => x - a[i])) < 3 * 3600)
})

test("subir o borrar algo no cambia lo que ya sonó ni lo que suena", () => {
  const base = [...mk("song", 241, 218), ...mk("cortina", 3, 14), ...mk("publicidad", 1, 8), ...mk("skit", 8, 143), ...mk("entrevista", 1, 304)]
  const now = Date.UTC(2026, 11, 9, 20, 0, 0) // 4 p. m. en Venezuela
  const day = Math.floor((now / 1000 - 4 * 3600) / DAY)
  const sec = now / 1000 - 4 * 3600 - day * DAY
  const before = buildDay(base, day).map((s) => [s.track.key, s.start])
  // Llegan skits y un tema nuevos, y se borra un skit, todo en este momento
  const upd = [
    ...base.map((x) => (x.key === "skit/3.mp3" ? { ...x, removed: now } : x)),
    ...mk("skit", 12, 140).slice(8).map((x) => ({ ...x, added: now })),
    { ...mk("song", 242, 200)[241], added: now },
  ]
  const after = buildDay(upd, day).map((s) => [s.track.key, s.start])
  const cut = (l: (string | number)[][]) => l.filter((s) => (s[1] as number) <= sec + 600)
  assert.deepEqual(cut(after), cut(before)) // lo que sonó, lo que suena y los próximos 10 minutos, iguales
  assert.equal(onAir(upd, now)!.track.key, onAir(base, now)!.track.key)
  // Después sí entran: los skits nuevos suenan hoy, y el borrado ya no
  const later = buildDay(upd, day).filter((s) => s.start > sec + 600)
  assert.ok(later.some((s) => /skit\/(8|9|10|11)\.mp3/.test(s.track.key)), "entran los skits nuevos")
  assert.ok(!later.some((s) => s.track.key === "skit/3.mp3"), "el borrado no vuelve")
})

test("onAir ubica el instante dentro del tema y corta a la medianoche", () => {
  const now = Date.UTC(2026, 11, 5, 18, 0, 0)
  const air = onAir(tracks, now)!
  assert.ok(air.start <= now && now < air.end)
  const mid = Date.UTC(2026, 11, 6, 4, 0, 0) // medianoche en Venezuela
  assert.ok(onAir(tracks, mid - 1000)!.end <= mid)
  assert.equal(onAir([], now), null)
})

test("lo que sigue (como lo pide route.ts) arranca donde termina lo que suena, también a medianoche", () => {
  for (const now of [Date.UTC(2026, 11, 5, 18, 0, 0), Date.UTC(2026, 11, 6, 4, 0, 0) - 1000]) {
    const air = onAir(tracks, now)!
    const next = onAir(tracks, air.end + 1)!
    assert.notEqual(next.track.key, air.track.key)
    assert.ok(Math.abs(next.start - air.end) < 2, `hueco de ${next.start - air.end} ms`)
  }
})
