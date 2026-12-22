"use client"

// Una mesa de dominó del bodegón, por parejas y a 100. Con sala en vivo se juega con quienes se sienten en la
// misma mesa (el servidor de salas lleva la partida; los puestos vacíos los juega un bot); sin conexión, o si
// el servidor no contesta, la misma mesa corre aquí contra tres bots. Las reglas: server/rooms/domino.js.
//
// Se juega tocando una ficha y luego la punta de la mesa donde va (las que casan se iluminan), arrastrándola
// hasta la punta, o con el teclado: ← → elige ficha, enter la toma, ← → elige punta, enter la juega, esc la
// suelta. Quien no lleva, pasa tocando la mesa (o con P). Mientras está abierta la radio baja para que se oiga
// el golpe de las fichas, y el 3D queda en pausa (TropicalSadnessLanding)
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { createPortal } from "react-dom"
import OsIcon from "../OsIcon"
import PixelIcon from "../PixelIcon"
import { DUCK_EVENT } from "../MusicBar"
import { useLang } from "../lang"
import { act, auto, ends, newTable, sidesFor, sit, start, viewFor, waitFor, GOAL, CAPICUA } from "../../server/rooms/domino.js"
import { sendDomino, useDomino, type DomSend, type DomView, type Tile, setDominoOpen } from "./store"

const BOTS = ["don josé", "la flaca", "el catire", "la señora carmen"] // quien juega cada puesto vacío
const WAIT_MS = 2500 // si el servidor no contesta en este tiempo (uno viejo, sin mesas), se juega aquí

// Los sonidos: el golpe seco de la ficha contra la mesa y los dos toques de quien pasa. Picos cerca de 0.4
const makeSfx = () => {
  let ac: AudioContext | null = null
  try {
    ac = new AudioContext() // se crea dentro del toque que abrió la mesa: así el navegador lo deja sonar
  } catch {}
  const hit = (freq: number, peak: number, at = 0, decay = 0.12) => {
    if (!ac) return
    const len = Math.floor(ac.sampleRate * 0.07)
    const buf = ac.createBuffer(1, len, ac.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * decay))
    const src = ac.createBufferSource()
    src.buffer = buf
    const f = ac.createBiquadFilter()
    f.type = "bandpass"
    f.frequency.value = freq
    const g = ac.createGain()
    g.gain.value = peak
    src.connect(f).connect(g).connect(ac.destination)
    src.start(ac.currentTime + at)
  }
  return {
    clack: (hard: boolean) => hit(hard ? 1700 : 2500, hard ? 0.45 : 0.32),
    knock: () => (hit(320, 0.4, 0, 0.3), hit(320, 0.35, 0.16, 0.3)),
    close: () => void ac?.close().catch(() => {}),
  }
}

// Los puntos de cada mitad, en una rejilla de 3x3 (0 arriba a la izquierda, 8 abajo a la derecha)
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
const half = (n: number, ox: number, oy: number) =>
  PIPS[n].map((i) => <circle key={`${ox}${oy}${i}`} cx={ox + 25 + (i % 3) * 25} cy={oy + 25 + Math.floor(i / 3) * 25} r={9} />)
// Una ficha de marfil con sus puntos; de pie (vertical) o acostada. back: boca abajo
const Bone = ({ t, vertical, back, className = "" }: { t?: Tile; vertical?: boolean; back?: boolean; className?: string }) => (
  <svg viewBox={vertical ? "0 0 100 200" : "0 0 200 100"} aria-hidden className={`shrink-0 ${className}`}>
    <rect x={3} y={3} width={vertical ? 94 : 194} height={vertical ? 194 : 94} rx={14} fill={back ? "#2b2420" : "#f1ecdc"} stroke="#0d0b0a" strokeWidth={6} />
    {!back && t && (
      <g fill="#14110f">
        {vertical ? <line x1={14} y1={100} x2={86} y2={100} stroke="#14110f" strokeWidth={5} /> : <line x1={100} y1={14} x2={100} y2={86} stroke="#14110f" strokeWidth={5} />}
        {half(t[0], 0, 0)}
        {vertical ? half(t[1], 0, 100) : half(t[1], 100, 0)}
      </g>
    )}
  </svg>
)
const tileText = (t: Tile) => `${t[0]}|${t[1]}`

