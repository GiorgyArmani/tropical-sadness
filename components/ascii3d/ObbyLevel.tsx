"use client"

import { useEffect, useState } from "react"
import { readTop, saveScore, type Top } from "../arcade/records"
import { useLang } from "../lang"
import { LEVELS, obbyView, restartObby, timeScore } from "./obby"

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, "0")}`

// El cartel del obby: el nivel, el tiempo, empezar de cero y la tabla de tiempos. Al llegar, anota la carrera
export default function ObbyLevel() {
  const en = useLang() === "en"
  const t = (es: string, eng: string) => (en ? eng : es)
  const [v, setV] = useState(obbyView)
  const [saved, setSaved] = useState<"saved" | "anon" | "error" | null>(null)
  const [top, setTop] = useState<Top | null>(null) // null: todavía no llega, o no se pudo
  useEffect(() => {
    const id = setInterval(() => setV(obbyView()), 100)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    readTop("obby").then(setTop, () => {})
  }, [])
  const { level, ms, result } = v
  useEffect(() => {
    if (!result) return
    saveScore({ game: "obby", ...result.run })
      .then(async (r) => {
        setSaved(r)
        if (r === "saved") setTop(await readTop("obby"))
      })
      .catch(() => setSaved("error"))
  }, [result])
  const n = LEVELS.length
  const end = !result
    ? t("¡llegaste! empieza de cero para marcar un tiempo.", "you made it! start over to set a time.")
    : saved === "saved"
      ? t("¡llegaste! tu mejor tiempo queda en la tabla.", "you made it! your best time stays on the leaderboard.")
      : saved === "anon"
        ? t("¡llegaste! para salir en la tabla, crea tu cuenta en tu avatar.", "you made it! to get on the leaderboard, create an account in your avatar.")
        : saved === "error"
          ? t("¡llegaste! no se pudo guardar en la tabla.", "you made it! it couldn't be saved to the leaderboard.")
          : t("¡llegaste! guardando tu tiempo…", "you made it! saving your time…")
  return (
    <div className="ts-win ts-os pointer-events-none absolute left-12 top-2 z-20 w-[min(11rem,calc(100%-7rem))]">
      <p className="ts-win-title ts-bold flex justify-between gap-2">
        <span>{level < n ? `${t("nivel", "level")} ${level + 1}/${n}` : "obby"}</span>
        {ms !== null && <span className="tabular-nums">{clock(ms)}</span>}
      </p>
      <div className="flex flex-col gap-1.5 px-2 py-1.5 text-[11px] leading-snug lowercase">
        <p role="status" className="text-white/80">
          {level === n
            ? end
            : ms === null
              ? t("sigues donde quedaste, sin tiempo. para la tabla, empieza de cero.", "you're back where you left off, untimed. for the leaderboard, start over.")
              : t("las plataformas se caen: no te quedes parado. si te caes, vuelves a la última losa verde.", "platforms fall: keep moving. if you fall, you go back to the last green slab.")}
        </p>
        {level > 0 && (
          <button type="button" onClick={() => (setSaved(null), restartObby())} className="ts-px-btn pointer-events-auto h-7 self-start px-2 pointer-coarse:h-9">
            {t("empezar de cero", "start over")}
          </button>
        )}
        {top && (
          <details className="pointer-events-auto text-white/80">
            <summary className="cursor-pointer pointer-coarse:py-1.5">{t("mejores tiempos", "best times")}</summary>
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
      </div>
    </div>
  )
}
