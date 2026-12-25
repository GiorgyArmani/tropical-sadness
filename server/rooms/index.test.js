import { test } from "node:test"
import assert from "node:assert/strict"
import WebSocket from "ws"
import { boardOf, move, newPit } from "./ladrillos.js"

process.env.ALLOWED_ORIGINS = "https://ejemplo.test"
process.env.TOURNEY_KEY = "clave-de-prueba"
const KEY = process.env.TOURNEY_KEY
const { rooms, domAuto, start, cleanNick, cleanPos, cleanLook, cleanSay, cleanLoop, ROOM_MAX, EVENT_MAX, roomMax } = await import("./index.js")
const PORT = 18080
const URL = `ws://127.0.0.1:${PORT}`

// Un cliente que guarda lo que le llega y deja esperar un mensaje de cierto tipo
const client = (origin = "https://ejemplo.test") =>
  new Promise((ok, fail) => {
    const ws = new WebSocket(URL, { origin })
    const inbox = []
    const waiters = []
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString())
      inbox.push(m)
      for (const w of [...waiters]) if (w.pred(m)) (waiters.splice(waiters.indexOf(w), 1), w.ok(m))
    })
    ws.on("open", () =>
      ok({
        ws,
        inbox,
        send: (m) => ws.send(JSON.stringify(m)),
        next: (pred) => {
          const found = inbox.find(pred)
          if (found) return Promise.resolve(found)
          return new Promise((ok2, fail2) => {
            waiters.push({ pred, ok: ok2 })
            setTimeout(() => fail2(new Error("no llegó")), 2000)
          })
        },
      }),
    )
    ws.on("unexpected-response", (_req, res) => fail(new Error(String(res.statusCode))))
    ws.on("error", fail)
  })

