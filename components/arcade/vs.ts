// El duelo de ladrillos: lo que une la ventana del arcade (ArcadeGame) con la conexión a las salas (ascii3d/net.ts), igual
// que domino/store.ts, y por el mismo evento. El servidor (server/rooms) junta a los dos y pasa los pozos y las filas
import { useSyncExternalStore } from "react"
import { DOMINO_SEND_EVENT } from "../domino/store"
import type { Versus } from "./types"

export type VsSend = { t: "vs"; a: "find" | "quit" | "lost" } | { t: "vs"; a: "board"; board: string } | { t: "vs"; a: "atk"; n: number }
const send = (m: VsSend) => window.dispatchEvent(new CustomEvent(DOMINO_SEND_EVENT, { detail: m }))

// match: cuál duelo es (0: ninguno, se juega solo); won null al terminar: se cortó la conexión
type State = { phase: "off" | "wait" | "play" | "end"; match: number; foe: string; won: boolean | null }
const OFF: State = { phase: "off", match: 0, foe: "", won: null }
let state = OFF
let matches = 0
const subs = new Set<() => void>()
const set = (next: State) => {
  state = next
  subs.forEach((f) => f())
}
// Lo que cambia durante el juego no pasa por React: el juego lo lee en cada cuadro
let board = ""
let pending = 0
export const versus: Versus = {
  attack: (n) => send({ t: "vs", a: "atk", n }),
  take: () => {
    const n = pending
    pending = 0
    return n
  },
  pending: () => pending,
  show: (b) => send({ t: "vs", a: "board", board: b }),
  foe: () => board,
}

export const findVs = () => {
  set({ ...OFF, phase: "wait" })
  send({ t: "vs", a: "find" })
}
export const quitVs = () => {
  if (state === OFF) return
  set(OFF)
  send({ t: "vs", a: "quit" })
}
export const loseVs = () => send({ t: "vs", a: "lost" })
// Se cayó la conexión: el servidor ya dio el duelo (o la espera) por terminado
export const vsCut = () => {
  if (state.phase === "wait" || state.phase === "play") set({ ...state, phase: "end", won: null })
}
// Lo que llega del servidor
export const setVs = (m: { a?: unknown; foe?: unknown; board?: unknown; n?: unknown; won?: unknown }) => {
  if (m.a === "go") {
    if (state.phase !== "wait") return send({ t: "vs", a: "quit" }) // se canceló justo cuando apareció
    board = ""
    pending = 0
    set({ phase: "play", match: ++matches, foe: String(m.foe), won: null })
  } else if (state.phase !== "play") return
  else if (m.a === "board" && typeof m.board === "string") board = m.board
  else if (m.a === "atk" && typeof m.n === "number") pending += m.n
  else if (m.a === "end") set({ ...state, phase: "end", won: m.won === true })
}
export const vsPhase = () => state.phase

export const useVs = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state,
    () => state,
  )
