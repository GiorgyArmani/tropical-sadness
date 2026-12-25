// Salas en vivo de /3d: cada persona manda dónde está y el servidor lo reparte a las demás de su sala.
//
// Todo vive en memoria (nada va a la base): si el servidor se reinicia, cada navegador se vuelve a
// conectar solo. Una sala es una escena con hasta ROOM_MAX personas; si se llena, se abre otra igual.
//
// Protocolo (JSON):
//   cliente -> { t: "hi", scene, nick, look }                    entrar (o cambiar de escena o de avatar)
//   cliente -> { t: "p", x, y, z, yaw, walk, pose }               dónde está (hasta ~5 por segundo)
//   cliente -> { t: "say", text }                                 lo que escribió en el chat (su burbuja)
//   cliente -> { t: "loop", loop }                                comparte un loop del sampler (ver cleanLoop)
//   cliente -> { t: "hallaca" }                                   terminó una hallaca en la mesa de la navidad (se cuentan por sala)
//   cliente -> { t: "fuego", yaw, s }                             lanza un fuego artificial desde donde está, hacia yaw (s: la semilla, 0..999, para que todos vean el mismo)
//   cliente -> { t: "play", key }                                 pone un loop compartido en los parlantes de la sala (null: los apaga)
//   cliente -> { t: "dom", a: "sit", table, seat? }               se sienta en una mesa de dominó del bodegón (0..TABLES-1), en seat si está libre; llena: mira
//   cliente -> { t: "dom", a: "stand" }                           se levanta (su puesto lo juega un bot)
//   cliente -> { t: "dom", a: "start" }                           reparte la mano siguiente (cualquiera de la mesa)
//   cliente -> { t: "dom", a: "play", tile: [a, b], side }        juega una ficha por una punta (0 izquierda, 1 derecha)
//   cliente -> { t: "dom", a: "pass" }                            pasa (solo si no lleva)
//   cliente -> { t: "tor", a: "join", mate? } / { a: "leave" }      se inscribe en el torneo de dominó (mate: el nick de quien ya abrió pareja) o se sale
//   cliente -> { t: "tor", a: "open", key, goal }                 el organizador abre la inscripción (key: TOURNEY_KEY; goal: uno de GOALS)
//   cliente -> { t: "tor", a: "go", key } / { a: "end", key }     arranca el torneo (sortea las llaves) / lo cancela o lo cierra
//   cliente -> { t: "vs", a: "find" } / { a: "quit" }               busca rival para un duelo de ladrillos (desde el arcade) / deja la espera o abandona el duelo
//   cliente -> { t: "vs", a: "ops", ops, n }                      sus jugadas con una pieza hasta fijarla (ver ladrillos.js) y las filas del rival que le subieron
//   servidor -> { t: "welcome", id, room, players: [Player], loops: [Shared], playing }  al entrar: quiénes están, los loops y el que suena
//   servidor -> { t: "join", ...Player } / { t: "leave", id }     alguien llegó o se fue
//   servidor -> { t: "s", p: [[id, x, y, z, yaw, walk, pose], ...] } posiciones, TICK_MS, solo si cambiaron
//   servidor -> { t: "say", id, text }                            alguien de la sala escribió (a los demás)
//   servidor -> { t: "loop", key, nick, loop }                    alguien compartió un loop (a todos, también a quien lo mandó)
//   servidor -> { t: "hallaca", n, nick }                         alguien hizo una hallaca: ya van n en la mesa (a todos)
//   servidor -> { t: "fuego", id, yaw, s }                        alguien lanzó un fuego artificial (a los demás)
//   servidor -> { t: "play", key, nick }                          lo que suena en los parlantes cambió (a todos)
//   servidor -> { t: "dom", table, view }                         la mesa como la ve cada quien sentado (domino.js viewFor; table null: ya no está sentado)
//                                                                 (con call: true, su cruce del torneo tiene mesa y ya está sentado: la página la abre)
//                                                                 (con done: true, terminó el cruce del torneo que jugaba o miraba: la página pasa a la pizarra)
//   servidor -> { t: "tor", view }                                el torneo de la sala (torneo.js; null: no hay), a todos con cada cambio
//   servidor -> { t: "tor", err }                                 al organizador: "key" (clave mala) o "pairs" (faltan parejas presentes)
//   servidor -> { t: "vs", a: "wait", nick }                      alguien espera rival (null: ya nadie), a todas las salas
//   servidor -> { t: "vs", a: "go", foe, seed }                   apareció rival (foe: su nick): empieza el duelo, con las piezas de seed
//   servidor -> { t: "vs", a: "board", board } / { a: "atk", n }    el pozo del rival / las filas que mandó
//   servidor -> { t: "vs", a: "end", won }                        terminó el duelo
//   (walk: 0 quieto, 1 caminando, 2 corriendo; pose: 0 de pie, 1 agachado, 2 sentado, 3 saluda, 4 baila, 5 celebra,
//    6 tocando el sampler, 7..9 transformado en el espectrograma: cubo, esfera, tetraedro)
//
// Variables: PORT (8080), ALLOWED_ORIGINS (dominios separados por coma; vacío = cualquiera, solo para probar),
// TOURNEY_KEY (la clave del equipo para organizar torneos de dominó; vacía = no hay torneos)

