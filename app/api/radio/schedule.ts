// Programación de Tropicks FM al estilo de las radios de San Andreas: temas, cortinas entre temas,
// tandas comerciales con publicidades y skits, y de vez en cuando una entrevista.
// Es determinista: el mismo día y el mismo catálogo dan la misma lista, así todos oyen lo mismo.

export type Kind = "song" | "cortina" | "publicidad" | "skit" | "entrevista"
// added / removed: cuándo entró y cuándo salió del bucket (ms, de radio.json); sin added, está desde siempre
export type Track = { key: string; kind: Kind; dur: number; title: string; artist: string; added?: number; removed?: number }
export type Slot = { track: Track; start: number } // start: segundos desde la medianoche

// Carpeta del bucket -> tipo
export const KIND_BY_FOLDER: Record<string, Kind> = {
  songs192kbps: "song",
  CORTINAS: "cortina",
  PUBLICIDADES: "publicidad",
  SKITS: "skit",
  ENTREVISTAS: "entrevista",
}

export const DAY = 86400
const VE_OFFSET = -4 * 3600 // el día de la radio empieza a la medianoche de Venezuela (UTC-4, sin horario de verano)

// PRNG pequeño con semilla (mulberry32)
const rand = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const shuffle = (l: Track[], rng: () => number) => {
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[l[i], l[j]] = [l[j], l[i]]
  }
}

// Separación mínima, en segundos, entre dos pasadas de la misma pieza. Una publicidad, un skit o una entrevista que
// sonó hace poco se salta; si no queda nada para la tanda, no hay tanda. Así, con pocas piezas hay menos tandas en vez
// de la misma cuña a cada rato. Temas y cortinas nunca se saltan: si nada cumple la separación, suena la que hace más
// tiempo no sonó. Las cortinas siempre rotan así: nunca la misma alrededor de un skit
// La gente entra un rato: importa que en una visita suene de todo, no cuántas veces al día
export const GAP: Record<Kind, number> = { song: 4 * 3600, cortina: Infinity, publicidad: 3 * 3600, skit: 3600, entrevista: 4 * 3600 }
const ALWAYS: Kind[] = ["song", "cortina"]

// Quiénes firman un tema, para no juntar al mismo artista: "03. Questyn" es Questyn, y una colaboración cuenta para todos.
// Sin artista (o solo el número de pista) no hay con quién comparar
const names = new Map<string, string[]>()
export const artistsOf = (artist: string) => {
  let l = names.get(artist)
  if (!l) {
    const clean = artist.toLowerCase().replace(/\(.*?\)/g, " ").trim().replace(/^\d+(\s*[.)-]\s*|\s+|$)/, "")
    l = clean.split(/\s*[&,]\s*|\s+(?:x|y|aka|feat\.?|ft\.?)\s+/).map((n) => n.trim()).filter(Boolean)
    names.set(artist, l)
  }
  return l
}
// Al menos esto entre dos temas del mismo artista, también al pasar de un mazo al siguiente
export const ARTIST_GAP = 1800

// Baraja que reparte: los temas de cada artista quedan a distancias parecidas a lo largo de todo el mazo
const spread = (deck: Track[], rng: () => number) => {
  const groups = new Map<string, Track[]>()
  for (const x of deck) {
    const who = artistsOf(x.artist)[0] ?? x.key
    groups.set(who, [...(groups.get(who) ?? []), x])
  }
  const pos = new Map<Track, number>()
  for (const g of groups.values()) {
    shuffle(g, rng)
    const from = rng()
    g.forEach((x, i) => pos.set(x, (i + (from + rng() * 0.3) / 1.3) / g.length))
  }
  deck.sort((a, b) => pos.get(a)! - pos.get(b)!)
}

// Cada cuánto se corta la música: una tanda tras BREAK_AFTER temas o más (unos 40 min) y, entre tandas, una cortina
// suelta tras uno de cada diez temas. Las cortinas son pocas y no se saltan: más seguido, la misma suena decenas de veces al día
const BREAK_AFTER = 12
const LOOSE_CORTINA = 0.1

// Desde este día la programación es continua: los mazos y lo que sonó pasan de un día al siguiente, así lo que cerró
// anoche no abre hoy. Los días anteriores (solo en pruebas) se arman sueltos
export const ANCHOR = Date.UTC(2026, 11, 1) / 1000 / DAY

// Subir o borrar algo no cambia lo que ya sonó ni lo que suena: una pieza cuenta solo desde READY segundos después de
// subirla (más que la caché de 5 min de route.ts, así todos los servidores ya la conocen) y hasta que se borra.
// Lo nuevo se mete en su mazo, en un lugar al azar, en cuanto está lista (con temas, se reparte de nuevo lo que queda del mazo)
const READY = 600
const sec = (ms: number) => ms / 1000 + VE_OFFSET // al reloj de la radio
const readyAt = (x: Track) => (x.added === undefined ? -Infinity : sec(x.added) + READY)
const live = (x: Track, at: number) => readyAt(x) <= at && (x.removed === undefined || at < sec(x.removed))

type State = { rng: () => number; decks: Map<Kind, Track[]>; last: Map<string, number>; lastArtist: Map<string, number>; sinceBreak: number; sinceTalk: number; nx: number }
const fresh = (seed: number): State => ({ rng: rand(seed), decks: new Map(), last: new Map(), lastArtist: new Map(), sinceBreak: 0, sinceTalk: 0, nx: 0 }) // nx: el próximo de newcomers por entrar

