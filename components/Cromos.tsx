"use client"

// Los logros como álbum de cromos: cada sala descubierta da su barajita (número, dibujo ASCII y nombre), que solo se ven al abrir el álbum;
// las que faltan salen boca abajo. Debajo, los logros especiales. Va en la pestaña "logros" del avatar
import { useEffect, useRef, useState } from "react"
import { SCENES_3D } from "./ascii3d/scenes"
import { FEATS } from "./useVisited"
import { NOTES, noteKey } from "./notes"
import OsIcon from "./OsIcon"

// El dibujo de cada cromo, solo ASCII (la fuente DotGothic16 viene recortada): tinta base y, en tint, los caracteres que van en otro color.
// Máximo 22 columnas y 7 filas: es lo que cabe en el cromo chico de un teléfono. Ojo: una \ justo antes del ` cierra mal la cadena
const raw = (s: TemplateStringsArray) => String.raw(s).slice(1)
type Art = { ink: string; tint: Record<string, string>; art: string }
const ART: Record<string, Art> = {
  // una sola puerta abierta, con luz
  pasillo: { ink: "#c9c2f5", tint: { "#": "#fff6d8", "'": "#fff6d8" }, art: raw`
 ____________________
|\  __  __  __  __  /|
| \|  ||  ||##||  |/ |
|  | o|| o||##|| o|  |
|  |__||__||##||__|  |
| /   .   .  '' .  \ |
|/__________________\|` },
  // la única puerta de vuelta, arriba entre las nubes
  escalera: { ink: "#e6f0ff", tint: { "~": "#8fa8c8", "[": "#fff6d8", "]": "#fff6d8" }, art: raw`
              .--.
         _____|[]|
    ____|  ~~ |  |
 __|  ~~~   ~~|  |
|  ~~   ~~~   ~~ |
 ~~~  ~~~~  ~~~  ~
  ~~ ~~~  ~~~  ~~~` },
  // la tele prendida y la ballena que sale a respirar
  isla: { ink: "#7fe0c8", tint: { ">": "#ffb3d9", "<": "#ffb3d9", "*": "#fff6d8", "o": "#ffffff", "~": "#3f9fb5" }, art: raw`
 .-------.    *   .
 |  ><>  |  .
 '--...--'     ___
              /   '-.
 ~~  ~~  ~   (o  ,  >
  ~  ~ ~~~   '-..__.-'
~~~~~~ ~~~~~~~~ ~~~~~~` },
  // las velas no se apagan
  cementerio: { ink: "#e8e4da", tint: { ",": "#ffd27a", "(": "#ffd27a", ")": "#ffd27a", "'": "#7d8a6a" }, art: raw`
   ,     _+_      ,
  (|)   |   |    (|)
  |_|   |RIP|    |_|
  _+_   |   |    _i_
 |   |  |___|   |   |
 |   |''''''''''|   |
''''''''''''''''''''''` },
  // algo enorme te mira desde la bruma
  niebla: { ink: "#9fadb9", tint: { "@": "#ffffff", "(": "#dfe7ee", ")": "#dfe7ee" }, art: raw`
 ~ ~  ~  ~  ~  ~ ~ ~
  ~  .-'''''''-.  ~
 ~  /  .-'''-.  \  ~
   |  (   @   )  | ~
 ~  \  '-...-'  /  ~
  ~  '-._____.-'  ~
 ~  ~ ~  ~  ~  ~  ~ ~` },
  // nadie sabe qué es ni quién lo mató
  orilla: { ink: "#e9e2cf", tint: { x: "#ff7a7a", "~": "#6f9fb8", "*": "#fff6d8" }, art: raw`
     .      *     .
          _.-~~-._
   __.--'' ) ) ) ''-._
  (_x  ,_)_)_)_)__,  >
 ~~~ '' ~~  ~~ ~~ '' ~~
~ ~~  ~~~  ~~~  ~~ ~ ~
 ~~~ ~~  ~~~ ~~~  ~~~` },
  // la escalera sobre el lomo de la montaña, encima de las nubes
  cresta: { ink: "#f2f6ff", tint: { ">": "#ff9c9c", "~": "#8fa8c8", "*": "#fff6d8" }, art: raw`
     *      _|>    .
        .   /|\
           /_|_\   *
   /\     / =|= \/\
  /  \/\_/  =|=    \
 ~~~~~~~~~~~~~~~~~~~~
~ ~~ ~~~~ ~~ ~~~ ~~~` },
  // el sampler sobre la mesa
  estudio: { ink: "#ffd6f2", tint: { "#": "#ff6fc4", "=": "#9cf0ff", o: "#ffffff" }, art: raw`
 .-------------------.
 | o o o o  [=====]  |
 |[#][ ][#][ ]  .-.  |
 |[ ][#][ ][#] ( o ) |
 |[#][ ][ ][#]  '-'  |
 '-------------------'
   ||             ||` },
  // el árbol encendido bajo la aurora, y la mesa de las hallacas
  navidad: { ink: "#a8ffcf", tint: { "~": "#7dffb0", "-": "#b98cff", o: "#ff6b6b", "*": "#ffe066", "=": "#d9b38c" }, art: raw`
~-~~-~~-~~~-~~-~~-~~
  ~-~~-~  *  ~-~~-
   ^     /\      ^
  /^\   /o \    /^\
 /^^^\ /  o \  /^^^\
  |||  /o_o__\  |||
 ________||_____[==]_` },
  // tres pirámides en las dunas
  desierto: { ink: "#ffe8c2", tint: { "*": "#fff6d8", "(": "#ffb347", ")": "#ffb347", "~": "#d9a066" }, art: raw`
 *  .   *   .  *  .
   .  (  )   *   .
         /\
   /\   /  \    /\
  /  \ /    \  /  \
 /    /      \/    \
~~~~~~~~~~~~~~~~~~~~~` },
  // la laguna entre montañas y los frailejones
  valle: { ink: "#dff7e6", tint: { "~": "#7fc4ff", Y: "#c8e86a", "*": "#fff6d8" }, art: raw`
    /\        /\   *
   /  \  /\  /  \
  /    \/  \/    \
 /  ~~~~~~~~~~~~  \
/  ~~~~ ~~~~~ ~~~  \
 Y  .  Y  . .  Y  Y
  Y   Y    Y    Y` },
  // el edificio que se tragó la selva, en la neblina
  rancho: { ink: "#b8c4bd", tint: { "%": "#5fd17a", "|": "#9aa59e", "\\": "#5fd17a", "/": "#5fd17a", "~": "#7c8a84" }, art: raw`
 ~~  ~ ~~~  ~~ ~  ~~
  \|/  ________  \|/
 __|__|[] [] []|__|_
|[]%[]|[]%%  []|[] |
|% []%|[] [] %%|%[]|
|[] []|%  []%[]|[]%|
%%%%%%%%%%%%%%%%%%%%%` },
  // la azotea sin terminar, el ávila detrás y caracas abajo
  torre: { ink: "#ffdcc9", tint: { ".": "#ffd27a", ":": "#ffd27a", "_": "#7fae8a", "/": "#7fae8a", "\\": "#7fae8a" }, art: raw`
   ____/\___/\______
  /       |#|       \
       |#|#|#|  *
       |#|=|#|
  . .  |=|#|#|  . .
 :.:.: |#|#|=| :.:.:
.:.:.:.|#|#|#|.:.:.:.` },
  // dos máquinas encendidas, frente a frente
  arcade: { ink: "#e0d0ff", tint: { "#": "#b8ff3a", "*": "#ff6fc4", "~": "#7fd8ff" }, art: raw`
 .------.    .------.
 |*  * |    | ~ ~  |
 | ## *|    |~  ~ ~|
 |  #  |    | ~  ~ |
 |o==o |    | o==o |
 |     |    |      |
 '-----'    '------'` },
  // plataformas sobre el vacío y las notas que sonaron
  espectrograma: { ink: "#d8e4ec", tint: { "#": "#59e6ff", o: "#ff6fc4", "^": "#ffbe4d" }, art: raw`
       ^          o
   o        #   .....
  ###  ^^^ .....  |
 .....  |   |     |
   |  .....  |  ^^^
   |    |    | .....
   |    |    |   |` },
  // las losas que suben hasta el portal
  obby: { ink: "#d8e4ec", tint: { "#": "#5fff8a", "=": "#ff6fc4", O: "#ffffff" }, art: raw`
                 .O.
                O   O
                 'O'
         ==    #######
     ==     ==
 ==      .    *   .
#######    .    .    *` },
  // la mesa de dominó con sus frías, y la cava
  bodegon: { ink: "#e8e0cc", tint: { i: "#ffb340", o: "#fff6d8", "#": "#9fd8ff" }, art: raw`
  i   i         ______
 _|___|_       |#i#i#|
|[o][oo]|      |#i#i#|
|_______|      |#i#i#|
  |   |        |#####|
  |   |        |_____|` },
  // las gradas de piedra frente a la pantalla grande
  anfiteatro: { ink: "#d6d0c4", tint: { "~": "#7fd8ff", o: "#ffffff", "*": "#ff6b6b" }, art: raw`
  .----------------.
  | *   ~~   .-.   |
  |   ~~~~~ ( o o) |
  '------[==]------'
 \================/
  \==============/
   \============/` },
}