import { createHash, timingSafeEqual } from "node:crypto"
import { createServer } from "node:http"
import { pathToFileURL } from "node:url"
import { WebSocketServer } from "ws"
import { act, auto, humans, newTable, sit, stand, start as startHand, viewFor, waitFor } from "./domino.js"
import { boardOf, move, newPit, newSeed } from "./ladrillos.js"
import { GOALS, begin, enter, newTourney, quit, ready, seatsOf, win } from "./torneo.js"

const PORT = Number(process.env.PORT) || 8080
const ORIGINS = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
export const ROOM_MAX = 40 // igual que MAX_AVATARS en components/ascii3d/engine/avatars.ts: todos los de la sala se ven
// El anfiteatro (los sets en vivo) junta a más gente en una sala; cada quien dibuja solo los MAX_AVATARS más cercanos
export const EVENT_MAX = 100
const EVENT_SCENE = "anfiteatro"
export const roomMax = (scene) => (scene === EVENT_SCENE ? EVENT_MAX : ROOM_MAX)
const TICK_MS = 200
const MAX_CONN = 500 // en total
const MAX_PER_IP = 2 * ROOM_MAX // freno a quien abre muchas (alto: una sala llena en el mismo wifi, o en datos móviles, comparte IP)
const MSG_PER_SEC = 20 // un cliente normal manda ~5; más del doble de esto lo desconecta
const SCENE = /^[a-z][a-z0-9]{0,23}$/ // el pasillo lleva su nivel (pasillo3)
const WORLD = 2000 // metros: nada legítimo está más lejos
const SAY_LEN = 200 // como el chat
const SAY_MS = 1500 // una burbuja cada tanto como mucho (el chat ya tiene su modo lento; esto frena a quien lo saltea)
const LOOP_MS = 5000 // un loop compartido cada tanto como mucho
const LOOPS_KEPT = 6 // los últimos de cada sala, para quien llega después
const PLAY_MS = 2000 // cambiar lo que suena en los parlantes, cada tanto como mucho
const HALLACA_MS = 15000 // hacer una hallaca lleva sus pasos: más seguido que esto es trampa
const HALLACAS_MAX = 99
const FUEGO_MS = 1000 // un fuego artificial cada tanto como mucho (la web espera algo más: components/ascii3d/fuegos.ts)
const TABLES = 3 // las mesas de dominó del bodegón (components/ascii3d/scenes/bodegon.ts)
const DOM_SCENE = "bodegon"
const VS_SCENE = "arcade"
const OPS = /^[lrusgh]{1,2000}$/ // las jugadas de una pieza (las reglas: ladrillos.js)
const OWED_MS = 10000 // lo que pueden tardar en subirle a alguien las filas que le mandaron; más que esto es que no las quiere recibir
const NEXT_MS = 8000 // en una mesa de torneo: la pausa antes de repartir sola la mano siguiente (o de soltar la mesa al terminar la partida)
const TOURNEY_KEY = process.env.TOURNEY_KEY ?? ""
const KEY_TRIES = 5 // claves malas por conexión antes de cortarla
const sha = (s) => createHash("sha256").update(s).digest()
const keyOk = (v) => !!TOURNEY_KEY && typeof v === "string" && timingSafeEqual(sha(v), sha(TOURNEY_KEY))
const MAX_PAYLOAD = 16 * 1024 // un loop lleno ocupa ~12 kB; lo demás es mucho menos

