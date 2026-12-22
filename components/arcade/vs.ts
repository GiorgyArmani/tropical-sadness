// El duelo de ladrillos: lo que une la ventana del arcade (ArcadeGame) con la conexión a las salas (ascii3d/net.ts), igual
// que domino/store.ts, y por el mismo evento. El servidor (server/rooms) junta a los dos, repite las
// jugadas de cada uno y dice quién ganó
import { useSyncExternalStore } from "react"
import { DOMINO_SEND_EVENT } from "../domino/store"
import type { Versus } from "./types"

export type VsSend = { t: "vs"; a: "find" | "quit" } | { t: "vs"; a: "ops"; ops: string; n: number }
const send = (m: VsSend) => window.dispatchEvent(new CustomEvent(DOMINO_SEND_EVENT, { detail: m }))

// match: cuál duelo es (0: ninguno, se juega solo); won null al terminar: se cortó la conexión.
// waiting: quién espera rival, en cualquier sala; notice: lo mismo, mientras se muestra el aviso (DuelNotice)
type State = { phase: "off" | "wait" | "play" | "end"; match: number; foe: string; won: boolean | null; waiting: string | null; notice: string | null }
const OFF = { phase: "off", match: 0, foe: "", won: null } as const
let state: State = { ...OFF, waiting: null, notice: null }
let matches = 0
const subs = new Set<() => void>()
const set = (next: Partial<State>) => {
  state = { ...state, ...next }
  subs.forEach((f) => f())
}
// Lo que cambia durante el juego no pasa por React: el juego lo lee en cada cuadro
let seed = 0
let board = ""
let pending = 0
export const versus: Versus = {
  seed: () => seed,
  pending: () => pending,
  foe: () => board,
  sent: (ops, garbage) => {
    pending -= garbage
    send({ t: "vs", a: "ops", ops, n: garbage })
  },
}

export const findVs = () => {
  set({ ...OFF, phase: "wait" })
  send({ t: "vs", a: "find" })
}
export const quitVs = () => {
  if (state.phase === "off") return
  set(OFF)
  send({ t: "vs", a: "quit" })
}
// Si el servidor ya lo tiene a uno en un arcade (antes de eso, no hace caso a quien busca duelo). El evento avisa cuando llega
export const VS_HERE_EVENT = "ts-vs-aqui"
let here = false
export const vsHere = () => here
export const setVsHere = () => {
  here = true
  window.dispatchEvent(new Event(VS_HERE_EVENT))
}
// Se cayó la conexión: el servidor ya dio el duelo (o la espera) por terminado
export const vsCut = () => {
  here = false
  const cut = state.phase === "wait" || state.phase === "play"
  set({ waiting: null, notice: null, ...(cut ? { phase: "end", won: null } : {}) })
}
// Quién espera rival. El aviso sale a lo sumo una vez por minuto, y se quita solo (en la máquina se sigue viendo)
const NOTICE_MS = 15000
let noticeAt = -Infinity
let noticeTimer: ReturnType<typeof setTimeout> | undefined
const setWaiting = (waiting: string | null) => {
  clearTimeout(noticeTimer)
  const show = !!waiting && performance.now() - noticeAt > 60000
  set({ waiting, notice: show ? waiting : null })
  if (!show) return
  noticeAt = performance.now()
  noticeTimer = setTimeout(() => set({ notice: null }), NOTICE_MS)
}
// Lo que llega del servidor
export const setVs = (m: { a?: unknown; nick?: unknown; foe?: unknown; seed?: unknown; board?: unknown; n?: unknown; won?: unknown }) => {
  if (m.a === "wait") return setWaiting(typeof m.nick === "string" ? m.nick : null)
  if (m.a === "go") {
    if (state.phase !== "wait") return send({ t: "vs", a: "quit" }) // se canceló justo cuando apareció
    seed = Number(m.seed)
    board = ""
    pending = 0
    set({ phase: "play", match: ++matches, foe: String(m.foe), won: null })
  } else if (state.phase !== "play") return
  else if (m.a === "board" && typeof m.board === "string") board = m.board
  else if (m.a === "atk" && typeof m.n === "number") pending += m.n
  else if (m.a === "end") set({ phase: "end", won: m.won === true })
}
export const vsPhase = () => state.phase

export const useVs = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state,
    () => state,
  )
