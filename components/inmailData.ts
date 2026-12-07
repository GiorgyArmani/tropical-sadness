"use client"

// El inmail: los mensajes que el equipo deja a todos los visitantes, adentro de tropi.OS. Para mandar uno
// nuevo se agrega arriba en MESSAGES (con un id que no se repita) y se publica: le llega a cada visitante
// la próxima vez que encienda, con su ventana y su campanita. Lo leído se guarda en el dispositivo.
// shortcut: los mensajes viven en el código (cada uno pide un deploy); si hacen falta sin deploy, pasarlos a Supabase o al bucket como radio.json

import { useSyncExternalStore } from "react"
import { DUCK_EVENT } from "./MusicBar"
import { POWER_EVENT } from "./power"

export const GIFT_ID = "regalo-tunica" // queda en la lista de logros (useVisited) al reclamar la túnica 革命
export const GIFT_DRESS = 5 // su número en LOOK_PARTS.dress

type Text = { es: string; en: string }
export type Mail = { id: string; date: string; from: string; subject: Text; body: Text; gift?: boolean }

// El más nuevo primero
export const MESSAGES: Mail[] = [
  {
    id: "evento-2026-12-06",
    date: "06/12/2026",
    from: "tropical sadness 革命",
    subject: { es: "un regalo de bienvenida para ti", en: "a welcome gift for you" },
    body: {
      es: "gracias por ser parte del beta test, que sigue abierto hasta el domingo 13/12. para celebrarlo te dejamos una pieza única: la túnica 革命, negra, con nuestros kanjis en verde y amarillo. reclámala y póntela; luego puedes cambiarla cuando quieras en el creador de avatar.",
      en: "thanks for being part of the beta test, open until sunday 12/13. to celebrate, we left you a one-of-a-kind piece: the 革命 tunic, black, with our kanji in green and yellow. claim it and wear it; you can change it anytime in the avatar creator.",
    },
    gift: true,
  },
]

const KEY = "ts-inmail" // los ids leídos
let read: string[] | null = null // en modo privado, lo de esta visita
const listeners = new Set<() => void>()
const readIds = () => {
  if (read) return read
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    read = Array.isArray(v) ? v : []
  } catch {
    read = []
  }
  return read
}
export const markRead = (id: string) => {
  if (readIds().includes(id)) return
  read = [...readIds(), id]
  try {
    localStorage.setItem(KEY, JSON.stringify(read))
  } catch {}
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
// Los ids leídos; en el servidor, todos (así no se ve el aviso antes de saber)
const ALL = MESSAGES.map((m) => m.id)
export const useReadIds = () => useSyncExternalStore(subscribe, readIds, () => ALL)

// La campanita de "te llegó un mail". El audio se prepara al encender (dentro del toque: el iPhone lo
// exige) y suena después, cuando llega el mensaje. Limpia, con el pico cerca de 0.5; la radio baja un momento
let ac: AudioContext | null = null
if (typeof window !== "undefined") {
  window.addEventListener(POWER_EVENT, (e) => {
    if (!(e as CustomEvent<boolean>).detail) return
    try {
      ac ??= new AudioContext()
      if (ac.state === "suspended") void ac.resume()
    } catch {} // sin audio el inmail llega igual, en silencio
  })
}
export const playMailChime = () => {
  if (!ac) return
  window.dispatchEvent(new CustomEvent(DUCK_EVENT, { detail: { ms: 1600, to: 0.15 } }))
  const t0 = ac.currentTime + 0.05
  // Dos notas que suben (sol, re), como la campana de un correo viejo, con un armónico suave encima
  for (const [freq, at] of [
    [784, 0],
    [1175, 0.16],
  ]) {
    for (const [mul, peak] of [
      [1, 0.32],
      [2, 0.08],
    ]) {
      const osc = ac.createOscillator()
      osc.type = "sine"
      osc.frequency.value = freq * mul
      const g = ac.createGain()
      g.gain.setValueAtTime(0.0001, t0 + at)
      g.gain.exponentialRampToValueAtTime(peak, t0 + at + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.9)
      osc.connect(g).connect(ac.destination)
      osc.start(t0 + at)
      osc.stop(t0 + at + 0.95)
    }
  }
}
