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
  goal?: number // a cuántos puntos va la partida (un servidor de antes no lo manda: 100)
  match?: boolean // un cruce de torneo: los puestos no se eligen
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

// El torneo de la sala, como lo manda el servidor (server/rooms/torneo.js): la inscripción por parejas y las llaves
export type TorView = {
  goal: number
  phase: "open" | "on" | "done"
  pairs: [string, string | null][] // sin compañero: juega con un bot
  rounds: { p: [number | null, number | null]; win: 0 | 1 | null; table: number | null }[][] // p: números de pareja
  champ: number | null
}
// Lo del torneo viaja por el mismo camino que las jugadas, con su propio t (ver net.ts domino)
export type TorSend = { t: "tor"; a: "join"; mate?: string } | { t: "tor"; a: "leave" } | { t: "tor"; a: "open"; key: string; goal: number } | { t: "tor"; a: "go" | "end"; key: string }

export const DOMINO_SEND_EVENT = "ts-domino-send"
export const DOMINO_CALL_EVENT = "ts-domino-call" // el servidor sentó a uno en la mesa de su cruce del torneo: se abre esa mesa (detail: cuál)
export const TORNEO_OPEN_EVENT = "ts-torneo-open" // terminó el cruce que jugaba o miraba: se cierra la mesa y se abre la pizarra, a esperar el siguiente
let asked: number | null = null // la mesa en la que se pidió puesto por última vez
export const sendDomino = (m: DomSend | TorSend) => {
  if (m.a === "sit") {
    asked = m.table
    set({ full: null }) // lo de una vez anterior no cuenta
  } else if ("t" in m) set({ torErr: null })
  window.dispatchEvent(new CustomEvent(DOMINO_SEND_EVENT, { detail: m }))
}

// open: la mesa cuya ventana está abierta (con sala o contra bots), para sentar al avatar en su silla.
// full: la mesa que estaba llena (solo esa: las otras se pueden pedir igual)
// tor: el torneo de la sala (null: no hay); torErr: lo que el servidor le contestó al organizador ("key", "pairs")
let state: { online: boolean; table: number | null; view: DomView | null; full: number | null; open: number | null; tor: TorView | null; torErr: string | null } = {
  online: false,
  table: null,
  view: null,
  full: null,
  open: null,
  tor: null,
  torErr: null,
}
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
export const setDominoOnline = (online: boolean) => set(online ? { online } : { online, table: null, view: null, tor: null, torErr: null })
// Lo que llega del servidor: { table, view } (table null: ya no está sentado; full: la mesa estaba llena)
export const setDominoView = (m: { table?: unknown; view?: unknown; full?: unknown; call?: unknown; done?: unknown }) => {
  if (m.done === true) return void window.dispatchEvent(new Event(TORNEO_OPEN_EVENT)) // la mesa sigue como estaba hasta que su ventana se cierre (y se levante)
  set({ table: typeof m.table === "number" ? m.table : null, view: m.view && typeof m.view === "object" ? (m.view as DomView) : null, full: m.full === true ? asked : null })
  if (m.call === true && typeof m.table === "number") window.dispatchEvent(new CustomEvent(DOMINO_CALL_EVENT, { detail: m.table }))
}
// Lo que llega del torneo: { view } (null: no hay) o { err }
export const setTorneo = (m: { view?: unknown; err?: unknown }) =>
  set(typeof m.err === "string" ? { torErr: m.err } : { tor: m.view && typeof m.view === "object" ? (m.view as TorView) : null, torErr: null })

export const useDomino = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state,
    () => state,
  )