// --- Validación: lo que llega del navegador no se cree ---
const num = (v, lim) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : null)
export const cleanNick = (v) => {
  const s = typeof v === "string" ? v.replace(/[\s\p{C}]/gu, "").slice(0, 16) : ""
  return s || "anon"
}
// El avatar: cada campo es el número de una opción del creador. Los topes son los de LOOK_LIMITS en
// components/ascii3d/engine/avatars.ts (si se agrega una opción allá, hay que subirlo acá)
const LOOK_LIMITS = { body: 5, hair: 18, dress: 8, wings: 9, crown: 10, tail: 2, hand: 8, face: 6, skin: 11, cloth: 15, hairColor: 13, glow: 12 }
// Los atributos (LOOK_EXTRAS allá): un avatar de antes no los trae y valen 0
const LOOK_EXTRAS = { mark: 8, eyes: 14, neck: 4, legs: 6, streak: 10, beard: 7, blush: 2, gaze: 2 }
export const cleanLook = (v) => {
  if (!v || typeof v !== "object") return null
  const out = {}
  for (const [k, n] of Object.entries({ ...LOOK_LIMITS, ...LOOK_EXTRAS })) {
    const x = v[k] ?? (k === "hand" || k === "face" || k in LOOK_EXTRAS ? 0 : undefined) // los avatares de antes no traen la mano, la cara ni los atributos
    if (!Number.isInteger(x) || x < 0 || x >= n) return null
    out[k] = x
  }
  return out
}
export const cleanPos = (m) => {
  const x = num(m.x, WORLD)
  const y = num(m.y, WORLD)
  const z = num(m.z, WORLD)
  const yaw = num(m.yaw, 1e4)
  const walk = num(m.walk, 2)
  const pose = Number.isInteger(m.pose) && m.pose >= 1 && m.pose <= 9 ? m.pose : 0
  if (x === null || y === null || z === null || yaw === null || walk === null) return null
  return { x, y, z, yaw: yaw % (Math.PI * 2), walk: Math.max(0, walk), pose }
}
// Lo dicho: una línea, sin caracteres de control ni espacios de más, hasta SAY_LEN
export const cleanSay = (v) =>
  typeof v === "string" ? v.replace(/\p{C}/gu, " ").replace(/\s+/g, " ").trim().slice(0, SAY_LEN) : ""
const r2 = (v) => Math.round(v * 100) / 100
// Un loop del sampler: tempo, swing (índice), compases y los golpes y ajustes de los pads que suenan.
// Los topes son los de components/sampler/shared.ts (cleanLoop): si cambian allá, cambian acá
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi
const n01 = (v) => typeof v === "number" && v >= 0 && v <= 1
export const cleanLoop = (v) => {
  if (!v || typeof v !== "object") return null
  if (!int(v.bpm, 60, 180) || !int(v.swing, 0, 4) || ![1, 2, 4].includes(v.bars)) return null
  if (!Array.isArray(v.hits) || !Array.isArray(v.pads) || v.hits.length > 1024 || v.pads.length > 64) return null
  const steps = v.bars * 16
  const hits = []
  for (const h of v.hits) {
    if (!Array.isArray(h) || !int(h[0], 0, 63) || !int(h[1], 0, steps - 1) || !n01(h[2])) return null
    hits.push([h[0], h[1], r2(h[2])])
  }
  const pads = []
  for (const p of v.pads) {
    if (!Array.isArray(p) || !int(p[0], 0, 63) || !int(p[1], -12, 12) || !n01(p[2]) || !n01(p[3]) || !n01(p[4])) return null
    pads.push([p[0], p[1], r2(p[2]), r2(p[3]), r2(p[4])])
  }
  return { bpm: v.bpm, swing: v.swing, bars: v.bars, hits, pads }
}

