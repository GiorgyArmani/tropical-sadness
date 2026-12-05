// Programación de Tropicks FM al estilo de las radios de San Andreas: temas, cortinas entre temas,
// tandas comerciales con publicidades y skits, y de vez en cuando una entrevista.
// Es determinista: el mismo día y el mismo catálogo dan la misma lista, así todos oyen lo mismo.

export type Kind = "song" | "cortina" | "publicidad" | "skit" | "entrevista"
export type Track = { key: string; kind: Kind; dur: number; title: string; artist: string }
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

export function buildDay(tracks: Track[], day: number): Slot[] {
  const rng = rand(day)
  // Un mazo barajado por tipo: no se repite nada hasta agotar el mazo
  const decks = new Map<Kind, Track[]>()
  const draw = (kind: Kind) => {
    let deck = decks.get(kind)
    if (!deck?.length) {
      deck = tracks.filter((t) => t.kind === kind)
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[deck[i], deck[j]] = [deck[j], deck[i]]
      }
      decks.set(kind, deck)
    }
    return deck.pop()
  }

  const out: Slot[] = []
  let t = 0
  const add = (kind: Kind) => {
    const track = draw(kind)
    if (!track) return false
    out.push({ track, start: t })
    t += track.dur
    return true
  }

  let sinceBreak = 0
  let sinceTalk = 0
  while (t < DAY) {
    const t0 = t
    add("song")
    sinceBreak++
    sinceTalk++
    if (sinceBreak >= 3 && rng() < 0.6) {
      // Pausa cada 3 o 4 temas: publicidades y un skit o una entrevista, cada pieza entre cortinas
      // (cortina, publicidad, cortina, skit, cortina) para que la cortina sirva de transición
      sinceBreak = 0
      const pause: Kind[] = ["publicidad"]
      if (rng() < 0.5) pause.push("publicidad")
      if (sinceTalk >= 8) {
        pause.push("entrevista")
        sinceTalk = 0
      } else if (rng() < 0.5) pause.push("skit")
      add("cortina")
      for (const k of pause) if (add(k)) add("cortina")
    } else if (rng() < 0.4) add("cortina") // en los tramos de solo música, a veces una cortina entre temas
    if (t === t0) break // catálogo vacío
  }
  return out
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
