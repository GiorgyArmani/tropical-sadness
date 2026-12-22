"use client"

// La ventana de una máquina del arcade: el juego en un canvas chico (W x H) estirado en píxeles grandes, como
// una pantalla vieja. Se juega con el teclado, con el mouse (paintball apunta con él) o con los botones de
// abajo en el teléfono. Mientras está abierta la radio baja para que se oigan los efectos, y el 3D queda en
// pausa (TropicalSadnessLanding). El récord de cada máquina se guarda en el dispositivo. Ladrillos tiene además una tabla
// con los mejores (records.ts) y duelos contra otra persona conectada (vs.ts)
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react"
import OsIcon from "../OsIcon"
import PixelIcon from "../PixelIcon"
import { DUCK_EVENT } from "../MusicBar"
import { useLang } from "../lang"
import { createZamuros } from "./zamuros"
import { createPaintball } from "./paintball"
import { createLadrillos } from "./ladrillos"
import { createTumbarrancho } from "./tumbarrancho"
import { createPinball } from "./pinball"
import { createCaraepizza } from "./caraepizza"
import { readTop, saveScore, type Top } from "./records"
import { H, W, type Game, type Input, type Sound, type Versus } from "./types"
import { findVs, quitVs, useVs, versus, vsPhase } from "./vs"
import { useDomino } from "../domino/store"

const GAMES: Record<string, { name: string; make: (sfx: (s: Sound) => void, en: boolean, vs?: Versus) => Game; help: { es: string; en: string }; pad: boolean; fire?: { es: string; en: string }; tap?: boolean; online?: boolean }> = {
  zamuros: {
    name: "zamuros",
    make: createZamuros,
    help: {
      es: "muévete con las flechas (o A y D) y dispara con espacio. que la bandada no llegue al piso.",
      en: "move with the arrows (or A and D) and shoot with space. don't let the flock reach the ground.",
    },
    pad: false,
    fire: { es: "disparar", en: "shoot" },
    tap: true,
  },
  paintball: {
    name: "paintball",
    make: createPaintball,
    help: {
      es: "muévete con las flechas (o WASD), apunta con el mouse y dispara con click o espacio. con tres manchas quedas fuera.",
      en: "move with the arrows (or WASD), aim with the mouse and shoot with click or space. three hits and you're out.",
    },
    pad: true,
    fire: { es: "disparar", en: "shoot" },
    tap: true,
  },
  ladrillos: {
    name: "ladrillos",
    make: createLadrillos,
    help: {
      es: "flechas a los lados para mover, arriba para girar, abajo para bajar rápido y espacio para soltarla. llena filas para que se derrumben.",
      en: "left and right arrows to move, up to rotate, down to drop faster and space to let it fall. fill rows to clear them.",
    },
    pad: true,
    fire: { es: "soltar", en: "drop" },
    online: true, // con tabla de puntajes y duelos
  },
  tumbarrancho: {
    name: "tumbarrancho",
    make: createTumbarrancho,
    help: {
      es: "muévete con las flechas (o WASD) y pon un tumbarrancho con espacio. revienta en cruz a los dos segundos: aléjate.",
      en: "move with the arrows (or WASD) and drop a firecracker with space. it blows up in a cross after two seconds: get away.",
    },
    pad: true,
    fire: { es: "cohete", en: "rocket" },
  },
  pinball: {
    name: "pinball",
    make: createPinball,
    help: {
      es: "flecha izquierda y derecha para los flippers. aguanta espacio para cargar el lanzador y suéltalo. enciende los tres carriles de arriba para el bono.",
      en: "left and right arrows for the flippers. hold space to charge the plunger and release it. light the three top lanes for the bonus.",
    },
    pad: false,
    fire: { es: "lanzar", en: "launch" },
  },
  caraepizza: {
    name: "caraepizza",
    make: createCaraepizza,
    help: {
      es: "muévete con las flechas (o WASD) y recoge todas las luces. las velas asustan a las ánimas: ahí te las puedes comer.",
      en: "move with the arrows (or WASD) and pick up every light. candles scare the spirits: that's when you can eat them.",
    },
    pad: true,
  },
}