// --- Salas ---
export const rooms = new Map() // "escena#n" -> { key, n, players: Map<id, player>, dirty } (se exporta para las pruebas)
let nextId = 1

const roomFor = (scene) => {
  for (let n = 1; ; n++) {
    const key = `${scene}#${n}`
    const room = rooms.get(key)
    if (!room) {
      const fresh = { key, n, players: new Map(), dirty: false, loops: [], playing: null, hallacas: 0, tables: scene === DOM_SCENE ? Array.from({ length: TABLES }, () => newTable()) : [], tourney: null }
      rooms.set(key, fresh)
      return fresh
    }
    if (room.players.size < roomMax(scene)) return room
  }
}

const send = (p, msg) => {
  if (p.ws.readyState === p.ws.OPEN) p.ws.send(typeof msg === "string" ? msg : JSON.stringify(msg))
}
const broadcast = (room, msg, except) => {
  const s = JSON.stringify(msg)
  for (const p of room.players.values()) if (p !== except) send(p, s)
}
const publicOf = (p) => ({ id: p.id, nick: p.nick, look: p.look, ...(p.pos ?? {}) })

// --- Las mesas de dominó: cada cambio se manda a quienes están sentados, cada uno con su vista; el bot del
// turno (o el de quien se durmió) juega solo con un temporizador ---
const domSend = (room, k) => {
  const tb = room.tables[k]
  tb.seats.forEach((s, seat) => {
    const o = s && room.players.get(s.id)
    if (o) send(o, { t: "dom", table: k, view: viewFor(tb, seat) })
  })
  for (const id of tb.watchers) {
    const o = room.players.get(id)
    if (o) send(o, { t: "dom", table: k, view: viewFor(tb, -1) })
  }
  clearTimeout(tb.timer)
  // Una mesa de torneo no se queda parada aunque no haya nadie sentado: los bots juegan y las manos se reparten solas
  const now = Date.now()
  const wait = tb.match ? (tb.hand && !tb.hand.end ? waitFor(tb, now) : Math.max(0, tb.turnAt + NEXT_MS - now)) : humans(tb) ? waitFor(tb, now) : null
  if (wait !== null) tb.timer = setTimeout(() => domAuto(room, k), wait)
}
// Lo que pasa solo en una mesa: juega el bot del turno; en un cruce de torneo, además, se reparte la mano
// siguiente y, ganada la partida, la pareja pasa de ronda (se exporta para las pruebas)
export const domAuto = (room, k) => {
  const tb = room.tables[k]
  const now = Date.now()
  if (tb.match && (!tb.hand || tb.hand.end)) {
    const team = tb.score.findIndex((s) => s >= tb.goal)
    if (team >= 0) return torWin(room, k, team)
    startHand(tb, now)
  } else if (!auto(tb, now)) return
  domSend(room, k)
}
// Se levanta de la mesa donde esté (al irse de la sala, al cerrar o al sentarse en otra). Sin nadie, la mesa vuelve a cero
const domStand = (p) => {
  const room = p.room
  room?.tables.forEach((tb, k) => {
    tb.watchers = tb.watchers.filter((id) => id !== p.id)
    if (stand(tb, p.id) < 0) return
    if (humans(tb) || tb.match) return domSend(room, k) // (un cruce de torneo sigue con bots)
    clearTimeout(tb.timer)
    room.tables[k] = { ...newTable(), watchers: tb.watchers } // quienes miraban ven la mesa vacía
    domSend(room, k)
  })
}

