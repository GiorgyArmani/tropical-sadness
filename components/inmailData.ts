"use client"

// El inmail: los mensajes que el equipo deja a todos los visitantes, adentro de tropi.OS. Para mandar uno
// nuevo se agrega arriba en MESSAGES (con un id que no se repita) y se publica: le llega a cada visitante
// la próxima vez que encienda, con su ventana y su campanita. Lo leído se guarda en el dispositivo.
// shortcut: los mensajes viven en el código (cada uno pide un deploy); si hacen falta sin deploy, pasarlos a Supabase o al bucket como radio.json

import { useSyncExternalStore } from "react"
import { DUCK_EVENT } from "./MusicBar"
import { POWER_EVENT } from "./power"

// Los regalos: al reclamarlos su id queda en la lista de logros (useVisited) y la pieza se abre en el creador.
// part/index es su lugar en LOOK_PARTS; randomLook no los saca al azar (van al final de su lista)
export const GIFTS = {
  "regalo-tunica": { part: "dress", index: 5 }, // la túnica 革命
  "regalo-conejo": { part: "face", index: 3 }, // la máscara de conejo
  "regalo-sombrero": { part: "crown", index: 8 }, // el sombrero vueltiao
  "regalo-corona": { part: "crown", index: 9 }, // la corona de 8 puntas
  "regalo-lentes": { part: "face", index: 4 }, // los lentes plateados del estreno de Antauri
} as const
export type GiftId = keyof typeof GIFTS
// El regalo de esa pieza, si es uno
export const giftOf = (part: string, index: number) => (Object.keys(GIFTS) as GiftId[]).find((g) => GIFTS[g].part === part && GIFTS[g].index === index)

type Text = { es: string; en: string }
export type Mail = { id: string; date: string; from: string; subject: Text; body: Text; gift?: GiftId[] }

// El más nuevo primero
export const MESSAGES: Mail[] = [
  {
    id: "evento-2026-12-11",
    date: "11/12/2026",
    from: "tropical sadness 革命",
    subject: { es: "hoy: estreno de antauri, 7:30 pm", en: "tonight: antauri premiere, 7:30 pm" },
    body: {
      es: "nuestro primer evento: ANTAURI @ WILD SESSIONS | BOCHKA/INDUSTRIAL TECHNO SET | BUENOS AIRES 13.11.3026. hoy a las 7:30 pm hora de argentina, en el anfiteatro. a quien se conecte le dejamos estos lentes plateados: reclámalos, póntelos y nos vemos en la pista. \"holis, gracias por venir a escuchar el set con nosotros, te dejamos unos lentecitos de regalo, te amo\" —antauri",
      en: "our first event: ANTAURI @ WILD SESSIONS | BOCHKA/INDUSTRIAL TECHNO SET | BUENOS AIRES 13.11.3026. tonight at 7:30 pm argentina time, in the amphitheater. everyone who logs on gets these silver glasses: claim them, put them on and see you on the dance floor. \"hi, thanks for coming to listen to the set with us, we left you some little glasses as a gift, love you\" —antauri",
    },
    gift: ["regalo-lentes"],
  },
  {
    id: "evento-2026-12-10",
    date: "10/12/2026",
    from: "tropical sadness 革命",
    subject: { es: "una corona para ti", en: "a crown for you" },
    body: {
      es: "el regalo de hoy: una corona de oro de 8 puntas, ladeada como se debe. reclámala y póntela; puedes quitártela o cambiarla cuando quieras en el creador de avatar.",
      en: "today's gift: an 8-point gold crown, tilted the way it should be. claim it and wear it; you can take it off or change it anytime in the avatar creator.",
    },
    gift: ["regalo-corona"],
  },
  {
    id: "evento-2026-12-08",
    date: "08/12/2026",
    from: "tropical sadness 革命",
    subject: { es: "dos regalos más para ti", en: "two more gifts for you" },
    body: {
      es: "hoy te dejamos dos piezas nuevas: la máscara de conejo y el sombrero vueltiao. reclámalas y póntelas; puedes quitártelas o cambiarlas cuando quieras en el creador de avatar. y hay peinados nuevos para todos: rizos, afro, trenzas y rapado.",
      en: "today we left you two new pieces: the rabbit mask and the vueltiao hat. claim them and wear them; you can take them off or change them anytime in the avatar creator. and there are new hairstyles for everyone: curls, afro, braids and buzz cut.",
    },
    gift: ["regalo-conejo", "regalo-sombrero"],
  },
  {
    id: "evento-2026-12-06",
    date: "06/12/2026",
    from: "tropical sadness 革命",
    subject: { es: "un regalo de bienvenida para ti", en: "a welcome gift for you" },
    body: {
      es: "gracias por ser parte del beta test, que sigue abierto hasta el domingo 13/12. para celebrarlo te dejamos una pieza única: la túnica 革命, negra, con nuestros kanjis en verde y amarillo. reclámala y póntela; luego puedes cambiarla cuando quieras en el creador de avatar.",
      en: "thanks for being part of the beta test, open until sunday 12/13. to celebrate, we left you a one-of-a-kind piece: the 革命 tunic, black, with our kanji in green and yellow. claim it and wear it; you can change it anytime in the avatar creator.",
    },
    gift: ["regalo-tunica"],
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
