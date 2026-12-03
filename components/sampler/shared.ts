"use client"

import { useSyncExternalStore } from "react"

// Los loops compartidos en la sala del estudio: cada quien arma el suyo en su sampler y lo comparte;
// los demás de la sala lo ven en la lista y lo escuchan (se carga en su sampler). Viajan por el
// servidor de salas (server/rooms), que guarda los últimos mientras la sala exista.
//
// Un loop es el patrón y los ajustes de los pads que suenan. Solo pads con su sonido de fábrica: lo
// grabado con el micrófono o cargado de un archivo no viaja (pesa demasiado)

export type Loop = {
  bpm: number
  swing: number // índice en SWINGS
  bars: number // 1, 2 o 4
  hits: [pad: number, step: number, vel: number][]
  pads: [pad: number, tune: number, decay: number, cutoff: number, gain: number][]
}
export type RoomLoop = { key: string; nick: string; loop: Loop }

// Los topes son los mismos que en server/rooms/index.js (cleanLoop): si cambian acá, cambian allá
const PADS = 64
const STEPS = 64
export const LOOP_HITS = 1024
const n01 = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1
const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi

// Lo que llega de otra persona no se cree: fuera de rango, se descarta entero
export const cleanLoop = (v: unknown): Loop | null => {
  if (!v || typeof v !== "object") return null
  const l = v as Record<string, unknown>
  if (!int(l.bpm, 60, 180) || !int(l.swing, 0, 4) || ![1, 2, 4].includes(l.bars as number)) return null
  if (!Array.isArray(l.hits) || !Array.isArray(l.pads) || l.hits.length > LOOP_HITS || l.pads.length > PADS) return null
  const steps = (l.bars as number) * 16
  for (const h of l.hits) if (!Array.isArray(h) || !int(h[0], 0, PADS - 1) || !int(h[1], 0, Math.min(steps, STEPS) - 1) || !n01(h[2])) return null
  for (const p of l.pads) if (!Array.isArray(p) || !int(p[0], 0, PADS - 1) || !int(p[1], -12, 12) || !n01(p[2]) || !n01(p[3]) || !n01(p[4])) return null
  return { bpm: l.bpm as number, swing: l.swing as number, bars: l.bars as number, hits: l.hits as Loop["hits"], pads: l.pads as Loop["pads"] }
}

// --- La lista de la sala --- (joined: hay conexión con la sala del estudio, así que se puede compartir;
// playing: el loop que suena en los parlantes del cuarto, para todos, y quién lo puso)
const KEEP = 6 // como el servidor
export type OnAir = { key: string; nick: string } | null
type State = { joined: boolean; loops: RoomLoop[]; playing: OnAir }
let state: State = { joined: false, loops: [], playing: null }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const setRoomLoops = (joined: boolean, list: RoomLoop[] = [], playing: OnAir = null) => {
  state = { joined, loops: list.slice(-KEEP), playing }
  emit()
}
export const addRoomLoop = (l: RoomLoop) => setRoomLoops(state.joined, [...state.loops.filter((o) => o.key !== l.key), l], state.playing)
export const setOnAir = (playing: OnAir) => {
  state = { ...state, playing }
  emit()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
const read = () => state
const outside: State = { joined: false, loops: [], playing: null }
export const useRoomLoops = () => useSyncExternalStore(subscribe, read, () => outside)

// El sampler pide compartir o poner algo en los parlantes; la conexión con la sala (Ascii3D) lo manda
export const SHARE_LOOP_EVENT = "ts-compartir-loop"
export const shareLoop = (loop: Loop) => window.dispatchEvent(new CustomEvent(SHARE_LOOP_EVENT, { detail: loop }))
export const PLAY_LOOP_EVENT = "ts-parlantes"
export const playOnSpeakers = (key: string | null) => window.dispatchEvent(new CustomEvent(PLAY_LOOP_EVENT, { detail: key }))
