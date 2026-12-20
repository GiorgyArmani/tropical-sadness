// Los torneos de dominó del bodegón: la inscripción por parejas y las llaves (eliminación directa), sin red ni
// temporizadores. El servidor de salas (index.js) reparte las mesas y avisa; la página solo muestra lo que llega.
//
// Un torneo: { goal, phase, pairs, rounds, champ }. goal: a cuántos puntos va cada partida. phase: "open"
// (inscripción), "on" (se juega) o "done" (hay campeón: champ, el número de la pareja).
// pairs: [[nick, nick | null], ...]; quien queda sin compañero juega con un bot.
// rounds[r][m]: { p: [pareja, pareja], win, table }. p son números de pareja (null: todavía no se sabe; en la
// primera ronda, nadie: esa pareja pasa sola), win el lado que ganó (0 o 1) y table la mesa donde se juega.
// Quien gana el cruce m pasa al cruce m >> 1 de la ronda siguiente, del lado m & 1.
//
// shortcut: a cada quien se le conoce por su nick (el servidor de salas no sabe de cuentas, y la conexión cambia
// cada vez que el celular se reconecta): otra persona con el mismo nick puede ocupar su puesto. Si eso pasa en
// un torneo de verdad, hay que validar la cuenta en el servidor.

export const GOALS = [50, 75, 100]
export const MAX_PAIRS = 8

export const newTourney = (goal) => ({ goal, phase: "open", pairs: [], rounds: [], champ: null })
const pairOf = (t, nick) => t.pairs.findIndex((p) => p.includes(nick))

// Inscribe a nick: con mate (alguien inscrito que todavía no tiene compañero) entra a su pareja; sin él, abre una nueva
export const enter = (t, nick, mate) => {
  if (t.phase !== "open" || pairOf(t, nick) >= 0) return false
  if (mate !== undefined) {
    const p = t.pairs.find((x) => x[0] === mate && x[1] === null)
    if (p) p[1] = nick
    return !!p
  }
  if (t.pairs.length >= MAX_PAIRS) return false
  t.pairs.push([nick, null])
  return true
}

// Se sale de la inscripción; su compañero, si tenía, queda esperando otro
export const quit = (t, nick) => {
  const i = pairOf(t, nick)
  if (t.phase !== "open" || i < 0) return false
  const mate = t.pairs[i].find((n) => n && n !== nick)
  if (mate) t.pairs[i] = [mate, null]
  else t.pairs.splice(i, 1)
  return true
}

// Arranca: quedan quienes están en la sala (here), se sortean las llaves y las parejas que sobran pasan solas la
// primera ronda. false si no hay al menos dos parejas
export const begin = (t, here, rand = Math.random) => {
  if (t.phase !== "open") return false
  const pairs = t.pairs.map((p) => p.filter((n) => n && here(n))).filter((p) => p.length).map((p) => [p[0], p[1] ?? null])
  if (pairs.length < 2) return false
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pairs[i], pairs[j]] = [pairs[j], pairs[i]]
  }
  let size = 2
  while (size < pairs.length) size *= 2
  const rounds = []
  for (let n = size / 2; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => ({ p: [null, null], win: null, table: null })))
  // La pareja i contra la size - 1 - i: las primeras son las que pasan solas (hay más de size / 2 parejas, así que nunca un cruce vacío)
  rounds[0].forEach((x, m) => (x.p = [m, size - 1 - m < pairs.length ? size - 1 - m : null]))
  Object.assign(t, { pairs, rounds, phase: "on" })
  rounds[0].forEach((x, m) => x.p[1] === null && win(t, 0, m, 0))
  return true
}

// El lado side ganó el cruce: pasa a la ronda siguiente, o es el campeón
export const win = (t, r, m, side) => {
  const x = t.rounds[r]?.[m]
  if (!x || x.win !== null || x.p[side] == null) return false
  x.win = side
  x.table = null
  if (r + 1 < t.rounds.length) t.rounds[r + 1][m >> 1].p[m & 1] = x.p[side]
  else {
    t.champ = x.p[side]
    t.phase = "done"
  }
  return true
}

// Los cruces con las dos parejas ya definidas que esperan mesa
export const ready = (t) =>
  t.phase !== "on" ? [] : t.rounds.flatMap((round, r) => round.flatMap((x, m) => (x.win === null && x.table === null && x.p[0] !== null && x.p[1] !== null ? [{ r, m }] : [])))

// Quién va en cada puesto de la mesa de un cruce (null: un bot): la pareja del lado 0 en los puestos 0 y 2, la otra en 1 y 3
export const seatsOf = (t, r, m) => {
  const [a, b] = t.rounds[r][m].p.map((i) => t.pairs[i])
  return [a[0], b[0], a[1], b[1]]
}