// --- El torneo de dominó: las llaves están en torneo.js; aquí se reparten las mesas y se sienta a cada quien ---
// Si la pareja de p tiene un cruce con mesa y su puesto está libre, lo sienta ahí y le avisa (call: su página abre la mesa)
const torCall = (room, p) => {
  const k = room.tables.findIndex((tb) => tb.match?.names.includes(p.nick))
  const tb = room.tables[k]
  const seat = tb?.match.names.indexOf(p.nick)
  if (!tb || tb.seats[seat]) return
  domStand(p)
  tb.seats[seat] = { id: p.id, nick: p.nick }
  send(p, { t: "dom", table: k, view: viewFor(tb, seat), call: true })
  domSend(room, k)
}
// Los cruces listos toman las mesas sin cruce; quien estaba ahí jugando por su cuenta queda mirando
const torAssign = (room) => {
  const tor = room.tourney
  for (const { r, m } of ready(tor)) {
    const k = room.tables.findIndex((tb) => !tb.match)
    if (k < 0) break
    const old = room.tables[k]
    clearTimeout(old.timer)
    const tb = newTable(tor.goal)
    tb.match = { r, m, names: seatsOf(tor, r, m) }
    tb.watchers = [...old.watchers, ...old.seats.filter(Boolean).map((s) => s.id)]
    tb.turnAt = Date.now() // la primera mano se reparte sola en NEXT_MS (o antes, si alguien de la mesa reparte)
    room.tables[k] = tb
    tor.rounds[r][m].table = k
    for (const p of room.players.values()) if (tb.match.names.includes(p.nick)) torCall(room, p)
    domSend(room, k)
  }
}
// La pareja team ganó el cruce de la mesa k: pasa de ronda y la mesa queda vacía para otro cruce. Quienes estaban en
// ella van a la pizarra a esperar, menos a quien ya le toca el siguiente (torCall lo sentó: si se le avisara, se levantaría)
const torWin = (room, k, team) => {
  const tb = room.tables[k]
  win(room.tourney, tb.match.r, tb.match.m, team)
  clearTimeout(tb.timer)
  room.tables[k] = newTable()
  torAssign(room)
  broadcast(room, { t: "tor", view: room.tourney })
  for (const id of [...tb.watchers, ...tb.seats.map((s) => s?.id)]) {
    const p = room.players.get(id)
    if (p && !room.tables.some((x) => x.seats.some((s) => s?.id === id))) send(p, { t: "dom", done: true })
  }
}

// --- Los duelos de ladrillos: cada navegador juega con su pozo y manda sus jugadas; aquí se repiten con las mismas reglas
// (ladrillos.js), y de ahí salen los pozos, los ataques y quién perdió. La espera es una sola para todos los arcades
let vsWait = null
const vsEnd = (loser) => {
  const foe = loser.foe
  if (!foe) return
  loser.foe = foe.foe = null
  send(loser, { t: "vs", a: "end", won: false })
  send(foe, { t: "vs", a: "end", won: true })
}
const vsQuit = (p) => {
  if (vsWait === p) vsWait = null
  vsEnd(p)
}
const vsFind = (p) => {
  if (p.foe || vsWait === p) return
  if (!vsWait) return void (vsWait = p)
  const foe = vsWait
  vsWait = null
  p.foe = foe
  foe.foe = p
  const seed = newSeed() // la misma para los dos: les salen las mismas piezas
  for (const o of [p, foe]) {
    o.pit = newPit(seed)
    o.owed = []
    send(o, { t: "vs", a: "go", foe: o.foe.nick, seed })
  }
}
// Las jugadas de una pieza, hasta que se fija, y cuántas filas de las que le mandaron le subieron con ella (todas las que
// ya le habían llegado). Un navegador sin tocar nunca manda algo imposible: quien lo haga pierde el duelo
const vsOps = (p, { ops, n }, now) => {
  const foe = p.foe
  if (!foe) return
  if (typeof ops !== "string" || !OPS.test(ops) || !int(n, 0, 1000)) return vsEnd(p)
  let taken = 0
  while (p.owed.length && taken < n) taken += p.owed.shift().n
  if (taken !== n || p.owed[0]?.at < now - OWED_MS) return vsEnd(p)
  for (let i = 0; i < ops.length; i++) if (!move(p.pit, ops[i], n) || !!p.pit.locked !== (i === ops.length - 1)) return vsEnd(p)
  send(foe, { t: "vs", a: "board", board: boardOf(p.pit) })
  const { attack } = p.pit.locked
  if (attack) {
    foe.owed.push({ n: attack, at: now })
    send(foe, { t: "vs", a: "atk", n: attack })
  }
  if (p.pit.over) vsEnd(p)
}
// Quién espera rival se le avisa a todas las salas, a lo sumo una vez por segundo (aunque alguien entre y salga de la espera)
let vsTold = null
let vsToldAt = 0
const vsTell = (now) => {
  if (vsWait === vsTold || now - vsToldAt < 1000) return
  vsTold = vsWait
  vsToldAt = now
  for (const room of rooms.values()) broadcast(room, { t: "vs", a: "wait", nick: vsWait?.nick ?? null }, vsWait)
}