const NONE: Art = { ink: "#ececec", tint: {}, art: "?" }

// El dibujo pintado: tramos seguidos del mismo color van en un solo <span>
function Ink({ a, className }: { a: Art; className: string }) {
  const runs: { c: string; t: string }[] = []
  for (const ch of a.art) {
    const c = a.tint[ch] ?? a.ink
    const last = runs[runs.length - 1]
    if (last?.c === c) last.t += ch
    else runs.push({ c, t: ch })
  }
  return (
    <pre aria-hidden="true" style={{ color: a.ink, textShadow: `0 0 6px ${a.ink}55` }} className={className}>
      {/* un solo hijo: si no, el flex del <pre> pone cada tramo en fila */}
      <span>
        {runs.map((r, k) => (
          <span key={k} style={{ color: r.c }}>
            {r.t}
          </span>
        ))}
      </span>
    </pre>
  )
}

// El fondo de cada cromo: un cielo oscuro teñido con su tinta
const sky = (a: Art) => ({ backgroundImage: `radial-gradient(120% 80% at 50% 0%, ${a.ink}26, #000 70%)` })

const PER_PAGE = 4
const NOTES_PER_PAGE = 2 // en pantallas bajas (short), una

export default function Cromos({ visited, en }: { visited: string[]; en: boolean }) {
  // El cromo abierto en grande; <dialog> va en la capa superior, así no lo recorta el panel del avatar
  const [big, setBig] = useState<number | null>(null)
  const dlg = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (big !== null) dlg.current?.showModal()
  }, [big])
  // Dos libros, uno abierto a la vez: el álbum de colección (4 cromos por página) y el diario con las notas escondidas de las salas
  const [open, setOpen] = useState<"cromos" | "diario" | null>(null)
  const book = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open) book.current?.showModal()
  }, [open])
  // Pantalla ancha y no baja: dos páginas abiertas (sm y no short de Tailwind); en el teléfono, o acostado, una
  const [wide, setWide] = useState(false)
  const [low, setLow] = useState(false)
  useEffect(() => {
    const mq = matchMedia("(min-width: 640px) and (min-height: 481px)")
    const sh = matchMedia("(max-height: 480px)")
    const on = () => {
      setWide(mq.matches)
      setLow(sh.matches)
    }
    on()
    mq.addEventListener("change", on)
    sh.addEventListener("change", on)
    return () => {
      mq.removeEventListener("change", on)
      sh.removeEventListener("change", on)
    }
  }, [])
  const step = wide ? 2 : 1
  // La primera página a la vista, y la hoja que se está pasando
  const [first, setFirst] = useState(0)
  const at = first - (first % step)
  const [flip, setFlip] = useState<{ d: 1 | -1 } | null>(null)
  const leaf = useRef<HTMLDivElement>(null)
  const turn = (d: 1 | -1) => {
    if (flip || (d === 1 ? at + step >= count : at === 0)) return
    setFlip({ d })
  }
  useEffect(() => {
    const el = leaf.current
    if (!flip || !el) return
    // Hacia adelante la hoja se levanta de la derecha y cae a la izquierda; hacia atrás, al revés.
    // A media vuelta se oscurece con una capa encima (un filter aplanaría el 3D y se vería el dorso en espejo)
    const [a, b] = flip.d === 1 ? [0, -180] : wide ? [0, 180] : [-180, 0]
    const opts = { duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 700, easing: "cubic-bezier(.45,.05,.35,1)" }
    const run = el.animate([{ transform: `rotateY(${a}deg)` }, { transform: `rotateY(${b}deg)` }], opts)
    el.querySelectorAll("[data-shade]").forEach((d) => d.animate([{ opacity: 0 }, { opacity: 0.35 }, { opacity: 0 }], opts))
    run.onfinish = () => {
      setFirst((f) => f - (f % step) + flip.d * step)
      setFlip(null)
    }
    return () => run.cancel()
  }, [flip, wide, step])
  // Deslizar el dedo pasa la página; ese gesto no debe abrir el cromo que quedó debajo
  const swipe = useRef({ x: 0, moved: false })
  const notes = SCENES_3D.filter((s) => NOTES[s.id])
  const read = notes.filter((s) => visited.includes(noteKey(s.id))).length
  const got = SCENES_3D.filter((s) => visited.includes(s.id)).length
  const [per, total] = open === "diario" ? [low ? 1 : NOTES_PER_PAGE, notes.length] : [PER_PAGE, SCENES_3D.length]
  const count = Math.ceil(total / per)
  // El papel de cada página; el lomo es una sombra hacia el centro del libro (en el teléfono, a la izquierda, como un cuaderno)
  const paper = (side: 0 | 1) =>
    `ts-scroll flex w-full min-w-0 flex-1 flex-col overflow-y-auto p-3 ${open === "diario" ? "bg-[#f6efdc] bg-[repeating-linear-gradient(#f6efdc_0_23px,#9fb6d655_23px_24px)] text-[11px]" : "bg-[#efe6d2]"} ${side ? "shadow-[inset_18px_0_18px_-14px_#0006]" : "shadow-[inset_-18px_0_18px_-14px_#0006]"}`
  // Una página del libro; más allá de la última, papel en blanco
  const sheet = (p: number, side: 0 | 1) => {
    if (p < 0 || p >= count) return <div aria-hidden="true" className={paper(side)} />
    return (
      <section
        aria-label={`${en ? "page" : "página"} ${p + 1}`}
        className={paper(side)}
      >
        <p className="mb-2 border-b border-dashed border-[#3a2a1a55] pb-1 text-center text-[10px] tracking-widest opacity-70 short:hidden">
          {open === "diario" ? (en ? "notes" : "notas") : en ? "rooms" : "salas"} {String(p * per + 1).padStart(2, "0")}
          {per > 1 && `-${String(Math.min((p + 1) * per, total)).padStart(2, "0")}`}
        </p>
        {open === "diario" ? (
          // El diario es el mismo libro que el álbum: debajo de las notas va, invisible, el esqueleto de sus 4 casillas, que le da el mismo alto
          <div className="grid flex-1">
            <div aria-hidden="true" className="invisible col-start-1 row-start-1 grid grid-cols-2 gap-3 short:flex short:justify-center">
              {Array.from({ length: PER_PAGE }, (_, k) => (
                <div key={k} className="flex flex-col gap-1">
                  <div className="aspect-[5/7] border-2 short:h-[calc(100dvh-170px)]" />
                  <span className="text-[10px] leading-tight short:hidden">.</span>
                </div>
              ))}
            </div>
          <ol className="col-start-1 row-start-1 grid content-start gap-4">
            {notes.slice(p * per, (p + 1) * per).map((s) => {
              const n = NOTES[s.id]
              const name = en ? s.en.name : s.name
              const has = visited.includes(noteKey(s.id))
              return (
                <li key={s.id} className={`leading-[24px] ${has ? "" : "opacity-50"}`}>
                  <span className="ts-bold block text-[#7a2a44]">
                    {visited.includes(s.id) ? name : "???"}
                  </span>
                  {/* Sin leer: la pista, si ya se conoce la sala; si no, primero hay que encontrarla */}
                  {has ? (en ? n.en : n.es) : visited.includes(s.id) ? (en ? n.hintEn : n.hint) : en ? "find the room first." : "primero encuentra la sala."}
                </li>
              )
            })}
          </ol>
          </div>
        ) : (
        <div className="grid flex-1 grid-cols-2 gap-3 short:flex short:justify-center">
          {SCENES_3D.slice(p * PER_PAGE, (p + 1) * PER_PAGE).map((s, k) => {
            const i = p * PER_PAGE + k
            const on = visited.includes(s.id)
            const a = ART[s.id] ?? NONE
            const num = `#${String(i + 1).padStart(2, "0")}`
            return (
              <figure key={s.id} className="flex flex-col items-center gap-1">
                <div className="relative aspect-[5/7] w-full border-2 short:h-[calc(100dvh-170px)] short:w-auto border-dashed border-[#3a2a1a44] bg-[#e4d8bf]">
                  {on ? (
                    <button
                      type="button"
                      onClick={() => setBig(i)}
                      aria-label={`${num}: ${en ? s.en.name : s.name}`}
                      // pegado a mano: cada cromo queda un poco torcido
                      style={{ borderColor: a.ink, transform: `rotate(${((i * 37) % 5) - 2}deg)`, ...sky(a) }}
                      className="absolute -inset-0.5 flex flex-col border-2 bg-black p-1 text-left text-[#ececec] shadow-[2px_3px_0_#0005] focus-visible:outline focus-visible:outline-1 focus-visible:outline-dotted focus-visible:outline-white"
                    >
                      <span className="flex justify-between text-[10px] leading-none opacity-80">
                        <span>{num}</span>
                        <span>*</span>
                      </span>
                      <Ink a={a} className="flex flex-1 items-center justify-center overflow-hidden text-[7px] leading-[1.05] sm:text-[9px]" />
                      <span className="truncate text-center text-[10px] leading-tight">{en ? s.en.name : s.name}</span>
                      {/* la cinta que lo sostiene */}
                      <span aria-hidden="true" className="absolute -top-2 left-1/2 h-4 w-10 -translate-x-1/2 -rotate-3 bg-[#fff8e0aa]" />
                    </button>
                  ) : (
                    <span aria-hidden="true" className="flex h-full items-center justify-center text-3xl opacity-25">
                      {num}
                    </span>
                  )}
                </div>
                <figcaption className="text-[10px] leading-tight short:hidden">
                  {num} · {on ? (en ? s.en.name : s.name) : "???"}
                </figcaption>
              </figure>
            )
          })}
        </div>
        )}
        <p className="mt-2 text-center text-[10px] opacity-50 short:hidden">- {p + 1} -</p>
      </section>
    )
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {(["cromos", "diario"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setOpen(k)} aria-haspopup="dialog" className="ts-px-btn h-auto flex-col gap-1 py-2">
            <OsIcon name={k === "cromos" ? "album" : "diary"} className="h-8 w-8" />
            <span>
              {k === "cromos" ? (en ? "album" : "álbum") : en ? "journal" : "diario"}{" "}
              <span className="opacity-70">{k === "cromos" ? `${got}/${SCENES_3D.length}` : `${read}/${notes.length}`}</span>
            </span>
          </button>
        ))}
      </div>
        <p className="ts-well bg-black px-2 py-1 text-center text-[11px] leading-tight text-[#ececec]">
          {got === SCENES_3D.length
            ? en
              ? "album complete! open it and tap any card to see it big."
              : "¡álbum completo! ábrelo y toca cualquier cromo para verlo en grande."
            : en
              ? `${SCENES_3D.length - got} to go: every hallway door hides a room, and walking in wins you its card.`
              : `te faltan ${SCENES_3D.length - got}: cada puerta del pasillo esconde una sala y al entrar ganas su cromo.`}
        </p>
      {open && (
        <dialog
          key={open}
          ref={book}
          onClose={() => {
            // Cerrar a media vuelta la cancela: si no, se aplicaría al abrir el otro libro
            setOpen(null)
            setFirst(0)
            setFlip(null)
          }}
          onKeyDown={(e) => (e.key === "ArrowRight" ? turn(1) : e.key === "ArrowLeft" ? turn(-1) : null)}
          onClick={(e) => e.target === e.currentTarget && book.current?.close()}
          aria-label={open === "diario" ? (en ? "journal" : "diario") : en ? "card album" : "álbum de cromos"}
          // El alto de los cromos crece con el ancho: el libro se angosta para caber entero (no se desplaza). Medido: una página
          // 2x2 mide 1.4 x ancho + 127 px; dos páginas, 0.7 x ancho + 136 px; acostado (short), una página con los 4 en fila y su alto sacado del alto de la pantalla
          className="m-auto w-[min(96vw,820px,calc(67dvh-90px))] overflow-visible sm:[@media(min-height:481px)]:w-[min(96vw,820px,calc(130dvh-250px))] short:w-[min(96vw,820px)] border-2 border-black bg-[#4a2232] p-2 text-[#3a2a1a] backdrop:bg-black/80 sm:p-3"
        >
          <div className="mb-2 flex items-center justify-between gap-2 text-[#f3e3c3] short:mb-1">
            <p className="ts-bold truncate">
              {open === "diario" ? (en ? "journal · notes from the rooms" : "diario · notas de las salas") : en ? "tropical sadness · official album" : "tropical sadness · álbum oficial"}{" "}
              <span className="opacity-70">{open === "diario" ? `${read}/${notes.length}` : `${got}/${SCENES_3D.length}`}</span>
            </p>
            <button type="button" onClick={() => book.current?.close()} className="ts-px-btn h-7 px-2">
              {en ? "close" : "cerrar"}
            </button>
          </div>
          <div
            onPointerDown={(e) => (swipe.current = { x: e.clientX, moved: false })}
            onPointerUp={(e) => {
              const dx = e.clientX - swipe.current.x
              if (Math.abs(dx) < 40) return
              swipe.current.moved = true
              turn(dx < 0 ? 1 : -1)
            }}
            onClickCapture={(e) => swipe.current.moved && e.stopPropagation()}
            className="relative flex max-h-[calc(100dvh-7.5rem)] touch-pan-y select-none [perspective:1800px]"
          >
            {/* Debajo, lo que queda a la vista cuando la hoja termine de pasar */}
            {wide ? sheet(flip?.d === -1 ? at - 2 : at, 0) : sheet(flip?.d === 1 ? at + 1 : at, 1)}
            {wide && (flip?.d === 1 ? sheet(at + 3, 1) : sheet(at + 1, 1))}
            {flip && (
              // La hoja que pasa: gira sobre el lomo, con la página de un lado al frente y la del otro al dorso
              <div
                ref={leaf}
                style={{ transformOrigin: flip.d === 1 || !wide ? "left center" : "right center", transformStyle: "preserve-3d" }}
                className={`absolute inset-y-0 ${wide ? `w-1/2 ${flip.d === 1 ? "left-1/2" : "left-0"}` : "inset-x-0"}`}
              >
                <div className="absolute inset-0 flex [backface-visibility:hidden]">
                  {wide ? (flip.d === 1 ? sheet(at + 1, 1) : sheet(at, 0)) : sheet(flip.d === 1 ? at : at - 1, 1)}
                  <span data-shade className="pointer-events-none absolute inset-0 bg-black opacity-0" />
                </div>
                {wide && (
                  <div className="absolute inset-0 flex [backface-visibility:hidden] [transform:rotateY(180deg)]">
                    {flip.d === 1 ? sheet(at + 2, 0) : sheet(at - 1, 1)}
                    <span data-shade className="pointer-events-none absolute inset-0 bg-black opacity-0" />
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#f3e3c3]">
            <button type="button" onClick={() => turn(-1)} disabled={at === 0} aria-label={en ? "previous page" : "página anterior"} className="ts-px-btn h-7 w-9">
              {"<"}
            </button>
            <span className="text-center opacity-80 short:invisible">{en ? "swipe or use the arrows to turn the page" : "desliza o usa las flechas para pasar la página"}</span>
            <button type="button" onClick={() => turn(1)} disabled={at + step >= count} aria-label={en ? "next page" : "página siguiente"} className="ts-px-btn h-7 w-9">
              {">"}
            </button>
          </div>
        </dialog>
      )}
      {big !== null &&
        (() => {
          const s = SCENES_3D[big]
          const a = ART[s.id] ?? NONE
          return (
            <dialog
              ref={dlg}
              onClose={() => setBig(null)}
              onClick={() => dlg.current?.close()}
              aria-label={en ? s.en.name : s.name}
              className="m-auto w-[min(92vw,380px)] border-2 bg-black p-3 text-[#ececec] backdrop:bg-black/70"
              style={{ borderColor: a.ink, ...sky(a) }}
            >
              <span className="flex justify-between text-xs leading-none opacity-80">
                <span>#{String(big + 1).padStart(2, "0")}</span>
                <span>*</span>
              </span>
              <Ink a={a} className="my-4 flex justify-center text-[13px] leading-[1.1] sm:text-[15px]" />
              <p className="ts-bold text-center">{en ? s.en.name : s.name}</p>
              <p className="mt-1 text-center text-[11px] leading-snug opacity-80">{(en ? s.en.blurb : s.blurb).replace(/^[^·]*·\s*/, "")}</p>
              <p className="mt-2 text-center text-[10px] opacity-50">{en ? "tap to close" : "toca para cerrar"}</p>
            </dialog>
          )
        })()}
      <p className="ts-bold">{en ? "special" : "especiales"}</p>
      <ul className="grid gap-0.5">
        {FEATS.map((f) => (
          <li key={f.id} className={visited.includes(f.id) ? "" : "opacity-50"}>
            {visited.includes(f.id) ? `■ ${en ? f.en : f.es}` : "???"}
          </li>
        ))}
      </ul>
    </>
  )
}
