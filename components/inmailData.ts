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
  "regalo-lentes-amarillos": { part: "face", index: 5 }, // los amarillos del segundo set de Antauri (14/12)
  "regalo-caja": { part: "hand", index: 7 }, // la caja de regalo de la navidad 2026
} as const
export type GiftId = keyof typeof GIFTS
// El regalo de esa pieza, si es uno
export const giftOf = (part: string, index: number) => (Object.keys(GIFTS) as GiftId[]).find((g) => GIFTS[g].part === part && GIFTS[g].index === index)

// Los fuegos artificiales de la navidad: no son una pieza del avatar, así que no van en GIFTS. Le llegan solos a cada quien
// desde las 00:00 del 25/12 en Venezuela hasta que pasa Reyes (TropicalSadnessLanding) y se lanzan en las salas (Ascii3D)
// shortcut: vale la hora del dispositivo; quien la adelante los recibe antes
export const FUEGOS = "regalo-fuegos"
const FUEGOS_AT = "2026-12-25T00:00:00-04:00"
const XMAS_END = "2027-01-07T00:00:00-04:00"
export const fuegosOpen = (now = Date.now()) => now >= Date.parse(FUEGOS_AT) && now < Date.parse(XMAS_END)

type Text = { es: string; en: string }
// until: hasta cuándo se puede reclamar el regalo; después solo lo conserva quien ya lo tenía.
// late: lo que se lee cuando ya no se puede reclamar (sin él, lo del beta test). at: cuándo llega el mensaje (sin él, al publicarse)
// event: el regalo no se reclama aquí: llega solo a quien esté en el anfiteatro entre from y to (TropicalSadnessLanding)
export type LiveEvent = { from: string; to: string; got: Text }
export type Mail = { id: string; date: string; from: string; subject: Text; body: Text; gift?: GiftId[]; until?: string; late?: Text; at?: string; event?: LiveEvent }
// El beta test cierra el domingo 20/12 a medianoche, hora de Argentina
const BETA_END = "2026-12-21T00:00:00-03:00"
export const giftOpen = (m: Mail) => !m.event && (!m.until || Date.now() < Date.parse(m.until))
// El evento con regalo que está pasando ahora (para entregarlo en el anfiteatro)
export const liveEvents = (now = Date.now()) => MESSAGES.filter((m) => m.gift && m.event && now >= Date.parse(m.event.from) && now < Date.parse(m.event.to))
export const eventOver = (m: Mail) => !!m.event && Date.now() >= Date.parse(m.event.to)

// El más nuevo primero (los que todavía no llegan, también: useMessages los quita de arriba)
export const MESSAGES: Mail[] = [
  {
    id: "fuegos-2026-12-25",
    date: "25/12/2026",
    from: "tropical sadness 革命",
    at: FUEGOS_AT,
    subject: { es: "¡feliz navidad! tienes fuegos artificiales", en: "merry christmas! you got fireworks" },
    body: {
      es: "son las doce. desde ahora tienes fuegos artificiales: entra a cualquier sala 3D y lánzalos con la tecla F, o con el botón de la chispa junto a los gestos. los ve toda la sala, y no se acaban. a quien entre hasta el 6 de enero también le llegan solos. feliz navidad, de parte de todo el equipo.",
      en: "it's midnight. from now on you have fireworks: go into any 3D room and launch them with the F key, or with the spark button next to the gestures. the whole room sees them, and they never run out. anyone who logs on through january 6 gets them too. merry christmas from the whole team.",
    },
  },
  {
    id: "navidad-2026-12-24",
    date: "24/12/2026",
    from: "tropical sadness 革命",
    subject: { es: "un regalo de navidad para ti", en: "a christmas gift for you" },
    body: {
      es: "esta navidad hay una caja de regalo para cada quien: roja, con su lazo blanco. reclámala y llévala en la mano por las salas; puedes soltarla o volver a tomarla cuando quieras en el creador de avatar. y quédate cerca: a las 00:00 del 25, hora de venezuela, te llega otra sorpresa.",
      en: "this christmas there is a gift box for everyone: red, with a white bow. claim it and carry it around the rooms; you can put it down or pick it up again anytime in the avatar creator. and stick around: at 00:00 on the 25th, venezuela time, another surprise arrives.",
    },
    gift: ["regalo-caja"],
    until: XMAS_END,
    late: { es: "este regalo era para quienes pasaron la navidad aquí.", en: "this gift was for those who spent christmas here." },
  },
  {
    id: "evento-2026-12-14",
    date: "14/12/2026",
    from: "tropical sadness 革命",
    subject: { es: "hoy: antauri otra vez, 7 pm", en: "tonight: antauri again, 7 pm" },
    body: {
      es: "DJ ANTAURI vuelve al anfiteatro: hoy a las 7 pm hora de venezuela. esta vez los lentes son amarillos, y solo los recibe quien esté en el anfiteatro durante el set: entra y te llegan solos, ya puestos. nos vemos en la pista. \"bienvenidos de vuelta a la mejor matine de venekia, hoy pura maquina latina pa que te lo goces, gracias mis amores\" —antauri",
      en: "DJ ANTAURI is back in the amphitheater: tonight at 7 pm venezuela time. this time the glasses are yellow, and only those in the amphitheater during the set get them: come in and they arrive on their own, already on. see you on the dance floor. \"welcome back to the best matinee in venekia, today it's pure latin machine for you to enjoy, thank you my loves\" —antauri",
    },
    gift: ["regalo-lentes-amarillos"],
    // shortcut: la ventana es por reloj, no por si el stream está en vivo; si el set se corre, mover from/to
    event: { from: "2026-12-14T19:00:00-04:00", to: "2026-12-15T00:00:00-04:00", got: { es: "los lentes amarillos de antauri", en: "antauri's yellow glasses" } },
  },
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
    // El primero se reclamaba desde el inmail esa noche (antes de la entrega en el anfiteatro)
    event: { from: "2026-12-11T19:30:00-03:00", to: "2026-12-12T00:00:00-03:00", got: { es: "los lentes plateados de antauri", en: "antauri's silver glasses" } },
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
    until: BETA_END,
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
    until: BETA_END,
  },
  {
    id: "evento-2026-12-06",
    date: "06/12/2026",
    from: "tropical sadness 革命",
    subject: { es: "un regalo de bienvenida para ti", en: "a welcome gift for you" },
    body: {
      es: "gracias por ser parte del beta test, que sigue abierto hasta el domingo 20/12. para celebrarlo te dejamos una pieza única: la túnica 革命, negra, con nuestros kanjis en verde y amarillo. reclámala y póntela; luego puedes cambiarla cuando quieras en el creador de avatar.",
      en: "thanks for being part of the beta test, open until sunday 12/20. to celebrate, we left you a one-of-a-kind piece: the 革命 tunic, black, with our kanji in green and yellow. claim it and wear it; you can change it anytime in the avatar creator.",
    },
    gift: ["regalo-tunica"],
    until: BETA_END,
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

// Los mensajes que ya llegaron: uno con hora (at) aparece solo, con la página abierta, cuando le toca
const everySecond = (tick: () => void) => {
  const id = setInterval(tick, 1000)
  return () => clearInterval(id)
}
const arrived = () => MESSAGES.filter((m) => !m.at || Date.now() >= Date.parse(m.at)).length
export const useMessages = () => MESSAGES.slice(-useSyncExternalStore(everySecond, arrived, () => MESSAGES.filter((m) => !m.at).length))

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
