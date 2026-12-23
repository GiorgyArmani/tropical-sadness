"use client"

import { useEffect, useState, type ReactElement, type ReactNode } from "react"
import PixelIcon from "./PixelIcon"
import { useLang } from "./lang"
import { RADIO_NAME } from "./MusicBar"
import { LEVELS } from "./ascii3d/obby"
import { ROWS } from "./ascii3d/parkour"

// El tutorial de la página (la isla 2D, los espacios 3D, el espectrograma y el obby, cada uno con el suyo), como el diálogo de un RPG: un guía habla en una caja con borde
// doble, página por página (un toque, Enter o espacio sigue). Sale la primera vez que se entra y queda
// anotado en el dispositivo. Va arriba, así los controles de abajo se pueden probar mientras se lee.
// Cada página trae lo de la compu y lo del celular (pointer-coarse elige)
type Mode = "2d" | "3d" | "espectrograma" | "obby"
// El del 3D cambió de clave al sumar páginas: quien ya lo vio lo ve una vez más con lo nuevo
const KEY: Record<Mode, string> = { "2d": "ts-tutorial-2d", "3d": "ts-tutorial-2", espectrograma: "ts-tutorial-espectrograma", obby: "ts-tutorial-obby" }
const seen = (mode: Mode) => {
  try {
    return localStorage.getItem(KEY[mode]) === "1"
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

// La isla: cómo moverse, cómo entrar al 3D y qué hay en la barra de abajo y la de arriba
const islaPages = (nick: string): ReactNode[] => [
  <span key="hola">
    ¡hola, <K>{nick}</K>! esto es <K>tropi.OS</K>, la isla de Tropical Sadness. te explico rápido cómo funciona.
  </span>,
  <Both
    key="mover"
    pc={
      <>
        scrollea o usa la <K>rueda</K> del mouse para acercarte y alejarte, y <K>arrastra</K> para moverte. las flechas <K>←</K> <K>→</K> (o los botones de abajo)
        giran la isla.
      </>
    }
    phone={
      <>
        <K>pellizca</K> para acercarte y alejarte, y <K>arrastra</K> para moverte. los <K>botones</K> de abajo giran la isla.
      </>
    }
  />,
  <span key="tele">
    acércate bien a la <K>tele</K> de la isla: aparece el botón <K>entrar</K>
    <Both pc={<> (o pulsa <K>E</K>)</>} phone={null} />. te lleva a los espacios <K>3D</K>, donde caminas con tu avatar y te encuentras con más gente.
  </span>,
  <span key="radio">
    abajo, la radio <K>{RADIO_NAME}</K>: conéctala, silénciala o sube el volumen.
  </span>,
  <span key="inmail">
    en el <K>inmail</K> te llegan mensajes y regalos.
  </span>,
  <span key="chat">
    el <K>chat</K> es para hablar con todos los que están conectados.
  </span>,
  <span key="idioma">
    con <K>EN</K> cambias el idioma a inglés.
  </span>,
  <span key="direccion">
    arriba está la <K>dirección</K>: escribe <K>tropi://isla</K> o <K>tropi://3d/pasillo</K> para ir directo. si te pierdes, toca el <K>?</K> y te lo repito.
  </span>,
]

const islaPagesEn = (nick: string): ReactNode[] => [
  <span key="hola">
    hi, <K>{nick}</K>! this is <K>tropi.OS</K>, the Tropical Sadness island. here&apos;s a quick guide to how it works.
  </span>,
  <Both
    key="mover"
    pc={
      <>
        scroll or use the mouse <K>wheel</K> to zoom in and out, and <K>drag</K> to move. the <K>←</K> <K>→</K> arrows (or the buttons below) turn the island.
      </>
    }
    phone={
      <>
        <K>pinch</K> to zoom in and out, and <K>drag</K> to move. the <K>buttons</K> below turn the island.
      </>
    }
  />,
  <span key="tele">
    get really close to the island&apos;s <K>TV</K>: an <K>enter</K> button shows up
    <Both pc={<> (or press <K>E</K>)</>} phone={null} />. it takes you to the <K>3D</K> spaces, where you walk around with your avatar and meet other people.
  </span>,
  <span key="radio">
    down below, the <K>{RADIO_NAME}</K> radio: connect it, mute it or turn it up.
  </span>,
  <span key="inmail">
    the <K>inmail</K> is where messages and gifts arrive.
  </span>,
  <span key="chat">
    the <K>chat</K> is for talking with everyone online.
  </span>,
  <span key="idioma">
    <K>ES</K> switches the language to Spanish.
  </span>,
  <span key="direccion">
    up top is the <K>address</K> bar: type <K>tropi://isla</K> or <K>tropi://3d/pasillo</K> to go straight there. if you get lost, tap the <K>?</K> and I&apos;ll go
    over it again.
  </span>,
]

const pages = (nick: string, total: number, avatar: boolean): ReactNode[] => [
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
        con <K>espacio</K> saltas, con <K>C</K> te agachas y con <K>X</K> te sientas. con <K>1</K>, <K>2</K> y <K>3</K> saludas, bailas o celebras con los demás.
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
  <span key="usar">
    algunas cosas se usan: acércate y toca el botón que aparece<Both pc={<> (o <K>E</K>)</>} phone={null} />. hay un <K>sampler</K> para hacer loops, una mesa para
    hacer <K>hallacas</K> y <K>notas</K> escondidas en las salas.
  </span>,
  avatar && (
    <span key="avatar">
      con el botón <K>avatar</K>
      <Both pc={<> (o la <K>I</K>)</>} phone={null} /> armas tu personaje y ves tus <K>logros</K>: un cromo por sala y el diario con las notas que encuentras. crea una{" "}
      <K>cuenta</K> para no perderlos.
    </span>
  ),
  <span key="logros">
    cada sala que descubres es un <K>logro</K>: la próxima vez puedes volver directo desde tus <K>logros</K>, en la flecha junto a la dirección. hay{" "}
    <K>{total}</K> por encontrar. con <K>atrás</K> vuelves a la isla. ¡suerte!
  </span>,
]

const pagesEn = (nick: string, total: number, avatar: boolean): ReactNode[] => [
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
        <K>space</K> jumps, <K>C</K> crouches and <K>X</K> sits down. <K>1</K>, <K>2</K> and <K>3</K> wave, dance or cheer with everyone else.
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
  <span key="usar">
    some things can be used: get close and tap the button that shows up<Both pc={<> (or <K>E</K>)</>} phone={null} />. there&apos;s a <K>sampler</K> to make loops, a
    table to make <K>hallacas</K> and <K>notes</K> hidden in the rooms.
  </span>,
  avatar && (
    <span key="avatar">
      the <K>avatar</K> button
      <Both pc={<> (or <K>I</K>)</>} phone={null} /> lets you build your character and see your <K>achievements</K>: a card per room and the journal with the notes you
      find. create an <K>account</K> so you don&apos;t lose them.
    </span>
  ),
  <span key="logros">
    every room you discover is an <K>achievement</K>: next time you can jump straight back from your <K>achievements</K>, in the arrow next to the address.
    there are <K>{total}</K> to find. <K>back</K> returns you to the island. good luck!
  </span>,
]

// El espectrograma: ahí se juega distinto (se camina de lado, se salta de verdad y hay una pista que seguir)
const jumpPages = (): ReactNode[] => [
  <span key="pk-hola">
    esto es el <K>espectrograma</K>: un parkour sobre el vacío donde cada plataforma es una <K>nota</K>. mientras más alta, más aguda.
  </span>,
  <Both
    key="pk-mover"
    pc={
      <>
        muévete con <K>W</K> <K>A</K> <K>S</K> <K>D</K>: aquí <K>A</K> y <K>D</K> caminan de lado. <K>arrastra</K> el mouse (o usa <K>←</K> <K>→</K>) para girar la
        cámara.
      </>
    }
    phone={
      <>
        con el <K>joystick</K> caminas hacia donde empujas, también de lado. <K>desliza</K> el dedo para girar la cámara.
      </>
    }
  />,
  <span key="pk-saltar">
    salta con <Both pc={<K>espacio</K>} phone={<>el botón <K>saltar</K></>} />. en el aire sigues mandando tú: empuja para llegar más lejos, <K>suelta</K> para caer
    antes o empuja hacia <K>atrás</K> para frenar.
  </span>,
  <span key="pk-forma">
    tu <K>forma</K> es el sonido: cuadrado, círculo o triángulo. cámbiala con el botón <K>forma</K>
    <Both pc={<> (o la <K>Q</K>)</>} phone={null} />.
  </span>,
  <span key="pk-pista">
    el <K>espectrograma</K> de arriba dibuja la pista: en cada fila, a qué <K>altura</K> caer y con qué <K>forma</K>. lo que suenas queda pintado ahí. en la
    entrada puedes volver a <K>escucharla</K>.
  </span>,
  <span key="pk-fin">
    si te caes, vuelves a la entrada. suena bien las <K>{ROWS}</K> notas y cruza el <K>portal</K> del final. con el <K>?</K> te lo repito. ¡suerte!
  </span>,
]

const jumpPagesEn = (): ReactNode[] => [
  <span key="pk-hola">
    this is the <K>spectrogram</K>: a parkour over the void where every platform is a <K>note</K>. the higher it is, the higher it sounds.
  </span>,
  <Both
    key="pk-mover"
    pc={
      <>
        move with <K>W</K> <K>A</K> <K>S</K> <K>D</K>: here <K>A</K> and <K>D</K> walk sideways. <K>drag</K> the mouse (or use <K>←</K> <K>→</K>) to turn the camera.
      </>
    }
    phone={
      <>
        the <K>joystick</K> walks where you push, sideways too. <K>swipe</K> to turn the camera.
      </>
    }
  />,
  <span key="pk-saltar">
    jump with <Both pc={<K>space</K>} phone={<>the <K>jump</K> button</>} />. you stay in control in the air: push to go further, <K>let go</K> to drop sooner or
    push <K>back</K> to brake.
  </span>,
  <span key="pk-forma">
    your <K>shape</K> is the sound: square, circle or triangle. change it with the <K>shape</K> button
    <Both pc={<> (or <K>Q</K>)</>} phone={null} />.
  </span>,
  <span key="pk-pista">
    the <K>spectrogram</K> up top draws the clue: in each row, which <K>height</K> to land on and in which <K>shape</K>. what you play gets painted there. at the
    entrance you can <K>hear it</K> again.
  </span>,
  <span key="pk-fin">
    if you fall, you go back to the entrance. play all <K>{ROWS}</K> notes right and cross the <K>portal</K> at the end. tap the <K>?</K> and I&apos;ll go over it
    again. good luck!
  </span>,
]

// El obby: moverse y saltar es igual que en el espectrograma (las mismas dos páginas)
const isMove = (p: ReactNode) => ["pk-mover", "pk-saltar"].includes(String((p as ReactElement).key))
const obbyPages = (): ReactNode[] => [
  <span key="ob-hola">
    esto es el <K>obby</K>: <K>{LEVELS}</K> niveles de parkour, <K>nuevos cada día</K> y cada uno más difícil. al pisar una plataforma tiembla, se pone roja y <K>se cae</K>: no te quedes parado. quien esté en la sala salta contigo.
  </span>,
  ...jumpPages().filter(isMove),
  <span key="ob-fin">
    entre nivel y nivel hay una losa ancha: al pisarla queda <K>verde</K>, y si te caes vuelves a ella. el <K>reloj</K> arranca al moverte; con cuenta, tu mejor tiempo queda en la tabla del día. ¡suerte!
  </span>,
]
const obbyPagesEn = (): ReactNode[] => [
  <span key="ob-hola">
    this is the <K>obby</K>: <K>{LEVELS}</K> parkour levels, <K>new every day</K>, each harder than the last. step on a platform and it shakes, turns red and <K>falls</K>: keep moving. whoever is in the room jumps with you.
  </span>,
  ...jumpPagesEn().filter(isMove),
  <span key="ob-fin">
    between levels there is a wide slab: step on it and it turns <K>green</K>, and if you fall you go back to it. the <K>clock</K> starts when you move; with an account, your best time stays on that day&apos;s leaderboard. good luck!
  </span>,
]

// Website tour: cada página ilumina lo que explica (el elemento con data-tour), por el key de la página
const AT: Record<string, string> = {
  mover: "rotar",
  caminar: "controles",
  gestos: "gestos",
  radio: "radio",
  inmail: "inmail",
  chat: "chat",
  idioma: "idioma",
  direccion: "direccion",
  avatar: "avatar",
  logros: "logros",
  "pk-mover": "controles",
  "pk-saltar": "saltar",
  "pk-forma": "forma",
  "pk-pista": "pista",
}

// El foco: un marco sobre el elemento y el resto oscurecido. No atrapa toques, así se puede probar
function Spot({ at }: { at?: string }) {
  const [r, setR] = useState<DOMRect | null>(null)
  useEffect(() => {
    const measure = () => {
      // El primero que esté a la vista: algunos botones están dos veces (el de la compu y el del celular) y
      // uno de los dos va escondido (hidden, display: none). Si no hay ninguno, sin foco
      const boxes = at ? [...document.querySelectorAll(`[data-tour="${at}"]`)].map((el) => el.getBoundingClientRect()) : []
      setR(boxes.find((b) => b.width > 0) ?? null)
    }
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [at])
  if (!r) return null
  return (
    <div
      aria-hidden="true"
      style={{ left: r.left - 4, top: r.top - 4, width: r.width + 8, height: r.height + 8 }}
      className="pointer-events-none fixed z-[35] border-2 border-[#ffd600] shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] transition-all duration-300 motion-reduce:transition-none"
    />
  )
}

// again: se pidió con el botón "?" (se muestra aunque ya se haya visto)
// avatar: el botón del avatar está a la vista (solo con el servidor de salas)
export default function ControlsHelp({
  mode,
  nick,
  total,
  avatar,
  again = false,
}: {
  mode: Mode
  nick: string
  total: number
  avatar: boolean
  again?: boolean
}) {
  const [page, setPage] = useState(() => (again || !seen(mode) ? 0 : -1))
  const lang = useLang()
  if (page < 0) return null
  const en = lang === "en"
  const all = (
    mode === "2d" ? (en ? islaPagesEn : islaPages)(nick) : mode === "espectrograma" ? (en ? jumpPagesEn : jumpPages)() : mode === "obby" ? (en ? obbyPagesEn : obbyPages)() : (en ? pagesEn : pages)(nick, total, avatar)
  ).filter(Boolean)
  const last = page === all.length - 1
  const close = () => {
    try {
      localStorage.setItem(KEY[mode], "1")
    } catch {}
    setPage(-1)
  }
  const next = () => (last ? close() : setPage(page + 1))

  const at = AT[String((all[page] as ReactElement).key)]

  return (
    <>
    <Spot at={at} />
    <div
      role="dialog"
      aria-label={lang === "en" ? "How it works" : "Cómo funciona"}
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
    </>
  )
}
