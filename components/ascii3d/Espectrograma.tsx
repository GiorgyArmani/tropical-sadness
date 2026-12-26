"use client"

import { useEffect, useState } from "react"
import { useLang } from "../lang"
import { PARKOUR_EVENT, ROWS, SHAPES, SHAPE_COLOR, TIER_Y, nextShape, parkourView, type ParkourView } from "./parkour"

// El espectrograma de la sala del parkour: una columna por fila de plataformas (el tiempo) y una línea por
// escalón (el tono: arriba agudo). La pista se ve en contorno; lo que sonó al saltar, relleno de su color
// (en rojo si no era esa altura o esa forma). Se dibuja en SVG para no depender de la fuente
const CELL = 18

const useParkour = () => {
  const [v, setV] = useState<ParkourView>(parkourView)
  useEffect(() => {
    const on = (e: Event) => setV((e as CustomEvent<ParkourView>).detail)
    window.addEventListener(PARKOUR_EVENT, on)
    return () => window.removeEventListener(PARKOUR_EVENT, on)
  }, [])
  return v
}

function Mark({ x, y, shape, fill, color }: { x: number; y: number; shape: number; fill: boolean; color: string }) {
  const p = { fill: fill ? color : "none", stroke: color, strokeWidth: 1.5 }
  const c = CELL / 2
  if (shape === 0) return <rect x={x + 4} y={y + 4} width={CELL - 8} height={CELL - 8} {...p} />
  if (shape === 1) return <circle cx={x + c} cy={y + c} r={c - 4} {...p} />
  return <polygon points={`${x + c},${y + 3} ${x + CELL - 3},${y + CELL - 4} ${x + 3},${y + CELL - 4}`} {...p} />
}

// El botón de cambiar de forma (también la Q): muestra la forma que tienes
export function ShapeButton() {
  const en = useLang() === "en"
  const v = useParkour()
  const label = en ? `Change shape (Q): now ${["square", "circle", "triangle"][v.shape]}` : `Cambiar de forma (Q): ahora ${SHAPES[v.shape]}`
  return (
    <button
      type="button"
      onClick={() => nextShape()}
      aria-label={label}
      title={label}
      data-tour="forma"
      className="ts-px-btn pointer-events-auto h-8 gap-1 px-2 lowercase pointer-coarse:h-12 pointer-coarse:px-3"
    >
      <svg viewBox={`0 0 ${CELL} ${CELL}`} className="h-4 w-4" aria-hidden>
        <Mark x={0} y={0} shape={v.shape} fill color={SHAPE_COLOR[v.shape]} />
      </svg>
      {en ? "shape" : "forma"}
    </button>
  )
}

export default function Espectrograma() {
  const en = useLang() === "en"
  const v = useParkour()
  const tiers = TIER_Y.length
  const w = ROWS * CELL
  const h = tiers * CELL
  const status = v.done
    ? v.right === ROWS
      ? en
        ? "you played the whole clue. the portal takes you back."
        : "sonaste la pista completa. el portal te lleva al pasillo."
      : en
        ? `${v.right} of ${ROWS} notes. go back in and try again.`
        : `${v.right} de ${ROWS} notas. vuelve a entrar e inténtalo otra vez.`
    : v.hint >= 0
      ? en
        ? "listen to the clue…"
        : "escucha la pista…"
      : en
        ? "jump at the clue's height, in its shape. Q or the button changes shape."
        : "salta a la altura de la pista, con su forma. Q o el botón cambia de forma."
  return (
    <div data-tour="pista" className="ts-win ts-os pointer-events-none absolute left-12 top-2 z-20 w-[min(11rem,calc(100%-7rem))] short:left-auto short:right-28 sm:[@media(min-height:481px)]:w-[min(14rem,calc(100%-7rem))]">
      <p className="ts-win-title ts-bold">{en ? "spectrogram" : "espectrograma"}</p>
      <div className="px-2 pb-2 pt-2">
        <svg viewBox={`0 0 ${w} ${h}`} className="block h-auto w-full bg-black" role="img" aria-label={en ? "Spectrogram of the clue" : "Espectrograma de la pista"}>
          {/* La columna que está sonando en la pista */}
          {v.hint >= 0 && <rect x={v.hint * CELL} y={0} width={CELL} height={h} fill="#ffffff22" />}
          {Array.from({ length: tiers }, (_, k) => (
            <line key={k} x1={0} x2={w} y1={(k + 0.5) * CELL} y2={(k + 0.5) * CELL} stroke="#ffffff14" />
          ))}
          {v.course.map((c, r) => {
            const m = v.marks[r]
            const y = (t: number) => (tiers - 1 - t) * CELL
            return (
              <g key={r}>
                <Mark x={r * CELL} y={y(c.tiers[c.lane])} shape={c.shape} fill={false} color={`${SHAPE_COLOR[c.shape]}88`} />
                {m && <Mark x={r * CELL} y={y(m.tier)} shape={m.shape} fill color={m.ok ? SHAPE_COLOR[m.shape] : "#ff4040"} />}
              </g>
            )
          })}
        </svg>
        <p role="status" className="mt-1.5 text-[11px] leading-snug lowercase text-white/80">
          {status}
        </p>
      </div>
    </div>
  )
}
