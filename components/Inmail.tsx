"use client"

// La ventana del inmail (los mensajes de inmailData.ts) y su botón en la barra de tareas. Cuando hay algo
// sin leer, unos segundos después de encender suena la campanita y el botón parpadea hasta que se abre
import { useEffect, useState } from "react"
import ItemIcon from "./ItemIcon"
import OsIcon from "./OsIcon"
import type { Look } from "./ascii3d/engine/avatars"
import PixelIcon from "./PixelIcon"
import { GIFTS, eventOver, giftOpen, markRead, playMailChime, useMessages, useReadIds } from "./inmailData"
import { useLang } from "./lang"
import { useDragWindow } from "./useDragWindow"
import { usePowered } from "./power"
import { pushRooms } from "./profile"
import { unlockRoom, useVisited } from "./useVisited"

const ARRIVE_MS = 6000 // después del arranque y de que entra la radio
const RING_MS = 20000 // mientras no se abra, la campanita vuelve a sonar

export function InmailToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  const read = useReadIds()
  const unread = useMessages().filter((m) => !read.includes(m.id)).length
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
      data-tour="inmail"
      aria-expanded={open}
      className={`ts-px-btn ts-os relative h-7 gap-1.5 px-1.5 ${open ? "ts-px-btn--on" : waiting && arrived ? "ts-mail-new" : ""}`}
    >
      <OsIcon name="mail" />
      <span className="hidden sm:inline">inmail</span>
      {unread > 0 && <span className="ts-bold absolute -right-1 -top-1 min-w-4 bg-[#e8479f] px-1 text-[10px] leading-4 text-white">{unread}</span>}
    </button>
  )
}

export default function Inmail({ open, onOpenChange, nick, onGift }: { open: boolean; onOpenChange: (open: boolean) => void; nick: string; onGift: (look: Partial<Look>) => void }) {
  const lang = useLang()
  const t = (x: { es: string; en: string }) => (lang === "en" ? x.en : x.es)
  const read = useReadIds()
  const visited = useVisited()
  const messages = useMessages()
  const win = useDragWindow()
  // Se abre en el primero sin leer
  const [sel, setSel] = useState(() => messages.find((m) => !read.includes(m.id))?.id ?? messages[0]?.id)

  // Lo que está abierto queda leído
  useEffect(() => {
    if (open && sel) markRead(sel)
  }, [open, sel])

  if (!open) return null
  const mail = messages.find((m) => m.id === sel) ?? messages[0]
  const claimed = !!mail?.gift?.every((g) => visited.includes(g))
  const one = mail?.gift?.length === 1
  return (
    <div
      role="dialog"
      aria-labelledby="ts-inmail-title"
      style={win.style}
      onKeyDown={(e) => e.key === "Escape" && onOpenChange(false)}
      className="ts-win ts-win--float ts-os absolute left-1/2 top-1/2 z-40 flex max-h-[calc(100%-1rem)] w-[min(30rem,calc(100%-1rem))] -translate-x-1/2 -translate-y-1/2 flex-col"
    >
      <div {...win.handle} className="ts-win-title ts-bold cursor-move touch-none select-none">
        <OsIcon name="mail" />
        <p id="ts-inmail-title" className="min-w-0 flex-1 truncate">
          inmail - {nick}
        </p>
        <button type="button" onClick={() => onOpenChange(false)} aria-label="Cerrar" className="ts-win-ctl">
          <PixelIcon name="close" className="h-2 w-2" />
        </button>
      </div>
      {/* La bandeja arriba, el mensaje abajo */}
      <ul className="ts-inset m-2 mb-0 max-h-[30dvh] shrink-0 overflow-y-auto bg-white">
        {messages.map((m) => (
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
          <p className="opacity-80">
            {lang === "en" ? "from" : "de"}: {mail.from}
          </p>
          {/* En un panel blanco, como la bandeja: sobre el gris de la ventana el texto largo costaba leerlo */}
          <p className="ts-inset mt-1.5 bg-white px-2.5 py-2 leading-relaxed text-black">{t(mail.body)}</p>
          {mail.gift && (
            <div className="mt-3 flex items-center justify-end gap-2">
              {/* Los regalos, en chico: sus íconos del inventario */}
              <span aria-hidden="true" className="ts-inset mr-auto flex gap-1 bg-black p-1 text-[#ffd600]">
                {mail.gift.map((g) => (
                  <ItemIcon key={g} part={GIFTS[g].part} index={GIFTS[g].index} className="h-7 w-7" />
                ))}
              </span>
              {claimed ? (
                <p>
                  {one
                    ? lang === "en" ? "it's yours. change it anytime in the avatar creator." : "ya es tuyo. cámbialo cuando quieras en el creador de avatar."
                    : lang === "en" ? "they're yours. change them anytime in the avatar creator." : "ya son tuyos. cámbialos cuando quieras en el creador de avatar."}
                </p>
              ) : !giftOpen(mail) ? (
                <p>
                  {mail.event && !eventOver(mail)
                    ? lang === "en" ? "it's handed out in the amphitheater during the event." : "se entrega en el anfiteatro durante el evento."
                    : mail.event
                      ? lang === "en" ? "this gift was for those who were at the event." : "este regalo era para quienes estuvieron en el evento."
                      : mail.late
                        ? t(mail.late)
                        : lang === "en" ? "this gift was for those who joined the beta test." : "este regalo era para quienes estuvieron en el beta test."}
                </p>
              ) : (
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    const gifts = mail.gift ?? []
                    gifts.forEach((g) => unlockRoom(g))
                    void pushRooms()
                    onGift(Object.fromEntries(gifts.map((g) => [GIFTS[g].part, GIFTS[g].index])))
                  }}
                  className="ts-px-btn ts-px-btn--primary h-7 px-3"
                >
                  {one ? (lang === "en" ? "claim my gift" : "reclamar mi regalo") : lang === "en" ? "claim my gifts" : "reclamar mis regalos"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