test("salas", async (t) => {
  const { stop } = start(PORT)
  t.after(stop)

  await t.test("dos personas se ven y se mueven", async () => {
    const a = await client()
    const b = await client()
    const look = { body: 1, hair: 0, dress: 2, wings: 3, crown: 1, tail: 0, skin: 4, cloth: 5, hairColor: 0, glow: 3 }
    a.send({ t: "hi", scene: "niebla", nick: "ana", look })
    const wa = await a.next((m) => m.t === "welcome")
    b.send({ t: "hi", scene: "niebla", nick: "beto" })
    const wb = await b.next((m) => m.t === "welcome")
    assert.equal(wa.room, wb.room)
    a.send({ t: "p", x: 1, y: 0, z: -5, yaw: 0.5, walk: 2, pose: 1 }) // corriendo y agachado
    const j = await b.next((m) => m.t === "join" && m.id === wa.id)
    assert.equal(j.nick, "ana")
    assert.deepEqual(j.look, { ...look, hand: 0, face: 0, mark: 0, eyes: 0, neck: 0, legs: 0, streak: 0, beard: 0, blush: 0, gaze: 0 }) // un avatar de antes (sin mano, cara ni atributos) llega con todo vacío
    const s = await b.next((m) => m.t === "s" && m.p.some((r) => r[0] === wa.id))
    assert.deepEqual(s.p.find((r) => r[0] === wa.id), [wa.id, 1, 0, -5, 0.5, 2, 1])
    a.ws.close()
    await b.next((m) => m.t === "leave" && m.id === wa.id)
    b.ws.close()
  })

  await t.test("lo que se escribe en el chat llega a los demás de la sala", async () => {
    const a = await client()
    const b = await client()
    a.send({ t: "hi", scene: "cresta", nick: "ana" })
    const wa = await a.next((m) => m.t === "welcome")
    b.send({ t: "hi", scene: "cresta", nick: "beto" })
    await b.next((m) => m.t === "welcome")
    a.send({ t: "say", text: "antes de aparecer" }) // sin posición todavía: nadie lo ve, no se reparte
    a.send({ t: "p", x: 0, y: 5, z: -9, yaw: 0, walk: 0, pose: 2 })
    await b.next((m) => m.t === "join" && m.id === wa.id)
    a.send({ t: "say", text: "  hola\u0000  mundo  " })
    const s = await b.next((m) => m.t === "say")
    assert.deepEqual(s, { t: "say", id: wa.id, text: "hola mundo" })
    a.send({ t: "say", text: "muy seguido" }) // antes de SAY_MS: se descarta
    // Ni lo dicho antes de aparecer ni lo muy seguido llegan (next espera 2 s y falla)
    await assert.rejects(b.next((m) => m.t === "say" && m.text !== "hola mundo"), /no llegó/)
    a.ws.close()
    b.ws.close()
  })

  await t.test("un loop compartido llega a la sala y a quien entra después", async () => {
    const loop = { bpm: 92, swing: 2, bars: 1, hits: [[0, 0, 1], [2, 4, 0.5]], pads: [[0, 0, 1, 1, 0.6]] }
    const a = await client()
    const b = await client()
    a.send({ t: "hi", scene: "estudio", nick: "ana" })
    await a.next((m) => m.t === "welcome")
    b.send({ t: "hi", scene: "estudio", nick: "beto" })
    await b.next((m) => m.t === "welcome")
    a.send({ t: "loop", loop })
    const got = await b.next((m) => m.t === "loop")
    assert.equal(got.nick, "ana")
    assert.deepEqual(got.loop, loop)
    await a.next((m) => m.t === "loop") // también vuelve a quien lo mandó
    a.send({ t: "loop", loop: { ...loop, bpm: 100 } }) // antes de LOOP_MS: se descarta
    await assert.rejects(b.next((m) => m.t === "loop" && m.loop.bpm === 100), /no llegó/)
    const c = await client()
    c.send({ t: "hi", scene: "estudio", nick: "caro" })
    const wc = await c.next((m) => m.t === "welcome")
    assert.equal(wc.loops.length, 1)
    assert.deepEqual(wc.loops[0].loop, loop)
    // Los parlantes: solo loops de la lista; suena para todos y quien llega después lo sabe
    b.send({ t: "play", key: "no-existe" })
    b.send({ t: "play", key: got.key })
    const on = await c.next((m) => m.t === "play")
    assert.deepEqual(on, { t: "play", key: got.key, nick: "beto" })
    const d = await client()
    d.send({ t: "hi", scene: "estudio", nick: "dani" })
    const wd = await d.next((m) => m.t === "welcome")
    assert.deepEqual(wd.playing, { key: got.key, nick: "beto" })
    // Las hallacas de la mesa: se cuentan por sala, con un tope de una cada 15 s por persona
    d.send({ t: "hallaca" })
    d.send({ t: "hallaca" })
    const h = await b.next((m) => m.t === "hallaca")
    assert.deepEqual(h, { t: "hallaca", n: 1, nick: "dani" })
    const e = await client()
    e.send({ t: "hi", scene: "estudio", nick: "eli" })
    assert.equal((await e.next((m) => m.t === "welcome")).hallacas, 1)
    e.ws.close()
    for (const x of [a, b, c, d]) x.ws.close()
  })

  await t.test("un fuego artificial lo ven los demás de la sala, con un tope por persona", async () => {
    const a = await client()
    const b = await client()
    for (const [c, nick] of [[a, "ana"], [b, "beto"]]) {
      c.send({ t: "hi", scene: "cresta", nick })
      await c.next((m) => m.t === "welcome")
    }
    b.send({ t: "p", x: 1, y: 0, z: 0, yaw: 0, walk: 0, pose: 0 })
    a.send({ t: "fuego", yaw: 0, s: 1 }) // todavía no dijo dónde está: se descarta
    a.send({ t: "p", x: 0, y: 0, z: 0, yaw: 0, walk: 0, pose: 0 })
    a.send({ t: "fuego", yaw: "x", s: 2 })
    a.send({ t: "fuego", yaw: 0, s: 1000 })
    a.send({ t: "fuego", yaw: 1.234, s: 7 })
    a.send({ t: "fuego", yaw: 0, s: 8 }) // muy seguido
    a.send({ t: "say", text: "listo" })
    const { id } = await b.next((m) => m.t === "join")
    await b.next((m) => m.t === "say")
    assert.deepEqual(b.inbox.filter((m) => m.t === "fuego"), [{ t: "fuego", id, yaw: 1.23, s: 7 }])
    for (const x of [a, b]) x.ws.close()
  })

  await t.test("dos personas juegan dominó en la misma mesa del bodegón", async () => {
    const a = await client()
    const b = await client()
    for (const [c, nick] of [[a, "ana"], [b, "beto"]]) {
      c.send({ t: "hi", scene: "bodegon", nick })
      await c.next((m) => m.t === "welcome")
      c.send({ t: "p", x: 2, y: 0, z: -1, yaw: 0, walk: 0, pose: 0 })
    }
    a.send({ t: "dom", a: "sit", table: 9 }) // no existe: se descarta
    a.send({ t: "dom", a: "sit", table: 0 })
    const va = await a.next((m) => m.t === "dom" && m.view)
    assert.equal(va.view.you, 0)
    assert.equal(va.view.hand, null) // sentarse no reparte: se espera a los demás
    b.send({ t: "dom", a: "sit", table: 0 })
    await b.next((m) => m.t === "dom" && m.view?.seats[1] === "beto")
    a.send({ t: "dom", a: "start" })
    const vb = await b.next((m) => m.t === "dom" && m.view?.hand)
    va.view = (await a.next((m) => m.t === "dom" && m.view?.hand)).view
    assert.deepEqual(vb.view.seats, ["ana", "beto", null, null])
    assert.equal(vb.view.hand.all, null) // las fichas de los demás no se ven
    assert.equal(new Set([...va.view.hand.mine, ...vb.view.hand.mine].map((t) => t.join())).size, 14)
    // Quien tiene el turno juega una ficha que casa (la mesa está vacía o le toca al bot): a los dos les llega la jugada
    const g = vb.view.hand
    const who = g.turn === 0 ? a : g.turn === 1 ? b : null
    if (who && !g.line.length) {
      const mine = g.turn === 0 ? va.view.hand.mine : g.mine
      who.send({ t: "dom", a: "play", tile: mine[0], side: 1 })
      const seen = await (who === a ? b : a).next((m) => m.t === "dom" && m.view?.hand?.line.length === 1)
      assert.deepEqual(seen.view.hand.last.tile, mine[0])
    } else await b.next((m) => m.t === "dom" && m.view?.hand?.line.length >= 1) // jugó un bot
    // Al irse uno, su puesto queda para un bot y al otro le llega la mesa sin él
    b.ws.close()
    await a.next((m) => m.t === "dom" && m.view.seats[1] === null)
    a.send({ t: "dom", a: "stand" })
    await a.next((m) => m.t === "dom" && m.table === null)
    a.ws.close()
  })

  await t.test("una sala llena abre otra", async () => {
    const clients = []
    const rooms = []
    for (let i = 0; i <= ROOM_MAX; i++) {
      const c = await client()
      c.send({ t: "hi", scene: "escalera", nick: `p${i}` })
      rooms.push((await c.next((m) => m.t === "welcome")).room)
      clients.push(c)
    }
    assert.equal(rooms.filter((r) => r === 1).length, ROOM_MAX)
    assert.equal(rooms[ROOM_MAX], 2)
    for (const c of clients) c.ws.close()
  })

  await t.test("el anfiteatro admite más gente por sala", () => {
    assert.equal(roomMax("anfiteatro"), EVENT_MAX)
    assert.equal(roomMax("escalera"), ROOM_MAX)
  })

  await t.test("un torneo de dominó: clave, inscripción, mesa para el cruce, reconexión y campeón", async () => {
    const enterRoom = async (nick) => {
      const c = await client()
      c.send({ t: "hi", scene: "bodegon", nick })
      await c.next((m) => m.t === "welcome")
      c.send({ t: "p", x: 2, y: 0, z: -1, yaw: 0, walk: 0, pose: 0 })
      return c
    }
    const a = await enterRoom("ana")
    const b = await enterRoom("beto")
    const c = await enterRoom("caro")
    a.send({ t: "tor", a: "open", key: "mala", goal: 50 })
    assert.equal((await a.next((m) => m.t === "tor")).err, "key")
    a.send({ t: "tor", a: "open", key: KEY, goal: 60 }) // esa meta no existe: se descarta
    a.send({ t: "tor", a: "open", key: KEY, goal: 50 })
    assert.equal((await c.next((m) => m.t === "tor" && m.view)).view.goal, 50)
    a.send({ t: "tor", a: "go", key: KEY })
    assert.equal((await a.next((m) => m.t === "tor" && m.err === "pairs")).err, "pairs") // sin parejas no arranca
    a.send({ t: "tor", a: "join" })
    await a.next((m) => m.t === "tor" && m.view?.pairs.length === 1)
    b.send({ t: "tor", a: "join", mate: "ana" })
    c.send({ t: "tor", a: "join" })
    await a.next((m) => m.t === "tor" && m.view?.pairs.length === 2 && m.view.pairs[0][1] === "beto")
    c.send({ t: "tor", a: "go", key: "mala" }) // sin la clave no se arranca
    assert.equal((await c.next((m) => m.t === "tor" && m.err)).err, "key")
    a.send({ t: "tor", a: "go", key: KEY })
    // A cada quien lo sientan en la mesa de su cruce, la pareja frente a frente, y la partida va a lo que eligió el organizador
    const called = await b.next((m) => m.t === "dom" && m.call)
    assert.equal(called.table, 0)
    assert.equal(called.view.match, true)
    assert.equal(called.view.goal, 50)
    const full = await c.next((m) => m.t === "dom" && m.view?.seats.filter(Boolean).length === 3)
    const seat = (n) => full.view.seats.indexOf(n)
    assert.equal((seat("ana") + 2) % 4, seat("beto"))
    assert.equal(full.view.seats[(seat("caro") + 2) % 4], null) // caro juega con un bot
    const on = await c.next((m) => m.t === "tor" && m.view?.phase === "on")
    assert.deepEqual(on.view.rounds.map((r) => r.length), [1])
    assert.equal(on.view.rounds[0][0].table, 0)
    // En un cruce no se cambia de puesto, y quien no juega ahí mira
    c.send({ t: "dom", a: "sit", table: 0, seat: (seat("caro") + 2) % 4 })
    const d = await enterRoom("dani")
    assert.ok((await d.next((m) => m.t === "tor")).view) // quien llega ve el torneo
    d.send({ t: "dom", a: "sit", table: 0 })
    const watching = await d.next((m) => m.t === "dom" && m.view)
    assert.equal(watching.view.you, -1)
    assert.equal(watching.view.seats[seat("caro")], "caro")
    // Se le cae la conexión a ana: al volver (otra conexión, el mismo nick) la sientan otra vez en su puesto
    a.ws.close()
    await b.next((m) => m.t === "dom" && m.view.seats[seat("ana")] === null)
    const a2 = await enterRoom("ana")
    assert.equal((await a2.next((m) => m.t === "dom" && m.call)).view.you, seat("ana"))
    // La partida entera, jugando el bot por todos: la pareja que gana es la campeona y la mesa queda libre
    const room = rooms.get("bodegon#1")
    for (let i = 0; room.tourney.phase === "on"; i++) {
      assert.ok(i < 5000)
      domAuto(room, 0)
    }
    const done = await b.next((m) => m.t === "tor" && m.view?.phase === "done")
    const side = done.view.rounds[0][0].win
    assert.equal(done.view.champ, done.view.rounds[0][0].p[side])
    assert.equal(done.view.pairs[done.view.champ].includes("ana"), seat("ana") % 2 === side)
    // Terminado el cruce, la mesa queda vacía y a quienes estaban (jugando o mirando) los mandan a la pizarra
    assert.equal(room.tables[0].match, undefined)
    assert.equal(room.tables[0].hand, null)
    for (const x of [a2, b, c, d]) await x.next((m) => m.t === "dom" && m.done)
    a2.send({ t: "tor", a: "end", key: KEY })
    assert.equal((await d.next((m) => m.t === "tor" && m.view === null)).view, null)
    for (const x of [a2, b, c, d]) x.ws.close()
  })

  await t.test("entre cruces del torneo se espera en la pizarra, y la final sienta a los ganadores", async () => {
    const nicks = ["ana", "beto", "caro", "dani"]
    const cs = {}
    for (const nick of nicks) {
      const c = (cs[nick] = await client())
      c.send({ t: "hi", scene: "bodegon", nick })
      await c.next((m) => m.t === "welcome")
      c.send({ t: "p", x: 2, y: 0, z: -1, yaw: 0, walk: 0, pose: 0 })
    }
    cs.ana.send({ t: "tor", a: "open", key: KEY, goal: 50 })
    await cs.dani.next((m) => m.t === "tor" && m.view)
    for (const nick of nicks) cs[nick].send({ t: "tor", a: "join" })
    await cs.ana.next((m) => m.t === "tor" && m.view?.pairs.length === 4)
    cs.ana.send({ t: "tor", a: "go", key: KEY })
    for (const nick of nicks) await cs[nick].next((m) => m.t === "dom" && m.call)
    const room = [...rooms.values()].find((r) => r.tourney)
    const finish = (r, m, k) => {
      for (let i = 0; room.tourney.rounds[r][m].win === null; i++) {
        assert.ok(i < 5000)
        domAuto(room, k)
      }
      const x = room.tourney.rounds[r][m]
      return [room.tourney.pairs[x.p[x.win]][0], room.tourney.pairs[x.p[1 - x.win]][0]]
    }
    const seated = (nick) => room.tables.findIndex((tb) => tb.seats.some((s) => s?.nick === nick))
    // La primera semifinal: los dos a la pizarra, sin mesa, mientras la otra sigue
    const [w1, l1] = finish(0, 0, 0)
    for (const n of [w1, l1]) {
      await cs[n].next((m) => m.t === "dom" && m.done)
      assert.equal(seated(n), -1)
    }
    // La segunda: su ganador y el de la primera quedan sentados en la final; solo el que perdió va a la pizarra
    const [w2, l2] = finish(0, 1, 1)
    await cs[l2].next((m) => m.t === "dom" && m.done)
    assert.equal(seated(l2), -1)
    const k = room.tourney.rounds[1][0].table
    assert.equal(seated(w1), k)
    assert.equal(seated(w2), k)
    await assert.rejects(cs[w2].next((m) => m.t === "dom" && m.done), /no llegó/)
    for (const nick of nicks) cs[nick].ws.close()
  })

  await t.test("un duelo de ladrillos: se juntan dos, el servidor lleva los pozos, y gana quien queda", async () => {
    const enter = async (nick, scene = "arcade") => {
      const c = await client()
      c.send({ t: "hi", scene, nick })
      await c.next((m) => m.t === "welcome")
      return c
    }
    const duel = async (na, nb) => {
      const [a, b] = [await enter(na), await enter(nb)]
      a.send({ t: "vs", a: "find" })
      a.send({ t: "vs", a: "find" }) // dos veces: nadie juega contra sí mismo
      b.send({ t: "vs", a: "find" })
      const [ga, gb] = [await a.next((m) => m.a === "go"), await b.next((m) => m.a === "go")]
      assert.deepEqual([ga.foe, gb.foe, ga.seed], [nb, na, gb.seed])
      return [a, b, ga.seed]
    }
    // Quien esté en otra sala se entera de que alguien espera rival, y de que ya no
    const far = await enter("lejos", "niebla")
    const w = await enter("walter")
    w.send({ t: "vs", a: "find" })
    assert.equal((await far.next((m) => m.a === "wait")).nick, "walter")
    const late = await enter("tarde", "isla")
    assert.equal((await late.next((m) => m.a === "wait")).nick, "walter")
    w.send({ t: "vs", a: "quit" })
    await far.next((m) => m.a === "wait" && m.nick === null)
    // Jugadas de verdad: el rival ve el mismo pozo que sale de repetirlas, y pierde quien llena el suyo
    const [a, b, seed] = await duel("ana", "beto")
    const pit = newPit(seed)
    move(pit, "h")
    a.send({ t: "vs", a: "ops", ops: "h", n: 0 })
    assert.equal((await b.next((m) => m.a === "board")).board, boardOf(pit))
    while (!pit.over) {
      move(pit, "h")
      a.send({ t: "vs", a: "ops", ops: "h", n: 0 })
    }
    assert.equal((await b.next((m) => m.a === "end")).won, true)
    assert.equal((await a.next((m) => m.a === "end")).won, false)
    // Lo imposible hace perder: algo que no es una jugada, seguir después de fijar la pieza, y filas que nadie mandó
    const fakes = [{ ops: "<script>", n: 0 }, { ops: "hh", n: 0 }, { ops: "h", n: 4 }]
    for (const [i, fake] of fakes.entries()) {
      const [x, y] = await duel(`x${i}`, `y${i}`)
      x.send({ t: "vs", a: "ops", ...fake })
      assert.equal((await y.next((m) => m.a === "end")).won, true)
      x.ws.close()
      y.ws.close()
    }
    // Quien se va a mitad del duelo lo pierde, y quien se va esperando no deja un rival fantasma
    const c = await enter("caro")
    const d = await enter("dani")
    c.send({ t: "vs", a: "find" })
    d.send({ t: "vs", a: "find" })
    await c.next((m) => m.a === "go")
    d.ws.close()
    assert.equal((await c.next((m) => m.a === "end")).won, true)
    const e = await enter("eli")
    e.send({ t: "vs", a: "find" })
    e.send({ t: "vs", a: "quit" })
    const f = await enter("fer")
    f.send({ t: "vs", a: "find" })
    await assert.rejects(f.next((m) => m.a === "go"), /no llegó/)
    for (const x of [a, b, c, e, f, w, far, late]) x.ws.close()
  })

  await t.test("otro dominio no entra", async () => {
    await assert.rejects(client("https://malo.test"), /403/)
  })
})

