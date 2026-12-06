"use client"

// La ventana del inmail (los mensajes de inmailData.ts) y su botón en la barra de tareas. Cuando hay algo
// sin leer, unos segundos después de encender suena la campanita y el botón parpadea hasta que se abre
import { useEffect, useState } from "react"
import OsIcon from "./OsIcon"
import PixelIcon from "./PixelIcon"
import { GIFT_ID, MESSAGES, markRead, playMailChime, useReadIds } from "./inmailData"
import { useLang } from "./lang"
import { usePowered } from "./power"
import { pushRooms } from "./profile"
import { unlockRoom, useVisited } from "./useVisited"

const ARRIVE_MS = 6000 // después del arranque y de que entra la radio
const RING_MS = 20000 // mientras no se abra, la campanita vuelve a sonar

export function InmailToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  const read = useReadIds()
  const unread = MESSAGES.filter((m) => !read.includes(m.id)).length
  const powered = usePowered()
  const waiting = powered && unread > 0 && !open
  const [arrived, setArrived] = useState(false)

  // Llega el correo: suena y el botón parpadea; mientras siga sin abrirse, vuelve a sonar
  useEffect(() => {
    if (!waiting) return
    let ring = 0
    const id = window.setTimeout(() => {
      setArrived(true)
      playMailChime()
      ring = window.setInterval(playMailChime, RING_MS)
    }, ARRIVE_MS)
    return () => {
      clearTimeout(id)
      clearInterval(ring)
    }
  }, [waiting])

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={unread ? `Inmail: ${unread} sin leer` : "Inmail"}
      aria-expanded={open}
      className={`ts-px-btn ts-os relative h-7 gap-1.5 px-1.5 ${open ? "ts-px-btn--on" : waiting && arrived ? "ts-mail-new" : ""}`}
    >
      <OsIcon name="mail" />
      <span className="hidden sm:inline">inmail</span>
      {unread > 0 && <span className="ts-bold absolute -right-1 -top-1 min-w-4 bg-[#e8479f] px-1 text-[10px] leading-4 text-white">{unread}</span>}
    </button>
  )
}

export default function Inmail({ open, onOpenChange, nick, onGift }: { open: boolean; onOpenChange: (open: boolean) => void; nick: string; onGift: () => void }) {
  const lang = useLang()
  const t = (x: { es: string; en: string }) => (lang === "en" ? x.en : x.es)
  const read = useReadIds()
  const visited = useVisited()
  // Se abre en el primero sin leer
  const [sel, setSel] = useState(() => MESSAGES.find((m) => !read.includes(m.id))?.id ?? MESSAGES[0]?.id)

  // Lo que está abierto queda leído
  useEffect(() => {
    if (open && sel) markRead(sel)
  }, [open, sel])

  if (!open) return null
  const mail = MESSAGES.find((m) => m.id === sel) ?? MESSAGES[0]
  const claimed = visited.includes(GIFT_ID)
  return (
    <div
      role="dialog"
      aria-labelledby="ts-inmail-title"
      onKeyDown={(e) => e.key === "Escape" && onOpenChange(false)}
      className="ts-win ts-win--float ts-os absolute left-1/2 top-1/2 z-40 flex max-h-[calc(100%-1rem)] w-[min(26rem,calc(100%-1rem))] -translate-x-1/2 -translate-y-1/2 flex-col"
    >
      <div className="ts-win-title ts-bold">
        <OsIcon name="mail" />
        <p id="ts-inmail-title" className="min-w-0 flex-1 truncate">
          inmail - {nick}
        </p>
        <button type="button" onClick={() => onOpenChange(false)} aria-label="Cerrar" className="ts-win-ctl">
          <PixelIcon name="close" className="h-2 w-2" />
        </button>
      </div>
      {/* La bandeja arriba, el mensaje abajo */}
      <ul className="ts-inset m-2 mb-0 shrink-0 bg-white">
        {MESSAGES.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => setSel(m.id)}
              className={`flex w-full gap-2 px-1.5 py-0.5 text-left ${m.id === mail?.id ? "bg-[#2a1670] text-white" : ""} ${read.includes(m.id) ? "" : "ts-bold"}`}
            >
              <span className="min-w-0 flex-1 truncate">{t(m.subject)}</span>
              <span className="shrink-0 opacity-70">{m.date}</span>
            </button>
          </li>
        ))}
      </ul>
      {mail && (
        <div className="min-h-0 overflow-y-auto px-2 pb-2 pt-2">
          <p className="opacity-70">
            {lang === "en" ? "from" : "de"}: {mail.from}
          </p>
          <p className="ts-bold">{t(mail.subject)}</p>
          <p className="mt-2 leading-snug">{t(mail.body)}</p>
          {mail.gift && (
            <div className="mt-3 flex items-center justify-end gap-2">
              {/* La túnica, en chico: negra, con los kanjis en amarillo y verde */}
              <span aria-hidden="true" className="ts-inset ts-bold mr-auto bg-black px-2 py-1 text-lg leading-tight [writing-mode:vertical-rl]">
                <span className="text-[#ffd600]">革</span>
                <span className="text-[#5cff8a]">命</span>
              </span>
              {claimed ? (
                <p>{lang === "en" ? "it's yours. change it anytime in the avatar creator." : "ya es tuya. cámbiala cuando quieras en el creador de avatar."}</p>
              ) : (
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    unlockRoom(GIFT_ID)
                    void pushRooms()
                    onGift()
                  }}
                  className="ts-px-btn ts-px-btn--primary h-7 px-3"
                >
                  {lang === "en" ? "claim my tunic" : "reclamar mi túnica"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