// La mesa contra bots, aquí mismo: la misma de server/rooms/domino.js, con su temporizador
const useLocalTable = (enabled: boolean, nick: string) => {
  const tb = useRef<ReturnType<typeof newTable> | null>(null)
  const [view, setView] = useState<DomView | null>(null)
  const timer = useRef<number>(undefined)
  const refreshRef = useRef(() => {})
  useEffect(() => {
    if (!enabled) return
    const t = newTable()
    sit(t, { id: 0, nick })
    start(t, Date.now())
    tb.current = t
    const refresh = () => {
      setView(viewFor(t, 0) as DomView)
      window.clearTimeout(timer.current)
      // Solo juegan solos los bots: aquí nadie te apura
      const h = t.hand as { end: unknown; turn: number } | null
      const wait = h && !h.end && h.turn !== 0 ? waitFor(t, Date.now()) : null
      if (wait !== null) timer.current = window.setTimeout(() => (auto(t, Date.now()), refresh()), wait)
    }
    refreshRef.current = refresh
    refresh()
    return () => window.clearTimeout(timer.current)
  }, [enabled, nick])
  const send = (m: DomSend) => {
    const t = tb.current
    if (!t) return
    if (m.a === "start" ? start(t, Date.now()) : m.a === "play" || m.a === "pass" ? act(t, 0, m, Date.now()) : false) refreshRef.current()
  }
  return { view, send }
}