test("limpieza de datos", () => {
  assert.equal(cleanNick("  hola mundo\u0000xx  "), "holamundoxx")
  assert.equal(cleanNick(""), "anon")
  assert.equal(cleanNick({}), "anon")
  assert.equal(cleanPos({ x: NaN, y: 0, z: 0, yaw: 0, walk: 0 }), null)
  assert.equal(cleanPos({ x: "1", y: 0, z: 0, yaw: 0, walk: 0 }), null)
  assert.equal(cleanPos({ x: 1e9, y: 0, z: 0, yaw: 0, walk: 5 }).x, 2000)
  assert.equal(cleanPos({ x: 0, y: 0, z: 0, yaw: 0, walk: 5 }).walk, 2)
  assert.equal(cleanPos({ x: 0, y: 0, z: 0, yaw: 0, walk: 0, pose: 10 }).pose, 0)
  assert.equal(cleanPos({ x: 0, y: 0, z: 0, yaw: 0, walk: 0, pose: 8 }).pose, 8) // esfera, en el espectrograma
  assert.equal(cleanPos({ x: 0, y: 0, z: 0, yaw: 0, walk: 0, pose: 6 }).pose, 6) // tocando el sampler
  assert.equal(cleanPos({ x: 0, y: 0, z: 0, yaw: 0, walk: 0, pose: 4 }).pose, 4) // baila
  assert.equal(cleanPos({ x: 0, y: 0, z: 0, yaw: 0, walk: 0, pose: 2.5 }).pose, 0)
  const ok = { body: 1, hair: 3, dress: 3, wings: 3, crown: 3, tail: 1, skin: 4, cloth: 5, hairColor: 5, glow: 5 }
  const none = { mark: 0, eyes: 0, neck: 0, legs: 0, streak: 0, beard: 0, blush: 0, gaze: 0 } // los atributos, vacíos
  assert.deepEqual(cleanLook({ ...ok, extra: "x" }), { ...ok, hand: 0, face: 0, ...none })
  assert.equal(cleanLook({ ...ok, beard: 4, eyes: 13 })?.beard, 4) // barba larga y ojos de dos colores
  assert.equal(cleanLook({ ...ok, beard: 7 }), null)
  assert.equal(cleanLook({ ...ok, hand: 1 })?.hand, 1) // con la hallaca en la mano
  assert.equal(cleanLook({ ...ok, hand: 4 })?.hand, 4) // el farol de la orilla
  assert.equal(cleanLook({ ...ok, hand: 5, face: 2 })?.face, 2) // el porro y la máscara con hojas
  assert.equal(cleanLook({ ...ok, hand: 6 })?.hand, 6) // la cerveza del bodegón
  assert.equal(cleanLook({ ...ok, hand: 7 })?.hand, 7) // la caja de regalo de la navidad
  assert.equal(cleanLook({ ...ok, hand: 8 }), null)
  assert.equal(cleanLook({ ...ok, face: 3 })?.face, 3) // la máscara de conejo
  assert.equal(cleanLook({ ...ok, face: 5 })?.face, 5) // los lentes amarillos
  assert.equal(cleanLook({ ...ok, face: 6 }), null)
  assert.equal(cleanLook({ ...ok, wings: 8 })?.wings, 8) // serafín
  assert.equal(cleanLook({ ...ok, wings: 9 }), null)
  assert.equal(cleanLook({ ...ok, body: 4 })?.body, 4) // complexión ancha
  assert.equal(cleanLook({ ...ok, body: 5 }), null)
  assert.equal(cleanLook({ ...ok, crown: 7, wings: 7 })?.crown, 7) // astas de reno y bufanda
  assert.equal(cleanLook({ ...ok, dress: 7 })?.dress, 7) // short
  assert.equal(cleanLook({ ...ok, dress: 8 }), null)
  assert.equal(cleanLook({ ...ok, hair: 1.5 }), null)
  assert.equal(cleanLook({ ...ok, glow: "1" }), null)
  assert.equal(cleanLook(null), null)
  assert.equal(cleanSay("  a\n\tb  "), "a b")
  assert.equal(cleanSay("x".repeat(300)).length, 200)
  const loop = { bpm: 90, swing: 0, bars: 2, hits: [[63, 31, 0.333]], pads: [[63, -12, 0, 1, 0.5]] }
  assert.deepEqual(cleanLoop(loop).hits, [[63, 31, 0.33]])
  assert.equal(cleanLoop({ ...loop, bars: 3 }), null)
  assert.equal(cleanLoop({ ...loop, bpm: 300 }), null)
  assert.equal(cleanLoop({ ...loop, hits: [[0, 32, 1]] }), null) // paso fuera de 2 compases
  assert.equal(cleanLoop({ ...loop, hits: [[64, 0, 1]] }), null)
  assert.equal(cleanLoop({ ...loop, hits: Array(1025).fill([0, 0, 1]) }), null)
  assert.equal(cleanLoop({ ...loop, pads: [[0, 13, 0, 1, 1]] }), null)
  assert.equal(cleanSay(42), "")
})
