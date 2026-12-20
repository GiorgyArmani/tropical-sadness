// El dominó de las mesas del bodegón: las reglas y la mesa, sin red ni temporizadores. Lo usan el servidor
// de salas (index.js, la partida de verdad cuando hay gente) y la página (components/domino, contra bots
// cuando no hay conexión): así las reglas están en un solo lugar.
//
// Por parejas: cuatro puestos con siete fichas cada uno; la pareja es puesto % 2. Se juega por turnos;
// quien no lleva, pasa. La mano se gana dominando (quedarse sin fichas) y la pareja se anota los puntos de
// las fichas que les quedaron a los perdedores, más CAPICUA si la última ficha casaba por las dos puntas. Si nadie puede
// jugar se tranca: cada pareja suma los puntos de sus fichas y gana la que tenga menos (empate: nadie). La partida es a
// GOAL. Los puestos sin nadie los juega un bot; quien se sienta toma las fichas de ese puesto.
//
// Una ficha es [a, b]. Una mano: { hands, line, turn, passes, last, end }. line son las fichas jugadas de
// izquierda a derecha, volteadas para que casen; last la última jugada ({ seat, tile }, tile null = pasó);
// end, al terminar: { team, points, tranque, capicua }

export const GOAL = 100
export const CAPICUA = 25
export const AFK_MS = 30000 // quien no juega en este tiempo, juega por él el bot (nadie tranca la mesa)

export const pips = (t) => t[0] + t[1]
export const handPips = (h) => h.reduce((n, t) => n + pips(t), 0)
export const ends = (line) => (line.length ? [line[0][0], line[line.length - 1][1]] : null)

// Reparte las 28 fichas. Sin starter (la primera mano) sale quien tiene la cochina (el doble seis)
export const deal = (starter, rand = Math.random) => {
  const all = []
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) all.push([a, b])
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[all[i], all[j]] = [all[j], all[i]]
  }
  const hands = [0, 1, 2, 3].map((p) => all.slice(p * 7, p * 7 + 7))
  const turn = starter ?? hands.findIndex((h) => h.some((t) => t[0] === 6 && t[1] === 6))
  return { hands, line: [], turn, passes: 0, last: null, end: null }
}

// Por qué puntas casa una ficha: 0 la izquierda, 1 la derecha (en la mesa vacía, la derecha)
export const sidesFor = (t, line) => {
  const e = ends(line)
  if (!e) return [1]
  const s = []
  if (t[0] === e[0] || t[1] === e[0]) s.push(0)
  if (e[0] !== e[1] || !s.length) if (t[0] === e[1] || t[1] === e[1]) s.push(1)
  return s
}
export const canPlay = (g, seat) => g.hands[seat].some((t) => sidesFor(t, g.line).length > 0)

const finish = (g, team, tranque, capicua) => ({
  ...g,
  end: { team, points: team === null ? 0 : g.hands.reduce((n, h, p) => (p % 2 === team ? n : n + handPips(h)), 0) + (capicua ? CAPICUA : 0), tranque, capicua },
})

// Juega la ficha i del puesto del turno por una punta
export const play = (g, i, side) => {
  const p = g.turn
  const t = g.hands[p][i]
  if (g.end || !t || !sidesFor(t, g.line).includes(side)) throw new Error("jugada inválida")
  const e = ends(g.line)
  let line
  if (!e) line = [t]
  else if (side === 0) line = [t[1] === e[0] ? t : [t[1], t[0]], ...g.line]
  else line = [...g.line, t[0] === e[1] ? t : [t[1], t[0]]]
  const hands = g.hands.map((h, k) => (k === p ? h.filter((_, j) => j !== i) : h))
  const next = { ...g, hands, line, turn: (p + 1) % 4, passes: 0, last: { seat: p, tile: t } }
  if (hands[p].length) return next
  // Capicúa: la última casaba por las dos puntas, y eran distintas
  const capicua = !!e && e[0] !== e[1] && ((t[0] === e[0] && t[1] === e[1]) || (t[0] === e[1] && t[1] === e[0]))
  return finish(next, p % 2, false, capicua)
}

// El puesto del turno pasa (solo si no lleva). Con cuatro pases seguidos se tranca
export const pass = (g) => {
  if (g.end || canPlay(g, g.turn)) throw new Error("no puede pasar")
  const next = { ...g, turn: (g.turn + 1) % 4, passes: g.passes + 1, last: { seat: g.turn, tile: null } }
  if (next.passes < 4) return next
  const sum = [0, 1].map((team) => handPips(g.hands[team]) + handPips(g.hands[team + 2]))
  return finish(next, sum[0] === sum[1] ? null : sum[0] < sum[1] ? 0 : 1, true, false)
}

