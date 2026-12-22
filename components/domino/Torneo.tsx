"use client"

// La pizarra del torneo de dominó del bodegón (se abre en la barra): la inscripción por parejas, las llaves y, para
// el equipo, los botones de organizar. El torneo lo lleva el servidor de salas (server/rooms/torneo.js): aquí solo se
// muestra lo que manda y se le piden cosas. Es por eliminación directa; cuando el cruce de alguien tiene mesa, el
// servidor lo sienta y su mesa se abre sola (TropicalSadnessLanding). Entre cruce y cruce es la pantalla de espera: al
// terminar uno, la mesa se cierra y se vuelve aquí.
//
// Organizar pide la clave del equipo (TOURNEY_KEY en el servidor): va con cada pedido y se guarda mientras dure la pestaña
import { useState } from "react"
import OsIcon from "../OsIcon"
import PixelIcon from "../PixelIcon"
import { useLang } from "../lang"
import { GOALS, MAX_PAIRS } from "../../server/rooms/torneo.js"
import { sendDomino, useDomino, type TorSend } from "./store"

const KEY_AT = "ts-torneo-clave"

export default function Torneo({ nick, onTable, onClose }: { nick: string; onTable: (table: number) => void; onClose: () => void }) {
  const en = useLang() === "en"
  const t = (es: string, eng: string) => (en ? eng : es)
  const { online, tor, torErr } = useDomino()
  const [key, setKey] = useState(() => sessionStorage.getItem(KEY_AT) ?? "")
  const [goal, setGoal] = useState<number>(GOALS[0])
  const [sure, setSure] = useState(false) // cancelar borra las llaves: pide un segundo toque
  const boss = (m: TorSend) => {
    sessionStorage.setItem(KEY_AT, key)
    sendDomino(m)
  }

  const mine = tor ? tor.pairs.findIndex((p) => p.includes(nick)) : -1
  const pairName = (i: number | null) => {
    const p = i === null ? null : tor?.pairs[i]
    return p ? `${p[0]} ${t("y", "&")} ${p[1] ?? t("un bot", "a bot")}` : t("por definirse", "to be decided")
  }
  const rounds = tor?.rounds ?? []
  const roundName = (r: number) => [t("final", "final"), t("semifinales", "semifinals"), t("cuartos de final", "quarterfinals")][rounds.length - 1 - r]
  const myTable = mine < 0 ? null : (rounds.flat().find((x) => x.table !== null && x.p.includes(mine))?.table ?? null)
  // Cómo va uno mientras no juega: eliminado, o a quién espera
  const waiting = () => {
    if (mine < 0 || tor?.phase !== "on" || myTable !== null) return ""
    if (rounds.flat().some((x) => x.win !== null && x.p.includes(mine) && x.p[x.win] !== mine))
      return t("tu pareja quedó fuera del torneo. puedes mirar los cruces que faltan.", "your team is out of the tournament. you can watch the remaining matches.")
    const r = rounds.findIndex((round) => round.some((x) => x.win === null && x.p.includes(mine)))
    if (r < 0) return ""
    const m = rounds[r].findIndex((x) => x.p.includes(mine))
    const foe = rounds[r][m].p[0] === mine ? 1 : 0
    const from = r > 0 && rounds[r][m].p[foe] === null ? rounds[r - 1][m * 2 + foe] : null // el cruce de donde sale el rival
    const pass = r > 0 ? t(`¡están en la ${roundName(r) === "final" ? "final" : "semifinal"}! `, `you're in the ${roundName(r) === "final" ? "final" : "semifinals"}! `) : ""
    return (
      pass +
      (from
        ? t(`espera aquí: tu mesa se abre sola cuando terminen ${pairName(from.p[0])} contra ${pairName(from.p[1])}.`, `wait here: your table opens by itself when ${pairName(from.p[0])} vs ${pairName(from.p[1])} is over.`)
        : t("espera aquí: tu mesa se abre sola en cuanto se libere una.", "wait here: your table opens by itself as soon as one is free."))
    )
  }
  const waitText = waiting()

  return (
    <div
      role="dialog"
      aria-labelledby="ts-torneo-title"
      className="ts-win ts-win--float ts-os absolute left-1/2 top-1/2 z-40 flex max-h-[calc(100%-1rem)] w-[min(26rem,calc(100%-1rem))] -translate-x-1/2 -translate-y-1/2 flex-col"
    >
      <div className="ts-win-title ts-bold">
        <OsIcon name="tv" />
        <p id="ts-torneo-title" className="min-w-0 flex-1 truncate">
          {t("bodegón - torneo de dominó", "bodegón - domino tournament")}
        </p>
        <button type="button" onClick={onClose} aria-label={t("Cerrar", "Close")} className="ts-win-ctl">
          <PixelIcon name="close" className="h-2 w-2" />
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto p-2 text-sm">
        {!online ? (
          <p>{t("los torneos se juegan con sala en vivo, y ahora no hay conexión. intenta de nuevo en un momento.", "tournaments need a live room, and there's no connection right now. try again in a moment.")}</p>
        ) : !tor ? (
          <p>{t("no hay torneo abierto ahora. cuando el equipo abra uno, aquí te inscribes.", "there's no tournament open right now. when the team opens one, you sign up here.")}</p>
        ) : tor.phase === "open" ? (
          <>
            <p className="ts-bold">
              {t(`inscripción abierta · partidas a ${tor.goal} · ${tor.pairs.length} de ${MAX_PAIRS} parejas`, `sign-up open · matches to ${tor.goal} · ${tor.pairs.length} of ${MAX_PAIRS} teams`)}
            </p>
            {tor.pairs.length > 0 && (
              <ol className="ts-inset flex flex-col gap-1 p-2">
                {tor.pairs.map((p, i) => (
                  <li key={p[0]} className={`flex flex-wrap items-center justify-between gap-2 ${i === mine ? "ts-bold" : ""}`}>
                    <span className="min-w-0 break-words">
                      {i + 1}. {p[0]} {t("y", "&")} {p[1] ?? t("(busca pareja)", "(needs a partner)")}
                    </span>
                    {p[1] === null && mine < 0 && (
                      <button type="button" onClick={() => sendDomino({ t: "tor", a: "join", mate: p[0] })} className="ts-px-btn h-8 px-2">
                        {t("ser su pareja", "be their partner")}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {mine < 0 ? (
                <button type="button" disabled={tor.pairs.length >= MAX_PAIRS} onClick={() => sendDomino({ t: "tor", a: "join" })} className="ts-px-btn ts-px-btn--primary h-8 px-3">
                  {t("inscribirme con pareja nueva", "sign up as a new team")}
                </button>
              ) : (
                <button type="button" onClick={() => sendDomino({ t: "tor", a: "leave" })} className="ts-px-btn h-8 px-3">
                  {t("salirme del torneo", "leave the tournament")}
                </button>
              )}
            </div>
            <p className="text-xs opacity-70">
              {t(
                "quien no tenga pareja al arrancar juega con un bot. tienes que estar en el bodegón cuando arranque: tu mesa se abre sola.",
                "anyone without a partner at the start plays with a bot. you must be in the bodegón when it starts: your table opens by itself.",
              )}
            </p>
          </>
        ) : (
          <>
            <p className="ts-bold">
              {tor.phase === "done"
                ? t(`¡campeones: ${pairName(tor.champ)}!`, `champions: ${pairName(tor.champ)}!`)
                : t(`torneo en juego · partidas a ${tor.goal}`, `tournament on · matches to ${tor.goal}`)}
            </p>
            {waitText && (
              <p aria-live="polite" className="ts-inset p-2">
                {waitText}
              </p>
            )}
            {myTable !== null && (
              <button type="button" onClick={() => onTable(myTable)} className="ts-px-btn ts-px-btn--primary h-8 gap-1.5 self-start px-3">
                {t(`ir a mi mesa (la ${myTable + 1})`, `go to my table (${myTable + 1})`)}
                <PixelIcon name="right" className="h-2.5 w-2.5" />
              </button>
            )}
            {rounds.map((round, r) => (
              <section key={r} className="ts-inset flex flex-col gap-1 p-2">
                <h3 className="text-xs opacity-70">{roundName(r)}</h3>
                {round.map((x, m) => (
                  <p key={m} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    {x.p[1] === null && r === 0 ? (
                      <span className="min-w-0 break-words">
                        {pairName(x.p[0])} · <span className="opacity-70">{t("pasa sin jugar", "gets a bye")}</span>
                      </span>
                    ) : (
                      <span className="min-w-0 break-words">
                        <span className={x.win === 0 ? "ts-bold" : x.win === 1 ? "line-through opacity-60" : ""}>{pairName(x.p[0])}</span>
                        <span className="opacity-70"> vs </span>
                        <span className={x.win === 1 ? "ts-bold" : x.win === 0 ? "line-through opacity-60" : ""}>{pairName(x.p[1])}</span>
                      </span>
                    )}
                    {x.table !== null ? (
                      <button type="button" onClick={() => onTable(x.table!)} className="ts-px-btn h-8 px-2">
                        {t(`mesa ${x.table + 1}: ${x.p.includes(mine) ? "jugar" : "mirar"}`, `table ${x.table + 1}: ${x.p.includes(mine) ? "play" : "watch"}`)}
                      </button>
                    ) : (
                      x.win === null && x.p[0] !== null && x.p[1] !== null && <span className="text-xs opacity-70">{t("espera mesa", "waiting for a table")}</span>
                    )}
                  </p>
                ))}
              </section>
            ))}
          </>
        )}
        {/* Lo del equipo: abrir la inscripción, arrancar y cancelar, con la clave */}
        {online && (
          <details className="border-t border-black/20 pt-2">
            <summary className="cursor-pointer text-xs">{t("organizar (equipo)", "organize (team)")}</summary>
            <div className="mt-2 flex flex-col gap-2">
              <label className="flex flex-wrap items-center gap-2 text-xs">
                {t("clave del equipo", "team key")}
                <input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} className="ts-field h-8 min-w-0 flex-1" />
              </label>
              {(!tor || tor.phase === "done") && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {t("partidas a", "matches to")}
                  {GOALS.map((n: number) => (
                    <button key={n} type="button" aria-pressed={goal === n} onClick={() => setGoal(n)} className={`ts-px-btn h-8 min-w-8 px-2 ${goal === n ? "ts-px-btn--on" : ""}`}>
                      {n}
                    </button>
                  ))}
                  <button type="button" disabled={!key} onClick={() => boss({ t: "tor", a: "open", key, goal })} className="ts-px-btn ts-px-btn--primary h-8 px-3">
                    {t("abrir inscripción", "open sign-up")}
                  </button>
                </div>
              )}
              {tor && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {tor.phase === "open" && (
                    <button type="button" disabled={!key} onClick={() => boss({ t: "tor", a: "go", key })} className="ts-px-btn ts-px-btn--primary h-8 px-3">
                      {t("arrancar el torneo", "start the tournament")}
                    </button>
                  )}
                  <button type="button" disabled={!key} onClick={() => (sure || tor.phase === "done" ? (setSure(false), boss({ t: "tor", a: "end", key })) : setSure(true))} className="ts-px-btn h-8 px-3">
                    {tor.phase === "done"
                      ? t("cerrar el torneo", "close the tournament")
                      : sure
                        ? t("¿seguro? toca otra vez para cancelarlo", "sure? tap again to cancel it")
                        : t("cancelar el torneo", "cancel the tournament")}
                  </button>
                </div>
              )}
              <p aria-live="polite" className="min-h-[1.2em] text-xs">
                {torErr === "key"
                  ? t("clave incorrecta.", "wrong key.")
                  : torErr === "pairs"
                    ? t("hacen falta al menos 2 parejas presentes en el bodegón.", "you need at least 2 teams present in the bodegón.")
                    : ""}
              </p>
            </div>
          </details>
        )}
      </div>
    </div>
  )
}
