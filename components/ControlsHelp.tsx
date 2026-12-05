"use client"

import { useState, type ReactNode } from "react"
import PixelIcon from "./PixelIcon"
import { useLang } from "./lang"

// El tutorial de los controles del 3D, como el diálogo de un RPG: un guía habla en una caja con borde
// doble, página por página (un toque, Enter o espacio sigue). Sale la primera vez que se entra y queda
// anotado en el dispositivo. Va arriba, así los controles de abajo se pueden probar mientras se lee.
// Cada página trae lo de la compu y lo del celular (pointer-coarse elige)
const KEY = "ts-tutorial"
const seen = () => {
  try {
    return localStorage.getItem(KEY) === "1"
  } catch {
    return false
  }
}

const Both = ({ pc, phone }: { pc: ReactNode; phone: ReactNode }) => (
  <>
    <span className="pointer-coarse:hidden">{pc}</span>
    <span className="hidden pointer-coarse:inline">{phone}</span>
  </>
)
const K = ({ children }: { children: ReactNode }) => <span className="text-[#ffd600]">{children}</span>

const pages = (nick: string, total: number): ReactNode[] => [
  <span key="hola">
    ¡hola, <K>{nick}</K>! te damos la bienvenida a los espacios de tropi.OS. te explico rápido cómo moverte.
  </span>,
  <Both
    key="caminar"
    pc={
      <>
        camina con <K>W</K> y <K>S</K> (o las flechas) y gira con <K>A</K> y <K>D</K>. con <K>Q</K> te das la vuelta y con <K>Shift</K> corres.
      </>
    }
    phone={
      <>
        camina con el <K>joystick</K>: arriba avanzas, a los lados giras. llévalo a fondo y corres.
      </>
    }
  />,
  <Both
    key="mirar"
    pc={
      <>
        <K>arrastra</K> el mouse para mirar a tu alrededor. la <K>rueda</K> acerca y aleja la cámara.
      </>
    }
    phone={
      <>
        <K>desliza</K> el dedo para mirar a tu alrededor. <K>pellizca</K> para acercar y alejar la cámara.
      </>
    }
  />,
  <Both
    key="gestos"
    pc={
      <>
        con <K>C</K> te agachas y con <K>X</K> te sientas. con <K>1</K>, <K>2</K> y <K>3</K> saludas, bailas o celebras con los demás.
      </>
    }
    phone={
      <>
        con los <K>botones</K> junto al joystick te agachas, te sientas, saludas, bailas o celebras con los demás.
      </>
    }
  />,
  <span key="puertas">
    cada puerta del pasillo puede esconder una sala. <Both pc={<>ábrelas con <K>E</K>.</>} phone={<>acércate y toca el botón que aparece.</>} />
  </span>,
  <span key="logros">
    cada sala que descubres es un <K>logro</K>: la próxima vez puedes volver directo desde tus <K>logros</K>, en la flecha junto a la dirección. hay{" "}
    <K>{total}</K> por encontrar. ¡suerte!
  </span>,
]

const pagesEn = (nick: string, total: number): ReactNode[] => [
  <span key="hola">
    hi, <K>{nick}</K>! welcome to the spaces of tropi.OS. here&apos;s a quick guide to getting around.
  </span>,
  <Both
    key="caminar"
    pc={
      <>
        walk with <K>W</K> and <K>S</K> (or the arrows) and turn with <K>A</K> and <K>D</K>. <K>Q</K> turns you around and <K>Shift</K> runs.
      </>
    }
    phone={
      <>
        walk with the <K>joystick</K>: up moves forward, sideways turns. push it all the way to run.
      </>
    }
  />,
  <Both
    key="mirar"
    pc={
      <>
        <K>drag</K> the mouse to look around. the <K>wheel</K> zooms the camera in and out.
      </>
    }
    phone={
      <>
        <K>swipe</K> to look around. <K>pinch</K> to zoom the camera in and out.
      </>
    }
  />,
  <Both
    key="gestos"
    pc={
      <>
        <K>C</K> crouches and <K>X</K> sits down. <K>1</K>, <K>2</K> and <K>3</K> wave, dance or cheer with everyone else.
      </>
    }
    phone={
      <>
        the <K>buttons</K> next to the joystick let you crouch, sit, wave, dance or cheer with everyone else.
      </>
    }
  />,
  <span key="puertas">
    any door in the hallway may hide a room. <Both pc={<>open them with <K>E</K>.</>} phone={<>get close and tap the button that shows up.</>} />
  </span>,
  <span key="logros">
    every room you discover is an <K>achievement</K>: next time you can jump straight back from your <K>achievements</K>, in the arrow next to the address.
    there are <K>{total}</K> to find. good luck!
  </span>,
]

// again: se pidió con el botón "?" (se muestra aunque ya se haya visto)
export default function ControlsHelp({ nick, total, again = false }: { nick: string; total: number; again?: boolean }) {
  const [page, setPage] = useState(() => (again || !seen() ? 0 : -1))
  const lang = useLang()
  if (page < 0) return null
  const all = (lang === "en" ? pagesEn : pages)(nick, total)
  const last = page === all.length - 1
  const close = () => {
    try {
      localStorage.setItem(KEY, "1")
    } catch {}
    setPage(-1)
  }
  const next = () => (last ? close() : setPage(page + 1))

  return (
    <div
      role="dialog"
      aria-label={lang === "en" ? "How to move" : "Cómo moverte"}
      onKeyDown={(e) => e.key === "Escape" && close()}
      className="ts-os absolute inset-x-2 top-2 z-40 mx-auto max-w-xl sm:top-4"
    >
      {/* El nombre de quien habla, como en los RPG */}
      <p className="ts-bold ml-3 inline-block border-2 border-b-0 border-white bg-black px-2 pt-0.5 text-[#2ef2c4]">{lang === "en" ? "guide" : "guía"}</p>
      <div className="border-4 border-double border-white bg-black/90 text-white shadow-[0_0_0_2px_#000]">
        <button type="button" autoFocus onClick={next} aria-label={last ? (lang === "en" ? "Finish" : "Terminar") : lang === "en" ? "Next" : "Seguir"} className="block w-full px-4 pb-2 pt-3 text-left leading-snug outline-none">
          <span aria-live="polite" className="block min-h-[3.9em]">
            {all[page]}
          </span>
          <span className="mt-1 flex items-center justify-between text-white/60">
            <span>
              {page + 1}/{all.length}
            </span>
            {last ? (
              <span className="animate-pulse text-white">■ {lang === "en" ? "close" : "cerrar"}</span>
            ) : (
              <PixelIcon name="down" className="h-3 w-3 animate-pulse text-white" />
            )}
          </span>
        </button>
        {!last && (
          <button type="button" onClick={close} className="absolute bottom-2 right-14 text-white/60 underline">
            {lang === "en" ? "skip" : "saltar"}
          </button>
        )}
      </div>
    </div>
  )
}