function playDay(tracks: Track[], newcomers: Track[], day: number, st: State): Slot[] {
  const { rng } = st
  // Un mazo barajado por tipo: no se repite nada hasta agotar el mazo
  const draw = (kind: Kind, at: number) => {
    // Lo que quedó listo desde la última vez entra al mazo de su tipo (si no hay mazo, entra al barajar)
    let more = false
    for (; st.nx < newcomers.length && readyAt(newcomers[st.nx]) <= at; st.nx++) {
      const d = st.decks.get(newcomers[st.nx].kind)
      d?.splice(Math.floor(rng() * (d.length + 1)), 0, newcomers[st.nx])
      more ||= newcomers[st.nx].kind === "song"
    }
    if (more) spread(st.decks.get("song") ?? [], rng)
    const ok = (x: Track) => live(x, at)
    let deck = st.decks.get(kind)
    if (!deck?.some(ok)) {
      deck = tracks.filter((t) => t.kind === kind && ok(t))
      if (kind === "song") spread(deck, rng)
      else shuffle(deck, rng)
      st.decks.set(kind, deck)
    }
    // El siguiente del mazo que no sonó hace poco (también cubre el rebarajado: lo último del mazo viejo queda fuera)
    const rested = (x: Track) => ok(x) && at - (st.last.get(x.key) ?? -Infinity) >= GAP[kind]
    const artists = (x: Track) => (kind === "song" ? artistsOf(x.artist) : [])
    const apart = (x: Track) => rested(x) && artists(x).every((n) => at - (st.lastArtist.get(n) ?? -Infinity) >= ARTIST_GAP)
    let i = deck.findLastIndex(apart)
    if (i < 0 && kind === "song") {
      // Al mazo solo le quedan artistas que acaban de sonar: el siguiente entra ya por debajo, y esos salen en cuanto les toque
      const left = new Set(deck)
      const again = tracks.filter((t) => t.kind === kind && ok(t) && !left.has(t))
      spread(again, rng)
      deck.unshift(...again)
      i = deck.findLastIndex(apart)
    }
    if (i < 0) i = deck.findLastIndex(rested)
    const ago = (x: Track) => st.last.get(x.key) ?? -Infinity
    if (i < 0 && ALWAYS.includes(kind)) i = deck.reduce((best, x, j) => (ok(x) && (best < 0 || ago(x) < ago(deck[best])) ? j : best), -1)
    if (i < 0) return undefined
    const track = deck.splice(i, 1)[0]
    st.last.set(track.key, at)
    for (const n of artists(track)) st.lastArtist.set(n, at)
    return track
  }

  const out: Slot[] = []
  const base = day * DAY
  let t = 0
  const play = (track: Track | undefined) => {
    if (!track || t >= DAY) return // pasada la medianoche ya toca la lista del día siguiente
    out.push({ track, start: t })
    t += track.dur
  }

  while (t < DAY) {
    const t0 = t
    play(draw("song", base + t))
    st.sinceBreak++
    st.sinceTalk++
    if (t >= DAY) break
    // Pausa tras BREAK_AFTER temas o más: publicidades y un skit o una entrevista, lo que esté disponible
    const pause: Track[] = []
    if (st.sinceBreak >= BREAK_AFTER && rng() < 0.8) {
      const take = (k: Kind) => {
        const x = draw(k, base + t)
        if (x) pause.push(x)
        return !!x
      }
      take("publicidad")
      if (rng() < 0.5) take("publicidad")
      if (st.sinceTalk >= 16 && take("entrevista")) st.sinceTalk = 0
      else if (!pause.length || rng() < 0.5) take("skit") // sin publicidad disponible, la tanda la llena un skit
    }
    if (pause.length) {
      // Cada pieza entre cortinas (cortina, publicidad, cortina, skit, cortina) para que la cortina sirva de transición
      st.sinceBreak = 0
      play(draw("cortina", base + t))
      for (const x of pause) {
        play(x)
        play(draw("cortina", base + t))
      }
    } else if (rng() < LOOSE_CORTINA) play(draw("cortina", base + t)) // en los tramos de solo música, a veces una cortina entre temas
    if (t === t0) break // catálogo vacío
  }
  return out
}

// El día se arma siguiendo la cadena desde ANCHOR; se recuerda dónde quedó para no rehacerla en cada pedido.
// shortcut: el primer pedido tras arrancar o cambiar el catálogo recorre todos los días desde ANCHOR (~1 ms por día);
// si un día pesa, mover ANCHOR más adelante
let memo: { tracks: Track[]; newcomers: Track[]; from: number; next: number; st: State; days: Map<number, Slot[]> } | null = null

export function buildDay(tracks: Track[], day: number): Slot[] {
  const from = Math.min(day, ANCHOR)
  if (!memo || memo.tracks !== tracks || memo.from !== from || (day < memo.next && !memo.days.has(day))) {
    const newcomers = tracks.filter((x) => x.added !== undefined).sort((a, b) => readyAt(a) - readyAt(b) || a.key.localeCompare(b.key))
    memo = { tracks, newcomers, from, next: from, st: fresh(from), days: new Map() }
  }
  while (memo.next <= day) {
    memo.days.set(memo.next, playDay(tracks, memo.newcomers, memo.next, memo.st))
    memo.days.delete(memo.next - 3)
    memo.next++
  }
  return memo.days.get(day)!
}

// Lo que suena en este instante. El último del día se corta a la medianoche, cuando arranca la lista siguiente
export function onAir(tracks: Track[], nowMs: number) {
  const s = nowMs / 1000 + VE_OFFSET
  const day = Math.floor(s / DAY)
  const sec = s - day * DAY
  const slot = buildDay(tracks, day).find((x) => sec >= x.start && sec < x.start + x.track.dur)
  if (!slot) return null
  return {
    track: slot.track,
    start: nowMs - (sec - slot.start) * 1000,
    end: nowMs + (Math.min(slot.start + slot.track.dur, DAY) - sec) * 1000,
  }
}