// Los efectos: tonos cortos y limpios, con el pico cerca de 0.3 (la radio baja mientras se juega)
const makeSfx = () => {
  let ac: AudioContext | null = null
  try {
    ac = new AudioContext() // se crea dentro del toque que abrió la máquina: así el navegador lo deja sonar
  } catch {}
  const tone = (type: OscillatorType, f0: number, f1: number, dur: number, peak: number, at = 0) => {
    if (!ac) return
    const t0 = ac.currentTime + at
    const o = ac.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f0, t0)
    o.frequency.exponentialRampToValueAtTime(f1, t0 + dur)
    const g = ac.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    o.connect(g).connect(ac.destination)
    o.start(t0)
    o.stop(t0 + dur + 0.02)
  }
  const play = (s: Sound) => {
    if (s === "shot") tone("triangle", 900, 420, 0.08, 0.25)
    else if (s === "hit") tone("square", 320, 90, 0.12, 0.12)
    else if (s === "boom") tone("sawtooth", 160, 40, 0.3, 0.15)
    else if (s === "lose") [0, 0.15, 0.3].forEach((at, i) => tone("triangle", 440 / (i + 1), 200 / (i + 1), 0.18, 0.3, at))
    else [0, 0.08, 0.16].forEach((at, i) => tone("triangle", 523 * (1 + i * 0.26), 523 * (1 + i * 0.26), 0.12, 0.28, at))
  }
  return { play, close: () => void ac?.close().catch(() => {}) }
}

const bestKey = (id: string) => `ts-arcade-${id}`
const readBest = (id: string) => {
  try {
    return Number(localStorage.getItem(bestKey(id))) || 0
  } catch {
    return 0
  }
}