const leave = (p) => {
  const room = p.room
  if (!room) return
  domStand(p)
  vsQuit(p)
  room.players.delete(p.id)
  p.room = null
  if (room.players.size) return broadcast(room, { t: "leave", id: p.id })
  for (const tb of room.tables) clearTimeout(tb.timer) // (las mesas de torneo siguen solas: sin nadie en la sala, se acabó)
  rooms.delete(room.key)
}

const join = (p, scene) => {
  leave(p)
  const room = roomFor(scene)
  room.players.set(p.id, p)
  p.room = room
  p.pos = null // hasta que mande dónde está no se dibuja
  send(p, { t: "welcome", id: p.id, room: room.n, players: [...room.players.values()].filter((o) => o !== p && o.pos).map(publicOf), loops: room.loops, playing: room.playing, hallacas: room.hallacas })
  if (vsWait) send(p, { t: "vs", a: "wait", nick: vsWait.nick })
  // El torneo en curso; si su pareja está jugando (llegó tarde o se le cayó la conexión), vuelve a su puesto
  if (room.tourney) {
    send(p, { t: "tor", view: room.tourney })
    torCall(room, p)
  }
}

const onMessage = (p, raw) => {
  const now = Date.now()
  if (now - p.windowAt >= 1000) {
    p.windowAt = now
    p.count = 0
  }
  if (++p.count > MSG_PER_SEC) {
    if (p.count > MSG_PER_SEC * 2) p.ws.close(1008, "demasiados mensajes")
    return
  }
  let m
  try {
    m = JSON.parse(raw)
  } catch {
    return
  }
  if (!m || typeof m !== "object") return
  if (m.t === "hi") {
    if (typeof m.scene !== "string" || !SCENE.test(m.scene)) return
    p.nick = cleanNick(m.nick)
    p.look = cleanLook(m.look) // null: cada navegador le pone uno según el nick
    join(p, m.scene)
  } else if (m.t === "p" && p.room) {
    const pos = cleanPos(m)
    if (!pos) return
    const first = !p.pos
    p.pos = pos
    // La primera posición lo presenta (hasta ahí no se sabía dónde dibujarlo)
    if (first) broadcast(p.room, { t: "join", ...publicOf(p) }, p)
    p.room.dirty = true
  } else if (m.t === "say" && p.room && p.pos) {
    // Solo quien ya está a la vista de los demás, y no más de una cada SAY_MS
    const text = cleanSay(m.text)
    if (!text || now - p.saidAt < SAY_MS) return
    p.saidAt = now
    broadcast(p.room, { t: "say", id: p.id, text }, p)
  } else if (m.t === "loop" && p.room) {
    const loop = cleanLoop(m.loop)
    if (!loop || now - p.loopAt < LOOP_MS) return
    p.loopAt = now
    // Uno por persona: el nuevo reemplaza al anterior de esa misma persona
    const shared = { key: `${p.id}-${now}`, nick: p.nick, loop }
    p.room.loops = [...p.room.loops.filter((l) => !l.key.startsWith(`${p.id}-`)), shared].slice(-LOOPS_KEPT)
    broadcast(p.room, { t: "loop", ...shared })
    // Si el que sonaba en los parlantes ya no está en la lista, se apagan
    const on = p.room.playing
    if (on && !p.room.loops.some((l) => l.key === on.key)) {
      p.room.playing = null
      broadcast(p.room, { t: "play", key: null, nick: p.nick })
    }
  } else if (m.t === "hallaca" && p.room) {
    if (now - p.hallacaAt < HALLACA_MS || p.room.hallacas >= HALLACAS_MAX) return
    p.hallacaAt = now
    p.room.hallacas++
    broadcast(p.room, { t: "hallaca", n: p.room.hallacas, nick: p.nick })
  } else if (m.t === "fuego" && p.room && p.pos) {
    const yaw = num(m.yaw, 1e4)
    if (yaw === null || !int(m.s, 0, 999) || now - p.fuegoAt < FUEGO_MS) return
    p.fuegoAt = now
    broadcast(p.room, { t: "fuego", id: p.id, yaw: r2(yaw % (Math.PI * 2)), s: m.s }, p)
  } else if (m.t === "play" && p.room) {
    // Solo un loop de la lista de la sala (o null para apagar)
    const key = m.key === null ? null : typeof m.key === "string" && p.room.loops.some((l) => l.key === m.key) ? m.key : undefined
    if (key === undefined || now - p.playAt < PLAY_MS) return
    p.playAt = now
    p.room.playing = key ? { key, nick: p.nick } : null
    broadcast(p.room, { t: "play", key, nick: p.nick })
  } else if (m.t === "dom" && p.room?.tables.length && p.pos) {
    const room = p.room
    if (m.a === "sit") {
      if (!int(m.table, 0, TABLES - 1)) return
      const tb = room.tables[m.table]
      if (tb.match) {
        // Un cruce de torneo: cada quien va a su puesto (se le conoce por el nick) y los demás miran
        if (tb.seats.some((s) => s?.id === p.id)) return domSend(room, m.table)
        const mine = tb.match.names.indexOf(p.nick)
        domStand(p)
        if (mine >= 0 && !tb.seats[mine]) tb.seats[mine] = { id: p.id, nick: p.nick }
        else tb.watchers.push(p.id)
        return domSend(room, m.table)
      }
      const want = int(m.seat, 0, 3) ? m.seat : undefined // el puesto elegido (para armar las parejas)
      if (tb.seats.some((s) => s?.id === p.id)) {
        sit(tb, { id: p.id, nick: p.nick }, want)
        return domSend(room, m.table)
      }
      domStand(p)
      // No se reparte al sentarse: se espera a que alguien pida "repartir" (si no, los bots juegan mientras llegan los demás)
      // Llena: se queda mirando la partida (sin ver fichas); entre manos puede tomar un puesto que se libere
      if (sit(tb, { id: p.id, nick: p.nick }, want) < 0) tb.watchers.push(p.id)
      domSend(room, m.table)
    } else if (m.a === "stand") {
      domStand(p)
      send(p, { t: "dom", table: null })
    } else {
      const k = room.tables.findIndex((tb) => tb.seats.some((s) => s?.id === p.id))
      if (k < 0) return
      const tb = room.tables[k]
      const seat = tb.seats.findIndex((s) => s?.id === p.id)
      const tile = Array.isArray(m.tile) && m.tile.length === 2 && m.tile.every((v) => int(v, 0, 6)) ? m.tile : null
      // (ganado un cruce de torneo no se reparte otra mano: borraría el marcador antes de anotar quién pasa)
      const over = !!tb.match && tb.score.some((s) => s >= tb.goal)
      const ok = m.a === "start" ? !over && startHand(tb, now) : act(tb, seat, { a: m.a, tile, side: m.side }, now)
      if (ok) domSend(room, k)
    }
  } else if (m.t === "vs" && p.room?.key.startsWith(`${VS_SCENE}#`)) {
    if (m.a === "find") vsFind(p)
    else if (m.a === "quit") vsQuit(p)
    else if (m.a === "ops") vsOps(p, m, now)
  } else if (m.t === "tor" && p.room?.tables.length && p.pos) {
    const room = p.room
    const tor = room.tourney
    if (m.a === "join" || m.a === "leave") {
      if (!tor || !(m.a === "join" ? enter(tor, p.nick, typeof m.mate === "string" ? m.mate : undefined) : quit(tor, p.nick))) return
    } else {
      // Lo del organizador: cada pedido trae la clave del equipo
      if (!keyOk(m.key)) {
        if (++p.badKeys > KEY_TRIES) p.ws.close(1008, "clave")
        return send(p, { t: "tor", err: "key" })
      }
      if (m.a === "open") {
        if ((tor && tor.phase !== "done") || !GOALS.includes(m.goal)) return
        room.tourney = newTourney(m.goal)
      } else if (m.a === "go") {
        const here = new Set([...room.players.values()].map((o) => o.nick))
        if (!tor || !begin(tor, (n) => here.has(n))) return send(p, { t: "tor", err: "pairs" })
        torAssign(room)
      } else if (m.a === "end" && tor) {
        room.tourney = null
        room.tables.forEach((tb, k) => {
          if (!tb.match) return
          delete tb.match // la mesa queda como cualquiera, con lo que se estaba jugando
          domSend(room, k)
        })
      } else return
    }
    broadcast(room, { t: "tor", view: room.tourney })
  }
}

