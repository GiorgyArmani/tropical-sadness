"use client"

import { useEffect, useState } from "react"
import { readChampions, readTop, saveScore, type Champion, type Top } from "../arcade/records"
import { useLang } from "../lang"
import PixelIcon from "../PixelIcon"
import { LEVELS, obbyView, restartObby, timeScore, type ObbyRun } from "./obby"

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, "0")}`
// El día del recorrido (dayOf) como fecha corta
const date = (day: number, en: boolean) => new Date(day * 86400000).toLocaleDateString(en ? "en" : "es", { day: "numeric", month: "short", timeZone: "UTC" })

// Anota la carrera y trae la tabla de ese día
type Sent = { saved: "saved" | "anon" | "error"; top: Top | null }
const send = async (run: ObbyRun, day: number): Promise<Sent> => {
  try {
    const saved = await saveScore({ game: "obby", ...run })
    return { saved, top: saved === "saved" ? await readTop("obby", day) : null }
  } catch {
    return { saved: "error", top: null }
  }
}

// El cartel del obby: el nivel, el tiempo, empezar de cero y la tabla de tiempos. Al llegar, anota la carrera.
// En pantallas chicas empieza plegado en un botón (taparía el juego) y se abre solo al llegar
export default function ObbyLevel() {
  const en = useLang() === "en"
  const t = (es: string, eng: string) => (en ? eng : es)
  const [v, setV] = useState(obbyView)
  const [saved, setSaved] = useState<Sent["saved"] | null>(null) // null: guardando
  const [top, setTop] = useState<Top | null>() // undefined: todavía no llega; null: no se pudo
  const [wide] = useState(() => window.matchMedia("(min-width: 640px) and (min-height: 600px)").matches)
  const [shown, setShown] = useState<{ end: boolean; open: boolean } | null>(null) // lo que se eligió, jugando o ya en la meta
  useEffect(() => {
    const id = setInterval(() => setV(obbyView()), 100)
    return () => clearInterval(id)
  }, [])
  const { level, ms, result, day, best } = v
  const [past, setPast] = useState<Champion[] | null>(null)
  useEffect(() => {
    // Los tiempos de los demás van llegando mientras se juega. Si una vez falla, queda lo último que llegó
    const load = () => readTop("obby", day).catch(() => null).then((r) => setTop((old) => r ?? old ?? null))
    load()
    const id = setInterval(load, 30000)
    readChampions().then(setPast, () => {})
    return () => clearInterval(id)
  }, [day])
  const done = (r: Sent) => {
    setSaved(r.saved)
    if (r.top) setTop(r.top)
  }
  useEffect(() => {
    if (result) send(result.run, day).then(done)
  }, [result, day])
  const n = LEVELS
  const atEnd = level === n
  const open = shown?.end === atEnd ? shown.open : atEnd || wide
  const name = atEnd ? "obby" : `${t("nivel", "level")} ${level + 1}/${n}`
  const end = !result
    ? t("¡llegaste! empieza de cero para marcar un tiempo.", "you made it! start over to set a time.")
    : saved === "saved"
      ? t("¡llegaste! tu mejor tiempo de hoy queda guardado.", "you made it! today's best time is saved.")
      : saved === "anon"
        ? t("¡llegaste! para guardar tu tiempo, crea tu cuenta en tu avatar y toca guardar.", "you made it! to save your time, create an account in your avatar and tap save.")
        : saved === "error"
          ? t("¡llegaste! no se pudo guardar tu tiempo: inténtalo otra vez.", "you made it! your time couldn't be saved: try again.")
          : t("¡llegaste! guardando tu tiempo…", "you made it! saving your time…")
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setShown({ end: atEnd, open: true })}
        aria-expanded={false}
        title={t("ver los tiempos", "see the times")}
        className="ts-px-btn ts-os absolute left-12 top-2 z-20 h-7 gap-2 px-2 sm:top-3"
      >
        <span>{name}</span>
        {ms !== null && <span className="tabular-nums">{clock(ms)}</span>}
        <PixelIcon name="down" className="h-2 w-2" />
      </button>
    )
  return (
    <div className="ts-win ts-os pointer-events-none absolute left-12 top-2 z-[25] flex max-h-[calc(100%-1rem)] w-[min(13rem,calc(100%-7rem))] flex-col">
      <div className="ts-win-title ts-bold">
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {ms !== null && <span className="tabular-nums">{clock(ms)}</span>}
        <button type="button" onClick={() => setShown({ end: atEnd, open: false })} aria-label={t("Cerrar", "Close")} className="ts-win-ctl pointer-events-auto">
          <PixelIcon name="close" className="h-2 w-2" />
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-1.5 overflow-y-auto px-2 py-1.5 text-[11px] leading-snug lowercase pointer-coarse:pointer-events-auto">
        <p role="status">
          {atEnd
            ? end
            : ms === null
              ? t("sigues donde quedaste, sin tiempo. para la tabla, empieza de cero.", "you're back where you left off, untimed. for the leaderboard, start over.")
              : t("las plataformas se caen: no te quedes parado. si te caes, vuelves a la última losa verde.", "platforms fall: keep moving. if you fall, you go back to the last green slab.")}
        </p>
        {best > 0 && (
          <p>
            {t("tu mejor de hoy", "your best today")}: <span className="tabular-nums">{clock(best)}</span>
          </p>
        )}
        {result && (saved === "anon" || saved === "error") && (
          <button type="button" onClick={() => (setSaved(null), void send(result.run, day).then(done))} className="ts-px-btn ts-px-btn--primary pointer-events-auto h-7 self-start px-2 pointer-coarse:h-9">
            {t("guardar mi tiempo", "save my time")}
          </button>
        )}
        {level > 0 && (
          <button type="button" onClick={() => (setSaved(null), restartObby())} className="ts-px-btn pointer-events-auto h-7 self-start px-2 pointer-coarse:h-9">
            {t("empezar de cero", "start over")}
          </button>
        )}
        {top === null && <p>{t("no se pudo cargar la tabla de tiempos.", "couldn't load the leaderboard.")}</p>}
        {top && (
          <details open={wide} className="pointer-events-auto">
            <summary className="cursor-pointer pointer-coarse:py-1.5">{t("mejores tiempos de hoy", "today's best times")}</summary>
            {top.length ? (
              <ol className="mt-1 flex max-h-[25dvh] flex-col gap-0.5 overflow-y-auto">
                {top.map((r, i) => (
                  <li key={r.nick} className="flex justify-between gap-2">
                    <span className="min-w-0 break-words">
                      {i + 1}. {r.nick}
                    </span>
                    <span className="tabular-nums">{clock(timeScore(r.score))}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p>{t("todavía no hay ninguno.", "none yet.")}</p>
            )}
          </details>
        )}
        {!!past?.length && (
          <details className="pointer-events-auto">
            <summary className="cursor-pointer pointer-coarse:py-1.5">{t("ganadores de cada día", "daily winners")}</summary>
            <ol className="mt-1 flex max-h-[25dvh] flex-col gap-0.5 overflow-y-auto">
              {past.map((c) => (
                <li key={c.day} className="flex justify-between gap-2">
                  <span className="min-w-0 break-words">
                    {date(c.day, en)} · {c.nick}
                  </span>
                  <span className="tabular-nums">{clock(timeScore(c.score))}</span>
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </div>
  )
}
