// Lo que une la ventana del dominó (DominoGame) con la conexión a las salas (ascii3d/net.ts), que vive dentro
// de Ascii3D: la conexión guarda aquí la mesa que manda el servidor, y la ventana pide jugadas con un evento
// (Ascii3D se lo pasa a la conexión). online: hay sala en vivo para jugar con otras personas
import { useSyncExternalStore } from "react"

export type Tile = [number, number]
// La mesa como la ve quien está sentado (server/rooms/domino.js viewFor)
export type DomView = {
  seats: (string | null)[]
  you: number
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
export type DomSend = { a: "sit"; table: number } | { a: "stand" } | { a: "start" } | { a: "play"; tile: Tile; side: 0 | 1 } | { a: "pass" }

export const DOMINO_SEND_EVENT = "ts-domino-send"
export const sendDomino = (m: DomSend) => {
  if (m.a === "sit") set({ full: false }) // lo de una vez anterior no cuenta
  window.dispatchEvent(new CustomEvent(DOMINO_SEND_EVENT, { detail: m }))
}

// open: la mesa cuya ventana está abierta (con sala o contra bots), para sentar al avatar en su silla
let state: { online: boolean; table: number | null; view: DomView | null; full: boolean; open: number | null } = { online: false, table: null, view: null, full: false, open: null }
const subs = new Set<() => void>()
const set = (next: Partial<typeof state>) => {
  state = { ...state, ...next }
  subs.forEach((f) => f())
}
export const setDominoOpen = (open: number | null) => set({ open })
// La silla del avatar propio: la mesa abierta y el puesto (contra bots, o mientras se espera puesto, el 0)
export const dominoSeat = () => (state.open === null ? null : { table: state.open, seat: state.table === state.open ? (state.view?.you ?? 0) : 0 })
export const setDominoOnline = (online: boolean) => set(online ? { online } : { online, table: null, view: null })
// Lo que llega del servidor: { table, view } (table null: ya no está sentado; full: la mesa estaba llena)
export const setDominoView = (m: { table?: unknown; view?: unknown; full?: unknown }) =>
  set({ table: typeof m.table === "number" ? m.table : null, view: m.view && typeof m.view === "object" ? (m.view as DomView) : null, full: m.full === true })

export const useDomino = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state,
    () => state,
  )