export default function DominoGame({ table, onClose }: { table: number; onClose: () => void }) {
  const en = useLang() === "en"
  const t = (es: string, eng: string) => (en ? eng : es)
  const dom = useDomino()
  // online: sentado en el servidor; wait: pidiendo puesto; local: contra bots aquí (sin sala, sin respuesta a
  // tiempo, mesa llena o se cayó la conexión; si vuelve, se pide puesto otra vez)
  const [gaveUp, setGaveUp] = useState(false)
  const online = dom.table === table ? dom.view : null
  const full = dom.full === table
  const mode: "wait" | "online" | "local" = gaveUp || full || !dom.online ? "local" : online ? "online" : "wait"
  const local = useLocalTable(mode === "local", t("tú", "you"))
  const v: DomView | null = mode === "local" ? local.view : online
  const send = (m: DomSend) => (mode === "local" ? local.send(m) : sendDomino(m))

  // Mientras la ventana está abierta, el avatar se sienta en su silla de esta mesa (Ascii3D)
  useEffect(() => (setDominoOpen(table), () => setDominoOpen(null)), [table])
  // Sentado en otra mesa: la ventana está por cambiar a esa (el siguiente cruce del torneo) o falta la respuesta de haberse
  // levantado. Pedir puesto aquí en ese momento lo levantaría de la otra
  const elsewhere = dom.table !== null && dom.table !== table
  // Al abrir con sala: pedir puesto; si no llega la mesa a tiempo, contra bots. Al cerrar: levantarse
  useEffect(() => {
    if (mode !== "wait" || elsewhere) return
    sendDomino({ a: "sit", table })
    const id = window.setTimeout(() => setGaveUp(true), WAIT_MS)
    return () => window.clearTimeout(id)
  }, [mode, table, elsewhere])
  // Al cerrar la ventana (no al pasar de esperar a jugar): levantarse de la mesa del servidor
  const modeRef = useRef(mode)
  useEffect(() => {
    modeRef.current = mode
  })
  useEffect(() => () => void (modeRef.current !== "local" && sendDomino({ a: "stand" })), [])

  // Sonidos y radio baja
  const sfx = useRef<ReturnType<typeof makeSfx> | null>(null)
  useEffect(() => {
    sfx.current = makeSfx()
    const duck = () => window.dispatchEvent(new CustomEvent(DUCK_EVENT, { detail: { ms: 4000, to: 0.35 } }))
    duck()
    const ducking = window.setInterval(duck, 3000)
    return () => {
      window.clearInterval(ducking)
      sfx.current?.close()
    }
  }, [])

  const g = v?.hand ?? null
  const you = v?.you ?? 0
  const watching = you < 0 // la mesa estaba llena: se mira la partida sin ver las fichas de nadie
  const base = Math.max(you, 0) // quien mira la ve desde el puesto 0
  const rel = (s: number) => (s - base + 4) % 4 // 0 tú (abajo), 1 a tu derecha, 2 tu pareja (enfrente), 3 a tu izquierda
  const name = (s: number) => (s === you ? t("tú", "you") : (v?.seats[s] ?? BOTS[s]))
  const myTurn = !!g && !g.end && g.turn === you
  const sidesOf = (tile: Tile) => (g ? (sidesFor(tile, g.line) as (0 | 1)[]) : [])
  const canPlay = !!g && g.mine.some((tile) => sidesOf(tile).length > 0)
  const e = g ? (ends(g.line) as [number, number] | null) : null

  // Cada jugada nueva suena: la ficha (más fuerte la que domina) o los toques del pase
  const lastKey = g?.last ? `${g.line.length}-${g.last.seat}-${g.last.tile ? tileText(g.last.tile) : "p"}-${g.end ? 1 : 0}` : ""
  const heard = useRef("")
  useEffect(() => {
    if (!lastKey || lastKey === heard.current) return
    heard.current = lastKey
    if (g?.last?.tile) sfx.current?.clack(!!g.end && !g.end.tranque)
    else sfx.current?.knock()
  }, [lastKey, g])

  // La ficha tomada (sel), la punta elegida y el cursor del teclado
  // (la ficha tomada se suelta sola con cada jugada nueva: vale solo para la jugada en que se tomó)
  const [taken, setTaken] = useState<{ i: number; at: string } | null>(null)
  const sel = taken && taken.at === `${mode}${lastKey}` ? taken.i : null
  const setSel = (i: number | null) => setTaken(i === null ? null : { i, at: `${mode}${lastKey}` })
  const [side, setSide] = useState<0 | 1>(1)
  const [cursor, setCursor] = useState(0)
  const take = (i: number) => {
    const s = g && myTurn ? sidesOf(g.mine[i]) : []
    if (!s.length) return
    if (sel === i && s.length === 1) return playAt(s[0], i) // tocar dos veces la misma: va a su única punta
    setSel(i)
    setSide(s[0])
    setCursor(i)
  }
  const playAt = (s: 0 | 1, i = sel) => {
    if (!g || i === null || !myTurn || !sidesOf(g.mine[i]).includes(s)) return
    send({ a: "play", tile: g.mine[i], side: s })
    setSel(null)
  }
  const doPass = () => myTurn && !canPlay && send({ a: "pass" })

  // Arrastrar una ficha hasta una punta (con el dedo o el mouse)
  const [drag, setDrag] = useState<{ i: number; x: number; y: number; moved: boolean } | null>(null)
  const dragFrom = useRef({ x: 0, y: 0 })
  const onDown = (i: number) => (ev: ReactPointerEvent<HTMLButtonElement>) => {
    if (!g || !myTurn || !sidesOf(g.mine[i]).length) return
    ev.currentTarget.setPointerCapture(ev.pointerId)
    dragFrom.current = { x: ev.clientX, y: ev.clientY }
    setDrag({ i, x: ev.clientX, y: ev.clientY, moved: false })
  }
  const onMove = (ev: ReactPointerEvent) => {
    if (!drag) return
    const moved = drag.moved || Math.hypot(ev.clientX - dragFrom.current.x, ev.clientY - dragFrom.current.y) > 8
    setDrag({ ...drag, x: ev.clientX, y: ev.clientY, moved })
    if (moved && sel !== drag.i) take(drag.i)
  }
  const onUp = (ev: ReactPointerEvent) => {
    if (!drag) return
    const d = drag
    setDrag(null)
    if (!d.moved) return take(d.i)
    const end = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-end]")
    if (end) playAt(Number(end.dataset.end) as 0 | 1, d.i)
  }

  // El teclado
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  const onKey = (ev: KeyboardEvent) => {
    const k = ev.key.toLowerCase()
    const handled = () => (ev.preventDefault(), ev.stopPropagation())
    if (k === "escape") {
      handled()
      return sel !== null ? setSel(null) : onClose()
    }
    if (!g) return
    if (g.end && k === "n") return handled(), send({ a: "start" }) // enter no: con él se juega y arrancaba otra mano sin querer
    if (k === "p") return handled(), doPass()
    const n = g.mine.length
    if (k === "arrowleft" || k === "arrowright") {
      handled()
      const dir = k === "arrowleft" ? -1 : 1
      if (sel !== null) {
        const s = sidesOf(g.mine[sel])
        if (s.includes(dir < 0 ? 0 : 1)) setSide(dir < 0 ? 0 : 1)
      } else if (n) setCursor((c) => (c + dir + n) % n)
    } else if (k === "enter" || k === " ") {
      handled()
      if (sel !== null) playAt(side)
      else take(Math.min(cursor, n - 1))
    }
  }
  useEffect(() => {
    keys.current = onKey
  })
  useEffect(() => {
    const on = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return
      keys.current(ev)
    }
    window.addEventListener("keydown", on, true)
    return () => window.removeEventListener("keydown", on, true)
  }, [])

  // La ficha que acaba de caer entra deslizándose desde el lado de quien la jugó
  const lineRef = useRef<HTMLDivElement>(null)
  const prevLine = useRef<string>("")
  useEffect(() => {
    const now = g?.line.map(tileText).join() ?? ""
    const was = prevLine.current
    prevLine.current = now
    if (!g?.last?.tile || !was || now.length <= was.length || !lineRef.current) return
    const tiles = lineRef.current.querySelectorAll<HTMLElement>("[data-tile]")
    const el = now.startsWith(was) ? tiles[tiles.length - 1] : tiles[0]
    const from = [[0, 1], [1, 0], [0, -1], [-1, 0]][rel(g.last.seat)]
    el?.animate([{ transform: `translate(${from[0] * 140}px, ${from[1] * 120}px) rotate(${from[0] ? 90 : 0}deg)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], {
      duration: 260,
      easing: "cubic-bezier(.2,.8,.3,1)",
    })
  })

  // El tablero crece o se encoge hasta llenar el alto que deja la ventana, sin tener que bajar. En pantallas bajas
  // (la mesa a la izquierda) cuenta solo la columna de la mesa
  const bodyRef = useRef<HTMLDivElement>(null)
  const tableRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(9999)
  const [, bump] = useState(0)
  useEffect(() => {
    const on = () => bump((n) => n + 1)
    window.addEventListener("resize", on)
    return () => window.removeEventListener("resize", on)
  }, [])
  useLayoutEffect(() => {
    const body = bodyRef.current
    const board = lineRef.current
    if (!body || !board || !tableRef.current) return
    const parts = matchMedia("(max-height: 700px) and (orientation: landscape)").matches ? [tableRef.current] : [...body.children]
    const used = Math.max(...parts.map((c) => c.getBoundingClientRect().bottom)) - body.getBoundingClientRect().top + body.scrollTop + 8
    // el alto que podría tener el cuerpo: el de la sala menos el margen y la barra de título (la ventana crece con él)
    const win = body.parentElement!
    const room = win.parentElement!.clientHeight - 16 - (win.offsetHeight - body.clientHeight)
    const next = Math.max(140, Math.round(board.getBoundingClientRect().width + room - used))
    if (Math.abs(next - fit) > 2) setFit(next)
  })

  // Lo que se cuenta
  const said = !g
    ? mode === "wait"
      ? t("buscando puesto en la mesa…", "finding a seat at the table…")
      : v
        ? t("esperando a que se sienten todos. reparte cuando estén listos.", "waiting for everyone to sit. deal when ready.")
        : ""
    : g.end
      ? g.end.team === null
        ? t("se trancó y quedaron iguales: nadie se anota.", "it locked up tied: nobody scores.")
        : `${g.end.tranque ? t("¡trancado! ", "locked! ") : g.end.capicua ? t(`¡capicúa! (+${CAPICUA}) `, `capicúa! (+${CAPICUA}) `) : t("¡dominó! ", "domino! ")}${
            watching
              ? `${name(g.end.team)} ${t("y", "&")} ${name(g.end.team + 2)} ${t("se anotan", "score")}`
              : g.end.team === you % 2
                ? t("tu pareja y tú se anotan", "you and your partner score")
                : t("los de enfrente se anotan", "the other team scores")
          } ${g.end.points}.`
      : g.last
        ? g.last.tile
          ? `${name(g.last.seat)} ${t(g.last.seat === you ? "jugaste" : "jugó", "played")} ${tileText(g.last.tile)}.`
          : `${name(g.last.seat)} ${t(g.last.seat === you ? "pasaste" : "pasó", "passed")}.`
        : t(`sale ${name(g.turn)}.`, `${name(g.turn)} leads.`)
  const turnSaid = !g || g.end ? "" : myTurn ? (canPlay ? t("te toca.", "your turn.") : t("no llevas: toca la mesa para pasar.", "you can't play: knock on the table to pass.")) : t(`juega ${name(g.turn)}…`, `${name(g.turn)} is playing…`)
  const mine = (base % 2) as 0 | 1
  const goal = v?.goal ?? GOAL // en un cruce de torneo lo elige el organizador
  const won = v && (v.score[0] >= goal || v.score[1] >= goal) ? (v.score[mine] >= goal ? "us" : "them") : null

  // El color de cada pareja (el mismo en el marcador y en las sillas): así se ve de qué lado está cada quien
  const teamDot = (team: number) => <span aria-hidden className={`inline-block h-2 w-2 shrink-0 ${team === mine ? "bg-[#7fd6ff]" : "bg-[#ff7aa8]"}`} />
  // El nombre de cada silla, fuera del tablero: tu puesto marcado, quién se sienta (bot o persona) y, si está libre
  // (entre manos, en vivo), el botón para sentarse ahí: así se arman las parejas, enfrente de quien quieras
  const seatLabel = (s: number, className = "max-w-[7.5rem]") => {
    const free = mode === "online" && !v?.match && (!g || g.end) && !v?.seats[s] && s !== you // (en un cruce de torneo cada quien tiene su puesto)
    return (
      <div className={`flex flex-col items-center gap-0.5 text-[11px] ${className}`}>
        <span
          className={`flex items-center gap-1 border px-1 py-0.5 text-center leading-tight ${s === you ? "border-[#2a7fb0] bg-[#7fd6ff]/35" : "border-black/30"} ${
            g?.turn === s && !g.end ? "ts-bold bg-[#ffe14d]" : ""
          }`}
        >
          {teamDot(s % 2)}
          <span>
            {s === you ? t("tú · aquí estás", "you · your seat") : name(s)}
            {rel(s) === 2 && !watching ? t(" (pareja)", " (partner)") : ""}
            {v?.seats[s] || s === you ? "" : " · bot"}
          </span>
        </span>
        {free && (
          <button
            type="button"
            onClick={() => send({ a: "sit", table, seat: s })}
            aria-label={t(`sentarme en el puesto de ${name(s)}`, `take ${name(s)}'s seat`)}
            className="border-2 border-dashed border-[#8a6a00] bg-[#ffe14d]/50 px-1 py-0.5 text-[11px] leading-tight text-black hover:bg-[#ffe14d]"
          >
            {t("libre · sentarme", "free · sit here")}
          </button>
        )}
      </div>
    )
  }
  // Las fichas de cada quien, boca abajo y pegadas a su lado del tablero (al terminar la mano, destapadas)
  const seatTiles = (s: number, side?: boolean) =>
    s !== you && (
      <span className={`flex gap-0.5 ${side ? "flex-col" : ""}`}>
        {(g?.end && g.all ? g.all[s] : Array.from({ length: g?.counts[s] ?? 0 }, () => undefined)).map((tile, i) => (
          <Bone key={i} t={tile} back={!tile} vertical={!side} className={side ? "h-3 w-6" : "h-6 w-3"} />
        ))}
      </span>
    )
  const seatAt = (r: number) => (base + r) % 4
  const selSides = g && sel !== null && g.mine[sel] ? sidesOf(g.mine[sel]) : []
  // Una punta de la mesa: se ilumina si la ficha tomada casa ahí; tocarla (o soltar ahí) la juega
  const endBtn = (s: 0 | 1) => {
    const ok = selSides.includes(s)
    return (
      <button
        type="button"
        data-end={s}
        disabled={!ok}
        onClick={() => playAt(s)}
        aria-label={e ? t(`jugar por la punta del ${e[s]}`, `play on the ${e[s]} end`) : t("jugar aquí", "play here")}
        className={`grid h-[max(2rem,10cqw)] min-w-[max(2rem,10cqw)] shrink-0 place-items-center border-2 border-dashed px-1 text-xs transition-colors ${
          ok ? `border-[#ffe14d] bg-[#ffe14d]/20 text-[#ffe14d] ${side === s ? "ring-2 ring-[#ffe14d]" : ""}` : "border-white/15 text-white/30"
        }`}
      >
        {e ? e[s] : "·"}
      </button>
    )
  }

  return (
    <div
      role="dialog"
      aria-labelledby="ts-domino-title"
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => setDrag(null)}
      className="ts-win ts-win--float ts-os absolute left-1/2 top-1/2 z-40 flex max-h-[calc(100%-1rem)] w-[min(38rem,calc(100%-1rem))] -translate-x-1/2 [@media(max-height:700px)_and_(orientation:landscape)]:w-[min(50rem,calc(100%-1rem))] -translate-y-1/2 flex-col"
    >
      <div className="ts-win-title ts-bold">
        <OsIcon name="tv" />
        <p id="ts-domino-title" className="min-w-0 flex-1 truncate">
          {t(`bodegón - mesa ${table + 1}`, `bodegón - table ${table + 1}`)}
          {v?.match ? t(" · torneo", " · tournament") : ""}
          {mode === "local" ? t(" · contra bots", " · vs bots") : watching ? t(" · mirando", " · watching") : mode === "online" ? t(" · en vivo", " · live") : ""}
        </p>
        <button type="button" onClick={onClose} aria-label={t("Cerrar", "Close")} className="ts-win-ctl">
          <PixelIcon name="close" className="h-2 w-2" />
        </button>
      </div>
      {/* En pantallas bajas (teléfono acostado) la mesa va a la izquierda y lo demás a su lado, para que quepa sin bajar */}
      <div ref={bodyRef} className="flex min-h-0 flex-col gap-2 overflow-y-auto p-2 [@media(max-height:700px)_and_(orientation:landscape)]:grid [@media(max-height:700px)_and_(orientation:landscape)]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] [@media(max-height:700px)_and_(orientation:landscape)]:content-start [@media(max-height:700px)_and_(orientation:landscape)]:*:col-start-2">
        {full && <p className="text-xs opacity-80">{t("esa mesa estaba llena: juegas aquí contra bots.", "that table was full: you're playing here against bots.")}</p>}
        <p className="flex justify-between gap-2">
          <span className="flex items-center gap-1">
            {teamDot(mine)}
            {watching ? t("pareja 1", "team 1") : t("nosotros", "us")}: {v?.score[mine] ?? 0}
          </span>
          <span className="opacity-70">
            {t("a", "to")} {goal}
          </span>
          <span className="flex items-center gap-1">
            {teamDot(1 - mine)}
            {watching ? t("pareja 2", "team 2") : t("ellos", "them")}: {v?.score[1 - mine] ?? 0}
          </span>
        </p>
        {/* La mesa cuadrada vista desde arriba, con las sillas alrededor (fuera del tablero): tú abajo, tu pareja
            enfrente, los rivales a los lados. El tablero se encoge con la ventana y las fichas con él (cqw). Sin
            jugada posible, tocarlo es pasar */}
        <div ref={tableRef} className="@container [@media(max-height:700px)_and_(orientation:landscape)]:!col-start-1 [@media(max-height:700px)_and_(orientation:landscape)]:row-span-8 [@media(max-height:700px)_and_(orientation:landscape)]:row-start-1">
          {/* Con espacio, los de los lados tienen su nombre a su lado, por fuera de sus fichas; en angosto, el nombre
              sube a la esquina para dejarle el ancho al tablero */}
          <div className="mx-auto grid w-fit grid-cols-[auto_auto_auto_auto_auto] items-center gap-1">
            {/* Arriba: tu pareja con sus fichas (y en angosto, los nombres de los lados en las esquinas) */}
            <div className="col-span-5 flex items-end justify-between gap-1 @[36rem]:justify-center">
              <span className="@[36rem]:hidden">{seatLabel(seatAt(3))}</span>
              <div className="flex flex-col items-center gap-1">
                {seatLabel(seatAt(2))}
                {seatTiles(seatAt(2))}
              </div>
              <span className="@[36rem]:hidden">{seatLabel(seatAt(1))}</span>
            </div>
            <div className="row-start-2 hidden justify-self-end @[36rem]:block">{seatLabel(seatAt(3), "max-w-[6rem]")}</div>
            <div className="row-start-2 justify-self-end">{seatTiles(seatAt(3), true)}</div>
            <div
              ref={lineRef}
              onClick={() => myTurn && !canPlay && doPass()}
              aria-label={t("fichas en la mesa", "tiles on the table")}
              style={{ "--fit": `${fit}px` } as React.CSSProperties}
              className={`ts-inset @container row-start-2 flex aspect-square w-[min(26rem,calc(100cqw-4rem),var(--fit))] @[36rem]:w-[min(26rem,calc(100cqw-17rem),var(--fit))] flex-wrap content-center items-center justify-center gap-[1cqw] justify-self-center bg-[#14301f] p-[3cqw] ${myTurn && !canPlay ? "cursor-pointer" : ""}`}
            >
              {g && (
                <>
                  {g.line.length > 0 && endBtn(0)}
                  {g.line.map((tile) => (
                    <span key={tileText(tile)} data-tile className="inline-flex">
                      <Bone t={tile} vertical={tile[0] === tile[1]} className={tile[0] === tile[1] ? "h-[16cqw] w-[8cqw]" : "h-[8cqw] w-[16cqw]"} />
                    </span>
                  ))}
                  {endBtn(1)}
                </>
              )}
            </div>
            <div className="row-start-2 justify-self-start">{seatTiles(seatAt(1), true)}</div>
            <div className="row-start-2 hidden justify-self-start @[36rem]:block">{seatLabel(seatAt(1), "max-w-[6rem]")}</div>
            <div className="col-span-5 row-start-3 flex flex-col items-center gap-1">
              {seatTiles(seatAt(0))}
              {seatLabel(seatAt(0))}
            </div>
          </div>
        </div>
        <p className="text-center text-xs opacity-70">
          {e ? `${t("puntas", "ends")}: ${e[0]} · ${e[1]}` : g && !g.end ? t("mesa vacía: sale cualquier ficha", "empty table: any tile leads") : ""}
        </p>
        <p aria-live="polite" className="min-h-[2.6em] leading-snug">
          {said} {turnSaid}
        </p>
        {/* Al terminar la mano, la puntuación de cada pareja (con lo que se anotó en esta) */}
        {g?.end && v && (
          <div className="ts-inset grid grid-cols-[1fr_auto] gap-x-3 p-2 text-sm">
            {[mine, 1 - mine].map((team) => (
              <Fragment key={team}>
                <span className={team === mine ? "ts-bold" : ""}>
                  {name(team)} {t("y", "&")} {name(team + 2)}
                </span>
                <span className="ts-bold text-right">
                  {v.score[team]}
                  {g.end?.team === team ? ` (+${g.end.points})` : ""}
                </span>
              </Fragment>
            ))}
            <span className="col-span-2 text-xs opacity-70">{won ? t("partida terminada", "match over") : t(`gana la primera pareja que llegue a ${goal}`, `first team to ${goal} wins`)}</span>
          </div>
        )}
        {/* Tu mano: las que casan se pueden tomar */}
        <div aria-label={t("tus fichas", "your tiles")} className="flex flex-wrap justify-center gap-1.5">
          {g?.mine.map((tile, i) => {
            const ok = myTurn && sidesOf(tile).length > 0
            return (
              <button
                key={tileText(tile)}
                type="button"
                disabled={!ok}
                aria-pressed={sel === i}
                aria-label={t(`ficha ${tileText(tile)}`, `tile ${tileText(tile)}`)}
                onPointerDown={onDown(i)}
                onFocus={() => setCursor(i)}
                className={`touch-none select-none rounded-sm p-0.5 transition-transform disabled:opacity-40 ${sel === i ? "-translate-y-2 bg-[#ffe14d]" : cursor === i && myTurn ? "bg-white/30" : ""} ${drag?.i === i && drag.moved ? "opacity-30" : ""}`}
              >
                <Bone t={tile} vertical className="h-16 w-8 [@media(max-height:640px)]:h-12 [@media(max-height:640px)]:w-6" />
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`text-[11px] leading-tight opacity-70 ${watching ? "" : "[@media(pointer:coarse)]:hidden"}`}>
            {watching
              ? t("la mesa está llena: estás mirando, sin ver las fichas de nadie. si se libera un puesto, tómalo entre manos.", "the table is full: you're watching without seeing anyone's tiles. if a seat frees up, take it between hands.")
              : t("toca una ficha y luego la punta, o arrástrala. teclado: ← → y enter, P pasa.", "tap a tile then an end, or drag it. keys: ← → and enter, P passes.")}
          </span>
          {watching ? null : g && !g.end && (
            <button type="button" disabled={!myTurn || canPlay} onClick={doPass} className="ts-px-btn h-7 px-3 disabled:opacity-40">
              {t("paso", "pass")}
            </button>
          )}
          {v && !g && !watching && (
            <button type="button" onClick={() => send({ a: "start" })} className="ts-px-btn ts-px-btn--primary h-7 gap-1.5 px-3 text-black">
              {t("repartir", "deal")}
              <PixelIcon name="right" className="h-2.5 w-2.5" />
            </button>
          )}
          {g?.end && !watching && (
            <span className="flex items-center gap-2">
              <span className="ts-bold">
                {won === "us" ? t("¡ganaron la partida!", "you won the match!") : won === "them" ? t("perdieron la partida.", "you lost the match.") : ""}
                {won && v?.match ? t(" volviendo al torneo…", " back to the tournament…") : ""}
              </span>
              {/* Ganado un cruce de torneo no hay otra mano: el servidor anota quién pasa de ronda */}
              {!(won && v?.match) && (
                <button type="button" onClick={() => send({ a: "start" })} className="ts-px-btn ts-px-btn--primary h-7 gap-1.5 px-3 text-black">
                  {won ? t("otra partida", "new match") : t("otra mano", "next hand")}
                  <PixelIcon name="right" className="h-2.5 w-2.5" />
                </button>
              )}
            </span>
          )}
        </div>
      </div>
      {/* La ficha que se arrastra, pegada al dedo */}
      {drag?.moved &&
        g?.mine[drag.i] &&
        createPortal(
          <div className="pointer-events-none fixed z-50" style={{ left: drag.x - 16, top: drag.y - 32 }}>
            <Bone t={g.mine[drag.i]} vertical className="h-16 w-8 drop-shadow-lg" />
          </div>,
          document.body,
        )}
    </div>
  )
}