// --- Cada TICK_MS: las posiciones de cada sala que cambió, en un solo mensaje ---
const tick = () => {
  vsTell(Date.now())
  for (const room of rooms.values()) {
    if (!room.dirty) continue
    room.dirty = false
    const list = []
    for (const p of room.players.values()) if (p.pos) list.push([p.id, r2(p.pos.x), r2(p.pos.y), r2(p.pos.z), r2(p.pos.yaw), r2(p.pos.walk), p.pos.pose])
    broadcast(room, { t: "s", p: list })
  }
}

// --- Servidor ---
const ipOf = (req) => (req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.socket.remoteAddress) ?? "?"
const perIp = new Map()

export const start = (port = PORT) => {
  const http = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "text/plain" })
      res.end("ok")
      return
    }
    res.writeHead(404)
    res.end()
  })
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD })
  const refuse = (socket, code, text) => {
    socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`)
    socket.destroy()
  }
  http.on("upgrade", (req, socket, head) => {
    if (ORIGINS.length && !ORIGINS.includes(req.headers.origin ?? "")) return refuse(socket, 403, "Forbidden")
    const ip = ipOf(req)
    if (wss.clients.size >= MAX_CONN || (perIp.get(ip) ?? 0) >= MAX_PER_IP) return refuse(socket, 429, "Too Many Requests")
    wss.handleUpgrade(req, socket, head, (ws) => {
      perIp.set(ip, (perIp.get(ip) ?? 0) + 1)
      const p = { id: nextId++, ws, ip, nick: "anon", look: null, pos: null, room: null, foe: null, pit: null, owed: [], alive: true, count: 0, windowAt: 0, saidAt: 0, loopAt: 0, playAt: 0, hallacaAt: 0, fuegoAt: 0, badKeys: 0 }
      ws.on("pong", () => (p.alive = true))
      ws.on("message", (data, isBinary) => {
        if (!isBinary) onMessage(p, data.toString())
      })
      ws.on("close", () => {
        leave(p)
        const left = (perIp.get(ip) ?? 1) - 1
        if (left > 0) perIp.set(ip, left)
        else perIp.delete(ip)
      })
      ws.on("error", () => ws.terminate())
      // Conexiones muertas (el celular se quedó sin señal): un ping cada 30 s, sin respuesta se cierra
      ws.ping()
      p.heartbeat = setInterval(() => {
        if (!p.alive) return ws.terminate()
        p.alive = false
        ws.ping()
      }, 30000)
      ws.on("close", () => clearInterval(p.heartbeat))
    })
  })
  const timer = setInterval(tick, TICK_MS)
  http.listen(port)
  const stop = () =>
    new Promise((done) => {
      clearInterval(timer)
      for (const ws of wss.clients) ws.close(1001, "reinicio")
      http.close(() => done())
    })
  return { http, stop }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { stop } = start()
  console.log(`salas en :${PORT}${ORIGINS.length ? ` (solo ${ORIGINS.join(", ")})` : " (cualquier origen)"}`)
  const bye = () => stop().then(() => process.exit(0))
  process.on("SIGTERM", bye)
  process.on("SIGINT", bye)
}
