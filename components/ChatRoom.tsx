"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js"
import { SAY_EVENT } from "./ascii3d/bubbles"
import OsIcon from "./OsIcon"
import PixelIcon from "./PixelIcon"
import { useDragWindow } from "./useDragWindow"
import { HAS_SUPABASE, getClient } from "./supabase"

// Chat a modo de foro: los mensajes quedan guardados en Supabase (tabla chat_messages, ver supabase/foro.sql)
// y quien entra ve lo último que se dijo. Cada dispositivo tiene una sesión anónima que no vence.
// Pensado para el plan gratis:
//   · los mensajes nuevos llegan en vivo por un canal privado que alimenta la base misma, al guardar
//   · no hay lista de "en línea" (Presence gasta mucha cuota de mensajes en vivo)
//   · solo se conecta con la ventana abierta, y se desconecta si la pestaña queda oculta un minuto
//   · el modo lento y los topes diarios los controla el servidor
const TOPIC = "foro"
const PAGE = 50 // mensajes por tanda al abrir y al pedir anteriores
const MAX_SHOWN = 500
const SLOW_MS = 5000
const HIDDEN_MS = 60 * 1000
const MAX_LEN = 200
export const NICK_LEN = 16
const COLORS = ["#ffd600", "#5cff8a", "#ff9a3c", "#7ad7ff", "#ff6fb5", "#c79bff"]
const FIELDS = "id,nick,body,created_at"

type Msg = { id: number; nick: string; text: string; at: number }
type Row = { id: number; nick: string; body: string; created_at: string }
type Status = "connecting" | "online" | "error"

// Supabase reusa el canal si ya existe uno con el mismo nombre, y cerrarlo es asíncrono: hay que esperar
// a que termine de irse antes de volver a entrar (pasa al cerrar y abrir rápido, y con StrictMode en dev)
let leaving: Promise<unknown> = Promise.resolve()

export const cleanNick = (s: string) => s.replace(/[^\p{L}\p{N}_.-]/gu, "").slice(0, NICK_LEN)

const cleanText = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LEN)

const toMsg = (r: Row): Msg => ({
  id: Number(r.id),
  nick: cleanNick(String(r.nick ?? "")),
  text: cleanText(String(r.body ?? "")),
  at: Date.parse(String(r.created_at)) || Date.now(),
})

// Junta mensajes sin repetir (el propio llega dos veces: al guardarlo y por el canal) y en orden
const merge = (prev: Msg[], add: Msg[]) => {
  const byId = new Map(prev.map((m) => [m.id, m]))
  for (const m of add) if (m.id && m.text && m.nick) byId.set(m.id, m)
  return [...byId.values()].sort((a, b) => a.id - b.id)
}

// Los errores que manda el servidor (supabase/foro.sql), en palabras
const reason = (message: string) => {
  if (message.includes("modo_lento")) return "modo lento: espera unos segundos"
  if (message.includes("limite_diario")) return "llegaste al límite de mensajes de hoy"
  if (message.includes("foro_saturado")) return "el foro está saturado, intenta en un rato"
  if (message.includes("nick_tomado")) return "ese nombre ya tiene dueño: cámbialo en avatar > cuenta"
  return "no se pudo enviar"
}

const colorOf = (nick: string) => {
  let h = 0
  for (const c of nick) h = (h * 31 + c.charCodeAt(0)) | 0
  return COLORS[Math.abs(h) % COLORS.length]
}

// Hora si es de hoy; si no, el día
const when = (at: number) => {
  const d = new Date(at)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? d.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("es", { day: "2-digit", month: "2-digit" })
}