// Lo que juega un bot: bota primero los dobles y las fichas más gordas; si no lleva, pasa
export const botMove = (g) => {
  let best = null
  g.hands[g.turn].forEach((t, i) => {
    const s = sidesFor(t, g.line)
    const v = pips(t) + (t[0] === t[1] ? 10 : 0)
    if (s.length && (!best || v > best.v)) best = { i, side: s[0], v }
  })
  return best
}

// --- La mesa: puestos, la mano en juego y el marcador ---
// seats: quién está en cada puesto ({ id, nick }) o null (lo juega un bot); watchers: los ids de quienes miran (mesa llena);
// goal: a cuántos puntos va la partida (en un torneo lo elige el organizador). El servidor le pone match a la mesa
// donde se juega un cruce de torneo (index.js)
export const newTable = (goal = GOAL) => ({ seats: [null, null, null, null], watchers: [], hand: null, score: [0, 0], lead: -1, turnAt: 0, goal })
export const humans = (tb) => tb.seats.filter(Boolean).length

// Sienta a alguien en el puesto que pidió (want) si está libre, si no en el primero libre. Quien ya está sentado
// se cambia al pedido solo entre manos (con una en juego cada puesto tiene sus fichas). -1 si la mesa está llena
export const sit = (tb, who, want) => {
  const had = tb.seats.findIndex((s) => s?.id === who.id)
  const ok = Number.isInteger(want) && want >= 0 && want < 4 && tb.seats[want] === null
  if (had >= 0) {
    if (!ok || (tb.hand && !tb.hand.end)) return had
    tb.seats[had] = null
    tb.seats[want] = who
    return want
  }
  const free = ok ? want : tb.seats.indexOf(null)
  if (free >= 0) tb.seats[free] = who
  return free
}
export const stand = (tb, id) => {
  const at = tb.seats.findIndex((s) => s?.id === id)
  if (at >= 0) tb.seats[at] = null
  return at
}

// Reparte una mano nueva (si no hay una en juego). Ganada la partida, el marcador vuelve a cero
export const start = (tb, now, rand = Math.random) => {
  if (tb.hand && !tb.hand.end) return false
  if (tb.score[0] >= tb.goal || tb.score[1] >= tb.goal) tb.score = [0, 0]
  tb.hand = deal(tb.lead < 0 || !tb.hand ? null : (tb.lead + 1) % 4, rand) // la salida rueda: sale el de la derecha
  tb.lead = tb.hand.turn
  tb.turnAt = now
  return true
}

const apply = (tb, next, now) => {
  tb.hand = next
  tb.turnAt = now
  if (next.end?.team != null) tb.score[next.end.team] += next.end.points
}

// Lo que hace el puesto seat: { a: "play", tile: [a, b], side } o { a: "pass" }. false si no vale
export const act = (tb, seat, m, now) => {
  const g = tb.hand
  if (!g || g.end || g.turn !== seat) return false
  try {
    if (m.a === "pass") apply(tb, pass(g), now)
    else if (m.a === "play") {
      const i = g.hands[seat].findIndex((t) => (t[0] === m.tile?.[0] && t[1] === m.tile?.[1]) || (t[0] === m.tile?.[1] && t[1] === m.tile?.[0]))
      if (i < 0 || (m.side !== 0 && m.side !== 1)) return false
      apply(tb, play(g, i, m.side), now)
    } else return false
  } catch {
    return false
  }
  return true
}

// Cuánto falta para que juegue el bot del turno (un bot piensa un momento; una persona tiene AFK_MS). null: nada que esperar
export const waitFor = (tb, now, rand = Math.random) => {
  const g = tb.hand
  if (!g || g.end) return null
  return tb.seats[g.turn] ? Math.max(0, tb.turnAt + AFK_MS - now) : 700 + rand() * 600
}
// Juega el bot por el puesto del turno
export const auto = (tb, now) => {
  const g = tb.hand
  if (!g || g.end) return false
  const m = botMove(g)
  apply(tb, m ? play(g, m.i, m.side) : pass(g), now)
  return true
}

// Lo que ve quien está en el puesto seat: sus fichas, cuántas tienen los demás y la mesa. Al terminar la
// mano se ven todas. seat -1: quien mira, sin fichas propias
export const viewFor = (tb, seat) => {
  const g = tb.hand
  return {
    seats: tb.seats.map((s) => (s ? s.nick : null)),
    you: seat,
    score: tb.score,
    goal: tb.goal,
    match: !!tb.match, // un cruce de torneo: los puestos no se eligen
    hand: g && {
      mine: seat >= 0 ? g.hands[seat] : [],
      counts: g.hands.map((h) => h.length),
      line: g.line,
      turn: g.turn,
      last: g.last,
      end: g.end,
      all: g.end ? g.hands : null,
    },
  }
}
