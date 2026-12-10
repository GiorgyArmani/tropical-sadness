// Lo que une la ventana del dominó (DominoGame) con la conexión a las salas (ascii3d/net.ts), que vive dentro
// de Ascii3D: la conexión guarda aquí la mesa que manda el servidor, y la ventana pide jugadas con un evento
// (Ascii3D se lo pasa a la conexión). online: hay sala en vivo para jugar con otras personas
import { useSyncExternalStore } from "react"

export type Tile = [number, number]
// La mesa como la ve quien está sentado (server/rooms/domino.js viewFor)
export type DomView = {
  seats: (string | null)[]
  you: number // -1: mirando (mesa llena)
  score: [number, number]
  hand: {
    mine: Tile[]
    counts: number[]
    line: Tile[]
    turn: number
    last: { seat: number; tile: Tile | null } | null
    end: { team: number | null; points: number; tranque: boolean; capicua: boolean } | null
    all: Tile[][] | null
  } | null
}
export type DomSend = { a: "sit"; table: number; seat?: number } | { a: "stand" } | { a: "start" } | { a: "play"; tile: Tile; side: 0 | 1 } | { a: "pass" }

export const DOMINO_SEND_EVENT = "ts-domino-send"
let asked: number | null = null // la mesa en la que se pidió puesto por última vez
export const sendDomino = (m: DomSend) => {
  if (m.a === "sit") {
    asked = m.table
    set({ full: null }) // lo de una vez anterior no cuenta
  }
  window.dispatchEvent(new CustomEvent(DOMINO_SEND_EVENT, { detail: m }))
}

// open: la mesa cuya ventana está abierta (con sala o contra bots), para sentar al avatar en su silla.
// full: la mesa que estaba llena (solo esa: las otras se pueden pedir igual)
let state: { online: boolean; table: number | null; view: DomView | null; full: number | null; open: number | null } = { online: false, table: null, view: null, full: null, open: null }
const subs = new Set<() => void>()
const set = (next: Partial<typeof state>) => {
  state = { ...state, ...next }
  subs.forEach((f) => f())
}
// Al cerrar la ventana el "llena" se olvida: la próxima vez se vuelve a pedir puesto
export const setDominoOpen = (open: number | null) => set(open === null ? { open, full: null } : { open })
// La silla del avatar propio: la mesa abierta y el puesto (contra bots, o mientras se espera puesto, el 0)
export const dominoSeat = () => {
  if (state.open === null) return null
  const seat = state.table === state.open ? (state.view?.you ?? 0) : 0
  return seat < 0 ? null : { table: state.open, seat } // quien mira (-1) se queda de pie
}
export const setDominoOnline = (online: boolean) => set(online ? { online } : { online, table: null, view: null })
// Lo que llega del servidor: { table, view } (table null: ya no está sentado; full: la mesa estaba llena)
export const setDominoView = (m: { table?: unknown; view?: unknown; full?: unknown }) =>
  set({ table: typeof m.table === "number" ? m.table : null, view: m.view && typeof m.view === "object" ? (m.view as DomView) : null, full: m.full === true ? asked : null })

export const useDomino = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state,
    () => state,
  )