// open / onOpenChange: si la página los pasa, ella dibuja el botón del chat donde quiera (junto a los
// otros botones) y el chat solo muestra el panel
export default function ChatRoom({
  nick,
  open: openProp,
  onOpenChange,
}: {
  nick: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const [openSelf, setOpenSelf] = useState(false)
  const open = openProp ?? openSelf
  const setOpen = (v: boolean | ((o: boolean) => boolean)) => {
    const next = typeof v === "function" ? v(open) : v
    if (onOpenChange) onOpenChange(next)
    else setOpenSelf(next)
  }
  const [visible, setVisible] = useState(true)
  const [status, setStatus] = useState<Status>("connecting")
  const [attempt, setAttempt] = useState(0)
  const [messages, setMessages] = useState<Msg[]>([])
  const [hasOlder, setHasOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [text, setText] = useState("")
  const [notice, setNotice] = useState("")
  const [now, setNow] = useState(0)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const win = useDragWindow()
  const inputRef = useRef<HTMLInputElement>(null)
  const keepScroll = useRef<number | null>(null) // al cargar anteriores, no saltar al final
  const sbRef = useRef<SupabaseClient | null>(null) // el cliente de Supabase, desde la primera conexión

  // Pestaña oculta más de un minuto: se suelta la conexión (no gasta cuota) y al volver se retoma
  useEffect(() => {
    let timer = 0
    const onVis = () => {
      clearTimeout(timer)
      if (document.hidden) timer = window.setTimeout(() => setVisible(false), HIDDEN_MS)
      else setVisible(true)
    }
    document.addEventListener("visibilitychange", onVis)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [])

  // Conexión: sesión anónima, canal en vivo y los últimos mensajes guardados
  useEffect(() => {
    // Supabase se baja recién acá, la primera vez que se abre el chat
    const client = open && nick && visible ? getClient() : null
    if (!client) return

    let stopped = false
    let channel: RealtimeChannel | null = null

    const start = async () => {
      setStatus("connecting")
      await leaving
      const supabase = await client
      if (!supabase) throw new Error("no se pudo bajar Supabase")
      sbRef.current = supabase
      const { data: auth } = await supabase.auth.getSession()
      if (!auth.session) {
        const { error } = await supabase.auth.signInAnonymously()
        if (error) throw error
      }
      if (stopped) return
      await supabase.realtime.setAuth()

      // Primero el canal, después la historia: así no se pierde nada de lo que llegue en el medio
      channel = supabase
        .channel(TOPIC, { config: { private: true } })
        .on("broadcast", { event: "msg" }, ({ payload }) => {
          if (!payload || typeof payload !== "object") return
          setMessages((prev) => merge(prev, [toMsg(payload as Row)]).slice(-MAX_SHOWN))
        })
      channel.subscribe((s, err) => {
        if ((s === "CHANNEL_ERROR" || s === "TIMED_OUT") && !stopped) {
          console.warn("[chat]", s, err?.message ?? "")
          setStatus("error")
        }
      })

      const { data, error } = await supabase.from("chat_messages").select(FIELDS).order("id", { ascending: false }).limit(PAGE)
      if (error) throw error
      if (stopped) return
      const rows = (data ?? []) as Row[]
      setMessages((prev) => merge(prev, rows.map(toMsg)).slice(-MAX_SHOWN))
      setHasOlder((h) => h || rows.length === PAGE)
      setStatus("online")
    }

    start().catch((err: unknown) => {
      console.warn("[chat]", err instanceof Error ? err.message : err)
      if (!stopped) setStatus("error")
    })

    return () => {
      stopped = true
      const ch = channel
      if (ch) leaving = client.then((sb) => sb?.removeChannel(ch)).catch(() => {})
    }
  }, [open, nick, visible, attempt])

  // Reloj del modo lento
  useEffect(() => {
    if (!open || cooldownUntil <= now) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [open, cooldownUntil, now])

  // Al llegar algo nuevo se baja al final; al cargar anteriores se queda donde estaba
  const lastId = messages.at(-1)?.id
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    if (keepScroll.current !== null) {
      list.scrollTop = list.scrollHeight - keepScroll.current
      keepScroll.current = null
    } else list.scrollTop = list.scrollHeight
  }, [lastId, messages.length, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (onOpenChange) onOpenChange(false)
      else setOpenSelf(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onOpenChange])

  useEffect(() => {
    if (open && status === "online") inputRef.current?.focus()
  }, [open, status])

  if (!HAS_SUPABASE) return null

  const loadOlder = async () => {
    const supabase = sbRef.current
    const oldest = messages[0]?.id
    if (!supabase || !oldest || loadingOlder) return
    setLoadingOlder(true)
    const { data, error } = await supabase.from("chat_messages").select(FIELDS).lt("id", oldest).order("id", { ascending: false }).limit(PAGE)
    setLoadingOlder(false)
    if (error) return
    const rows = (data ?? []) as Row[]
    if (listRef.current) keepScroll.current = listRef.current.scrollHeight - listRef.current.scrollTop
    // Al leer para atrás no se recorta: el tope de pantalla aplica solo a lo que llega en vivo
    setMessages((prev) => merge(prev, rows.map(toMsg)))
    setHasOlder(rows.length === PAGE)
  }

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const supabase = sbRef.current
    const body = cleanText(text)
    if (!supabase || !body || status !== "online" || Date.now() < cooldownUntil) return
    const t = Date.now()
    setCooldownUntil(t + SLOW_MS)
    setNow(t)
    setText("")
    setNotice("")
    const { data, error } = await supabase.from("chat_messages").insert({ nick, body }).select(FIELDS).single()
    if (error) {
      setText(body) // no se pierde lo escrito
      setNotice(reason(error.message))
      return
    }
    setMessages((prev) => merge(prev, [toMsg(data as Row)]).slice(-MAX_SHOWN))
    // Si se está en una sala del 3D, lo dicho aparece un rato sobre el avatar (ascii3d/bubbles.ts)
    window.dispatchEvent(new CustomEvent(SAY_EVENT, { detail: body }))
  }

  const wait =Math.max(0, Math.ceil((cooldownUntil - now) / 1000))

  return (
    <>
      {openProp === undefined && <ChatToggle open={open} onClick={() => setOpen((o) => !o)} className="fixed bottom-[3.9rem] right-3 z-40 sm:bottom-[4.5rem] sm:right-8 lg:bottom-5" />}

      {/* Una ventana del sistema, suelta sobre la página (va adentro del recuadro del navegador) */}
      {open && (
        <section
          id="ts-chat"
          style={win.style}
          aria-label="Chat"
          className="ts-win ts-win--float ts-os absolute inset-x-2 bottom-14 z-30 flex h-[min(50dvh,22rem)] max-h-[calc(100%-4rem)] flex-col sm:bottom-3 sm:left-auto sm:right-3 sm:max-h-[calc(100%-1.5rem)] sm:w-80"
        >
          <header {...win.handle} className="ts-win-title ts-bold cursor-move touch-none select-none">
            <OsIcon name="chat" />
            <p className="min-w-0 flex-1 truncate">chat</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar chat" className="ts-win-ctl">
              <PixelIcon name="close" className="h-2 w-2" />
            </button>
          </header>

          {status === "error" ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-3 text-center">
              <p>no se pudo conectar.</p>
              <button type="button" onClick={() => setAttempt((a) => a + 1)} className="ts-px-btn h-7 px-3">
                reintentar
              </button>
            </div>
          ) : (
            <>
              <div className="ts-well mt-[3px] flex min-h-0 flex-1 flex-col bg-[#07060f]">
                <div
                  ref={listRef}
                  role="log"
                  aria-live="polite"
                  className="ts-scroll flex-1 space-y-1 overflow-y-auto px-2 py-1.5 font-mono text-[11px] text-white antialiased"
                >
                  {hasOlder && (
                    <button
                      type="button"
                      onClick={loadOlder}
                      disabled={loadingOlder}
                      className="mb-1 block w-full text-center text-[10px] uppercase tracking-[0.15em] text-white/45 hover:text-white/80 disabled:opacity-40"
                    >
                      {loadingOlder ? "cargando…" : "ver anteriores"}
                    </button>
                  )}
                  {status === "connecting" && messages.length === 0 && <p className="text-white/45">conectando…</p>}
                  {status === "online" && messages.length === 0 && <p className="text-white/45">todavía nadie ha escrito. empieza tú…</p>}
                  {messages.map((m) => (
                    <p key={m.id} className="break-words leading-snug">
                      <span className="float-right ml-2 text-[9px] tabular-nums text-white/30">{when(m.at)}</span>
                      <span className="font-bold" style={{ color: colorOf(m.nick) }}>
                        {m.nick}
                      </span>
                      <span className="text-white/40">: </span>
                      {m.text}
                    </p>
                  ))}
                </div>
              </div>
              {notice && <p className="px-1 pt-1.5 leading-tight">{notice}</p>}
              <form onSubmit={send} className="flex items-center gap-1 pt-[3px]">
                <input
                  ref={inputRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={MAX_LEN}
                  autoComplete="off"
                  disabled={status !== "online"}
                  aria-label={`Mensaje como ${nick}`}
                  placeholder={wait ? `modo lento · ${wait}s` : `${nick}…`}
                  className="ts-field h-7 min-w-0 flex-1 disabled:bg-[var(--os-face)]"
                />
                <button
                  type="submit"
                  disabled={!text.trim() || status !== "online" || wait > 0}
                  aria-label={wait ? `Modo lento, espera ${wait} segundos` : "Enviar"}
                  className="ts-px-btn ts-px-btn--primary h-7 min-w-7 px-1 tabular-nums"
                >
                  {wait ? wait : <PixelIcon name="right" className="h-2.5 w-2.5" />}
                </button>
              </form>
            </>
          )}
        </section>
      )}
    </>
  )
}

// El botón que abre y cierra el chat: va en la barra de tareas y queda hundido con la ventana abierta
export function ChatToggle({ open, onClick, className = "" }: { open: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      data-tour="chat"
      onClick={onClick}
      aria-label="Chat"
      aria-expanded={open}
      aria-controls="ts-chat"
      className={`ts-px-btn ts-os h-7 gap-1.5 px-1.5 ${open ? "ts-px-btn--on" : ""} ${className}`}
    >
      <OsIcon name="chat" />
      <span className="hidden sm:inline">chat</span>
    </button>
  )
}