export default function ArcadeGame({ game, onClose }: { game: string; onClose: () => void }) {
  const en = useLang() === "en"
  const t = (es: string, eng: string) => (en ? eng : es)
  const def = GAMES[game]
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const input = useRef<Input>({ left: false, right: false, up: false, down: false, fire: false, aim: null })
  const [run, setRun] = useState(0) // cada partida nueva
  const [hud, setHud] = useState({ score: 0, status: "", over: false })
  const [best, setBest] = useState(() => readBest(game))
  const [touch] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches)

  const vs = useVs()
  const { online } = useDomino() // hay sala en vivo
  useEffect(() => quitVs, []) // al cerrar la ventana se deja la espera o el duelo

  // La tabla de puntajes: se baja al abrir y otra vez al anotar uno (undefined: todavía no llega; null: no se pudo)
  const [top, setTop] = useState<Top | null | undefined>()
  const [saved, setSaved] = useState<"saved" | "anon" | "error" | null>(null)
  useEffect(() => {
    if (def?.online) readTop(game).then(setTop, () => setTop(null))
  }, [def, game])

  // Los efectos duran lo que la ventana: un duelo empieza sin un toque, y ahí el navegador no dejaría sonar uno nuevo
  const sfxRef = useRef<ReturnType<typeof makeSfx> | null>(null)
  useEffect(() => {
    const s = (sfxRef.current = makeSfx())
    return () => s.close()
  }, [])

  // El bucle del juego: un paso por cuadro (dt con tope, así volver de otra pestaña no lo adelanta de golpe)
  useEffect(() => {
    if (!def) return
    const duel = vs.match > 0
    const g = def.make((s) => sfxRef.current?.play(s), en, duel ? versus : undefined)
    const ctx = canvasRef.current?.getContext("2d")
    if (!ctx) return
    ctx.imageSmoothingEnabled = false
    let raf = 0
    let last = performance.now()
    let shown = ""
    const frame = (now: number) => {
      // El primer cuadro puede traer una hora anterior a la de arranque (rAF marca el inicio del cuadro): nunca negativo
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.05))
      last = now
      // Buscando rival, la partida espera; terminado el duelo, el pozo se queda como estaba
      const phase = vsPhase()
      if (!g.over() && (phase === "off" || phase === "play")) g.step(dt, input.current)
      g.draw(ctx)
      // El marcador solo se re-renderiza cuando cambia
      const key = `${g.score()}|${g.status()}|${g.over()}`
      if (key !== shown) {
        shown = key
        setHud({ score: g.score(), status: g.status(), over: g.over() })
        if (g.over() && !duel) {
          const b = Math.max(readBest(game), g.score())
          try {
            localStorage.setItem(bestKey(game), String(b))
          } catch {}
          setBest(b)
          if (g.run && g.score() > 0)
            saveScore(g.run())
              .then(async (r) => {
                setSaved(r)
                if (r === "saved") setTop(await readTop(game))
              })
              .catch(() => setSaved("error"))
        }
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    // La radio queda baja mientras se juega (el pedido se renueva antes de que vuelva a subir)
    const duck = () => window.dispatchEvent(new CustomEvent(DUCK_EVENT, { detail: { ms: 4000, to: 0.25 } }))
    duck()
    const ducking = window.setInterval(duck, 3000)
    return () => {
      cancelAnimationFrame(raf)
      window.clearInterval(ducking)
    }
  }, [def, en, game, run, vs.match])

  // El teclado: flechas o WASD, espacio o enter dispara, escape cierra
  useEffect(() => {
    const keys: Record<string, keyof Omit<Input, "aim">> = {
      arrowleft: "left",
      a: "left",
      arrowright: "right",
      d: "right",
      arrowup: "up",
      w: "up",
      arrowdown: "down",
      s: "down",
      " ": "fire",
      enter: "fire",
    }
    const on = (down: boolean) => (e: KeyboardEvent) => {
      if (e.key === "Escape") return down && onClose()
      const k = keys[e.key.toLowerCase()]
      if (!k || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.target instanceof Element && e.target.closest("[data-teclas]")) return // los botones de los duelos se usan con enter
      e.preventDefault()
      e.stopPropagation()
      input.current[k] = down
    }
    const kd = on(true)
    const ku = on(false)
    window.addEventListener("keydown", kd, true)
    window.addEventListener("keyup", ku, true)
    return () => {
      window.removeEventListener("keydown", kd, true)
      window.removeEventListener("keyup", ku, true)
    }
  }, [onClose])

  if (!def) return null
  // El mouse o el dedo sobre la pantalla: apunta (y con click o toque, dispara)
  const toGame = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }
  // Un botón táctil que se mantiene apretado
  const hold = (k: keyof Omit<Input, "aim">, label: string, icon: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        input.current[k] = true
      }}
      onPointerUp={() => (input.current[k] = false)}
      onPointerCancel={() => (input.current[k] = false)}
      className="ts-px-btn h-11 min-w-11 select-none touch-none px-2 text-base"
    >
      {icon}
    </button>
  )

  return (
    <div
      role="dialog"
      aria-labelledby="ts-arcade-title"
      className="ts-win ts-win--float ts-os absolute left-1/2 top-1/2 z-40 flex max-h-[calc(100%-1rem)] w-[min(30rem,calc(100%-1rem))] -translate-x-1/2 -translate-y-1/2 flex-col"
    >
      <div className="ts-win-title ts-bold">
        <OsIcon name="tv" />
        <p id="ts-arcade-title" className="min-w-0 flex-1 truncate">
          arcade - {def.name}
        </p>
        <button type="button" onClick={onClose} aria-label={t("Cerrar", "Close")} className="ts-win-ctl">
          <PixelIcon name="close" className="h-2 w-2" />
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto p-2">
        <div className="ts-inset relative bg-black">
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            aria-label={t(`pantalla de ${def.name}`, `${def.name} screen`)}
            onPointerMove={(e) => e.pointerType === "mouse" && (input.current.aim = toGame(e))}
            onPointerDown={(e) => {
              if (!def.tap) return // en ladrillos, tumbarrancho y el pinball tocar la pantalla no hace nada (soltaría sin querer)
              input.current.aim = toGame(e)
              input.current.fire = true
            }}
            onPointerUp={() => (input.current.fire = false)}
            onPointerLeave={() => (input.current.fire = false)}
            className="block aspect-[160/144] max-h-[min(60dvh,28rem)] w-full touch-none object-contain [image-rendering:pixelated]"
          />
          {(vs.phase === "wait" || vs.phase === "end") && (
            <div aria-live="polite" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 p-2 text-center text-white">
              <p className="ts-bold text-lg">
                {vs.phase === "wait"
                  ? t("esperando rival…", "waiting for a rival…")
                  : vs.won === null
                    ? t("se cortó la conexión", "the connection dropped")
                    : vs.won
                      ? t(`¡le ganaste a ${vs.foe}!`, `you beat ${vs.foe}!`)
                      : t(`te ganó ${vs.foe}`, `${vs.foe} beat you`)}
              </p>
              {vs.phase === "wait" && <p className="text-xs">{t("empieza solo cuando otra persona busque duelo en esta máquina.", "it starts by itself when someone else looks for a duel on this machine.")}</p>}
              <div className="flex flex-wrap justify-center gap-2">
                {vs.phase === "end" && (
                  <button type="button" data-teclas disabled={!online} onClick={findVs} className="ts-px-btn ts-px-btn--primary h-8 px-3 disabled:opacity-40">
                    {t("otro duelo", "another duel")}
                  </button>
                )}
                <button type="button" data-teclas onClick={quitVs} className="ts-px-btn h-8 px-3 text-black">
                  {vs.phase === "wait" ? t("cancelar", "cancel") : t("jugar solo", "play solo")}
                </button>
              </div>
            </div>
          )}
          {hud.over && vs.phase === "off" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white">
              <p className="ts-bold text-lg">{t("fin del juego", "game over")}</p>
              <p>
                {t("puntos", "score")}: {hud.score}
                {hud.score >= best && hud.score > 0 ? t(" · ¡récord!", " · new record!") : ""}
              </p>
              {saved === "anon" && <p className="px-2 text-center text-xs">{t("para salir en la tabla, crea tu cuenta en tu avatar.", "to get on the leaderboard, create an account in your avatar.")}</p>}
              {saved === "error" && <p className="px-2 text-center text-xs">{t("no se pudo guardar en la tabla.", "it couldn't be saved to the leaderboard.")}</p>}
              <button type="button" autoFocus onClick={() => (setSaved(null), setRun((r) => r + 1))} className="ts-px-btn ts-px-btn--primary h-7 px-3">
                {t("otra vez", "play again")}
              </button>
            </div>
          )}
        </div>
        <p className="flex justify-between gap-2" aria-live="polite">
          <span>
            {t("puntos", "score")}: {hud.score} · {hud.status}
            {vs.phase === "play" ? t(` · contra ${vs.foe}`, ` · vs ${vs.foe}`) : ""}
          </span>
          <span className="opacity-70">
            {t("récord", "best")}: {best}
          </span>
        </p>
        {touch ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1">
              {hold("left", t("izquierda", "left"), <PixelIcon name="left" className="h-3 w-3" />)}
              {def.pad && hold("up", t("arriba", "up"), <PixelIcon name="up" className="h-3 w-3" />)}
              {def.pad && hold("down", t("abajo", "down"), <PixelIcon name="down" className="h-3 w-3" />)}
              {hold("right", t("derecha", "right"), <PixelIcon name="right" className="h-3 w-3" />)}
            </div>
            {def.fire && hold("fire", en ? def.fire.en : def.fire.es, en ? def.fire.en : def.fire.es)}
          </div>
        ) : (
          <p className="text-[11px] leading-tight opacity-80">{en ? def.help.en : def.help.es}</p>
        )}
        {def.online && vs.phase === "off" && (
          <button type="button" data-teclas disabled={!online} onClick={findVs} className="ts-px-btn h-8 self-start px-3 disabled:opacity-40">
            {!online
              ? t("duelos: sin conexión a la sala", "duels: not connected to the room")
              : vs.waiting
                ? t(`jugar contra ${vs.waiting}`, `play against ${vs.waiting}`)
                : t("jugar contra alguien", "play against someone")}
          </button>
        )}
        {def.online && top && (
          <details className="text-xs">
            <summary className="cursor-pointer">
              {t("mejores puntajes", "leaderboard")}
              {top[0] ? ` · 1. ${top[0].nick}: ${top[0].score}` : t(" · todavía no hay ninguno", " · none yet")}
            </summary>
            {top.length > 0 && (
              <ol className="ts-inset mt-1 flex flex-col gap-0.5 p-2">
                {top.map((r, i) => (
                  <li key={r.nick} className="flex justify-between gap-2">
                    <span className="min-w-0 break-words">
                      {i + 1}. {r.nick}
                    </span>
                    <span className="ts-bold">{r.score}</span>
                  </li>
                ))}
              </ol>
            )}
          </details>
        )}
        {touch && game === "paintball" && <p className="text-[11px] leading-tight opacity-80">{t("toca la arena para disparar ahí.", "tap the arena to shoot there.")}</p>}
      </div>
    </div>
  )
}
