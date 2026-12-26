"use client"

import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import AddressBar from "./AddressBar"
import MusicBar, { type RadioHandle } from "./MusicBar"
import AsciiWorld from "./ascii/AsciiWorld"
import { SCENES, useScene } from "./ascii/scenes"
import Ascii3D from "./ascii3d/Ascii3D"
import { lookOf, type Look } from "./ascii3d/engine/avatars"
import { HALL_TO, KIND, SCENE_OF, levelOf, levelOfHall, nextDoorOf, type Entry } from "./ascii3d/maze"
import { SCENES_3D } from "./ascii3d/scenes"
import OsIcon, { type OsIconName } from "./OsIcon"
import PixelIcon from "./PixelIcon"
import { POWER_EVENT, setPower, setReady, usePowered } from "./power"
import SocialLinks from "./SocialLinks"
import ChatRoom, { ChatToggle } from "./ChatRoom"
import RadioGate from "./RadioGate"
import StaticBurst, { type StaticBurstHandle } from "./StaticBurst"
import { useSavedNick } from "./useSavedNick"
import { saveLook, useSavedLook } from "./useSavedLook"
import { FEAT_EVENT, FEATS, readVisited, unlockRoom, useVisited } from "./useVisited"
import { NOTES, readNote } from "./notes"
import { playHint } from "./ascii3d/parkour"
import { useRoomLoops } from "./sampler/shared"
import { account, pushProfile, pushRooms, startProfileSync } from "./profile"
import { HAS_SUPABASE } from "./supabase"
import WelcomeMail from "./WelcomeMail"
import Inmail, { InmailToggle } from "./Inmail"
import { FUEGOS, GIFTS, fuegosOpen, liveEvents, useMessages } from "./inmailData"
import StreamWindow from "./StreamWindow"
import { STREAM_SOUND_EVENT, closeStream } from "./ascii3d/stream"
import ConfirmLink from "./ConfirmLink"
import ControlsHelp from "./ControlsHelp"
import HallacaGame from "./HallacaGame"
import { DOMINO_CALL_EVENT, TORNEO_OPEN_EVENT } from "./domino/store"
import { VS_HERE_EVENT, vsHere } from "./arcade/vs"
// Los juegos del arcade se bajan recién al jugar uno
const DuelNotice = dynamic(() => import("./arcade/DuelNotice"), { ssr: false })
const ArcadeGame = dynamic(() => import("./arcade/ArcadeGame"), { ssr: false })
const DominoGame = dynamic(() => import("./domino/DominoGame"), { ssr: false })
const Torneo = dynamic(() => import("./domino/Torneo"), { ssr: false })
import { setLang, useLang } from "./lang"

// El sampler pesa (motor de audio y su interfaz): se baja recién al entrar al estudio
const Sampler = dynamic(() => import("./sampler/Sampler"), { ssr: false })
// El creador de avatares trae su propio motor para la vista previa: se baja recién al abrirlo
const AvatarCreator = dynamic(() => import("./AvatarCreator"), { ssr: false })
const HAS_ROOMS = !!process.env.NEXT_PUBLIC_ROOMS_URL

type Mode = "2d" | "3d"

// El ícono de cada lugar (en la barra de dirección y en el botón que lleva a él); los demás, una puerta
const PLACE_ICON: Record<string, OsIconName> = { isla: "island", cementerio: "grave" }
// Las salas públicas: siempre a un toque, desde cualquier lado (y conocidas desde el principio: FREE en useVisited)
const HUBS: { id: string; icon: OsIconName; es: string; en: string; title: string; titleEn: string }[] = [
  { id: "anfiteatro", icon: "tv", es: "eventos", en: "events", title: "ir al anfiteatro", titleEn: "go to the amphitheater" },
  { id: "bodegon", icon: "domino", es: "bodegón", en: "bodegón", title: "ir al bodegón", titleEn: "go to the bodegón" },
  { id: "arcade", icon: "joystick", es: "arcade", en: "arcade", title: "ir al arcade", titleEn: "go to the arcade" },
  { id: "obby", icon: "obby", es: "obby", en: "obby", title: "ir al obby", titleEn: "go to the obby" },
]

// La puerta del pasillo que lleva a un espacio 3D: por ella se vuelve al salir de él
const doorTo = (id: string): Entry => {
  const kind = Number(Object.keys(SCENE_OF).find((k) => SCENE_OF[Number(k)] === id) ?? KIND.isla)
  const level = levelOf(kind)
  return { level, door: nextDoorOf(level, kind) }
}

// El reloj de la bandeja. En el servidor y en el primer render no hay hora: cada visitante tiene la suya
const clockTime = () => new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })
const clockTick = (tick: () => void) => {
  const id = setInterval(tick, 5000)
  return () => clearInterval(id)
}
function Clock() {
  const time = useSyncExternalStore(clockTick, clockTime, () => "")
  return <time className="ts-inset flex h-7 min-w-[3.25rem] items-center justify-center px-1.5">{time}</time>
}

// Una sola experiencia: la radio y el chat siguen mientras se pasa de la isla 2D a los espacios 3D.
// "/" abre en 2D y "/3d" en 3D; el botón cambia de mundo sin recargar (solo cambia la dirección).
// Todo pasa adentro de tropi.OS: la página es la de un navegador viejo (título, botones, dirección y
// vínculos arriba; barra de estado abajo) y la radio vive en la barra de tareas.
export default function TropicalSadnessLanding({ initialMode = "2d" }: { initialMode?: Mode }) {
  const radioRef = useRef<RadioHandle>(null)
  const burstRef = useRef<StaticBurstHandle>(null)
  // El nombre se guarda en el dispositivo: quien vuelve entra directo al chat, sin la pantalla de entrada
  const saved = useSavedNick()
  const nick = saved ?? ""
  const tuned = useRef(false) // la radio ya arrancó con un gesto en esta visita
  const [mode, setMode] = useState<Mode>(initialMode)
  // Con el sistema apagado (antes de encender el monitor, o después de cerrarlo con la X) los dos
  // mundos quedan en pausa
  const powered = usePowered()
  const [chatOpen, setChatOpen] = useState(false)
  // El avatar: el guardado (con cuenta) o el que se armó sin cuenta, que dura solo esta visita. El de
  // prueba vale mientras el guardado no cambie (entrar a una cuenta trae el suyo, que gana)
  const savedLook = useSavedLook()
  const [tryLook, setTryLook] = useState<{ look: Look; over: Look | null } | null>(null)
  const look = tryLook && tryLook.over === savedLook ? tryLook.look : savedLook
  // "cuenta": abre en esa pestaña. "nuevo": la primera vez, recién elegido el nombre (el "listo" pasa por la cuenta)
  const [avatarOpen, setAvatarOpen] = useState<boolean | "cuenta" | "nuevo">(false)
  const closeAvatar = useCallback(() => setAvatarOpen(false), [])
  // La I (de inventario) abre y cierra el avatar, en las mismas condiciones que su botón (en la isla 2D también)
  const canAvatar = !!nick && HAS_ROOMS
  useEffect(() => {
    if (!canAvatar) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if ((e.key ?? "").toLowerCase() !== "i" || e.ctrlKey || e.metaKey || e.altKey || el.isContentEditable || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return
      setAvatarOpen((o) => !o)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [canAvatar])
  // El nick y el avatar guardados en la cuenta (Supabase) llegan a este dispositivo
  useEffect(() => startProfileSync(), [])
  // Los dos mundos quedan montados y el que no se ve, en pausa: pasar de uno a otro no rearma nada.
  // El 3D se prepara solo en segundo plano a los pocos segundos (contexto y shaders), así el primer
  // cambio tampoco se traba.
  const [has3d, setHas3d] = useState(initialMode === "3d")
  useEffect(() => {
    if (has3d) return
    const id = window.setTimeout(() => setHas3d(true), 2500)
    return () => clearTimeout(id)
  }, [has3d])
  const params = useSearchParams()
  const { scene, next, go } = useScene()

  // El 3D es un laberinto: se está en un lugar, y se vuelve al pasillo por la puerta por la que se entró
  const [place, setPlace] = useState(() => {
    const id = SCENES_3D.some((s) => s.id === params.get("escena")) ? params.get("escena")! : "pasillo"
    return { id, entry: undefined as Entry | undefined, visit: 0 }
  })
  // Si se llega directo a una escena (?escena=isla), se vuelve por la primera puerta de ese tipo
  const [origin, setOrigin] = useState<Entry>(() => doorTo(place.id))
  // Las salas son logros: se desbloquean al entrar por su puerta y quedan en el historial. Una que no
  // se descubrió no se abre por dirección (?escena=, la barra): se queda en el pasillo
  const visited = useVisited()
  const placeId = visited.includes(place.id) ? place.id : "pasillo"
  const scene3d = SCENES_3D.find((s) => s.id === placeId) ?? SCENES_3D[0]

  const travel = useCallback((id: string, entry?: Entry) => setPlace((p) => ({ id, entry, visit: p.visit + 1 })), [])
  // El aviso de la sala recién descubierta. A quien no tiene cuenta (guest) le ofrece crearla para no
  // perder sus salas: es el mejor momento para pedirla, y se puede seguir sin ella
  // Los diálogos clave van en el idioma elegido (lang.ts)
  const lang = useLang()
  const t = (es: string, en: string) => (lang === "en" ? en : es)
  const [helpAsk, setHelpAsk] = useState({ n: 0, mode: "" }) // cuántas veces se pidió el tutorial con el "?", y cuál fue el último
  const [found, setFound] = useState<{ name: string; guest: boolean; feat?: boolean; gift?: boolean } | null>(null)
  // Los logros especiales (bailar con alguien, compartir un loop) avisan igual que una sala
  useEffect(() => {
    const onFeat = (e: Event) => {
      const f = FEATS.find((x) => x.id === (e as CustomEvent<string>).detail)
      if (!f) return
      void account().then((a) => setFound({ name: lang === "en" ? f.en : f.es, guest: HAS_SUPABASE && !a, feat: true }))
      void pushRooms()
    }
    window.addEventListener(FEAT_EVENT, onFeat)
    return () => window.removeEventListener(FEAT_EVENT, onFeat)
  }, [lang])
  useEffect(() => {
    if (!found) return
    const id = window.setTimeout(() => setFound(null), found.guest ? 9000 : 4500)
    return () => clearTimeout(id)
  }, [found])
  const onEnter = useCallback(
    (kind: number, from: Entry) => {
      const toLevel = levelOfHall(kind)
      if (toLevel >= 0) {
        // Una puerta de pasillo lleva al nivel de su color: se aparece frente a la que vuelve al de antes
        travel("pasillo", { level: toLevel, door: nextDoorOf(toLevel, HALL_TO[from.level], from.door) })
      } else {
        setOrigin(from)
        const id = SCENE_OF[kind]
        if (unlockRoom(id)) {
          const sc = SCENES_3D.find((s) => s.id === id)
          const name = (lang === "en" ? sc?.en.name : sc?.name) ?? id
          void account().then((a) => setFound({ name, guest: HAS_SUPABASE && !a }))
          void pushRooms()
        }
        travel(id)
      }
    },
    [travel, lang],
  )
  const backToHall = useCallback(() => travel("pasillo", origin), [travel, origin])

  // El estudio: la radio se calla. El sampler se abre con el botón que aparece encima de él al acercarse
  // (camera.action de la escena). Con el panel abierto el 3D queda en pausa (no se ve y ahorra batería)
  const inStudio = mode === "3d" && placeId === "estudio"
  const helpMode = mode === "3d" && (placeId === "espectrograma" || placeId === "obby") ? placeId : mode // qué tutorial toca
  // En qué visita al estudio está abierto el panel (al salir y volver a entrar arranca cerrado)
  const [openVisit, setOpenVisit] = useState<number | null>(null)
  const samplerOpen = inStudio && openVisit === place.visit
  const setSamplerOpen = (open: boolean) => setOpenVisit(open ? place.visit : null)
  const openSampler = useCallback(() => setOpenVisit(place.visit), [place.visit])
  // La mesa de las hallacas de la navidad: igual, abierta solo en la visita en que se pidió
  const [hallacaVisit, setHallacaVisit] = useState<number | null>(null)
  const hallacaOpen = mode === "3d" && placeId === "navidad" && hallacaVisit === place.visit
  const openHallaca = useCallback(() => setHallacaVisit(place.visit), [place.visit])
  // El arcade y las mesas de dominó del bodegón: lo que se está jugando, en esa visita (con el juego abierto el 3D queda en pausa, como con el sampler)
  const [arcadeGame, setArcadeGame] = useState<{ id: string; visit: number } | null>(null)
  const playing = mode === "3d" && (placeId === "arcade" || placeId === "bodegon") && arcadeGame?.visit === place.visit ? arcadeGame.id : null
  // Su cruce del torneo de dominó ya tiene mesa (el servidor lo sentó): se abre esa mesa. Al terminar, la pizarra
  useEffect(() => {
    const on = (e: Event) => setArcadeGame({ id: `domino${(e as CustomEvent<number>).detail}`, visit: place.visit })
    const wait = () => setArcadeGame({ id: "torneo", visit: place.visit })
    window.addEventListener(DOMINO_CALL_EVENT, on)
    window.addEventListener(TORNEO_OPEN_EVENT, wait)
    return () => {
      window.removeEventListener(DOMINO_CALL_EVENT, on)
      window.removeEventListener(TORNEO_OPEN_EVENT, wait)
    }
  }, [place.visit])
  // Alguien busca rival en ladrillos (DuelNotice): al arcade, y la máquina se abre cuando el servidor ya lo tiene a uno ahí (con
  // un juego abierto el 3D está en pausa y no se lo diría)
  const [duelVisit, setDuelVisit] = useState<number | null>(null)
  const goDuel = () => {
    const there = placeId === "arcade"
    if (there && vsHere()) return setArcadeGame({ id: "ladrillos", visit: place.visit })
    setDuelVisit(place.visit + (there ? 0 : 1))
    if (there) return
    setOrigin(doorTo("arcade"))
    travel("arcade")
  }
  useEffect(() => {
    if (duelVisit !== place.visit) return
    const on = () => {
      setArcadeGame({ id: "ladrillos", visit: place.visit })
      setDuelVisit(null)
    }
    window.addEventListener(VS_HERE_EVENT, on)
    return () => window.removeEventListener(VS_HERE_EVENT, on)
  }, [duelVisit, place.visit])
  // El stream del anfiteatro en grande y con sonido (la radio se calla mientras). Se abre en el anfiteatro y viaja
  // contigo: sigue abierta en las otras salas y en el 2D hasta que la cierras
  const [streamOpen, setStreamOpen] = useState(false)
  const openStreamWin = useCallback(() => setStreamOpen(true), [])
  // Mientras el stream se oye (en la sala o en su ventana) la radio se calla; sin vivo, la radio sigue
  const [streamSound, setStreamSound] = useState(false)
  useEffect(() => {
    const on = (e: Event) => setStreamSound((e as CustomEvent<boolean>).detail)
    window.addEventListener(STREAM_SOUND_EVENT, on)
    return () => window.removeEventListener(STREAM_SOUND_EVENT, on)
  }, [])
  // Fuera del anfiteatro y sin su ventana el stream se suelta: con "atrás" o apagando, la escena 3D se pausa y ya no lo cierra ella
  const keepStream = powered && ((mode === "3d" && placeId === "anfiteatro") || streamOpen)
  useEffect(() => {
    if (!keepStream) closeStream()
  }, [keepStream])
  // La hallaca que te llevas, en la mano del avatar: con cuenta se guarda; sin cuenta dura esta visita (como el avatar)
  const [inboxOpen, setInboxOpen] = useState(false)
  const equipHallaca = () => equip({ hand: 1 })
  const equip = (part: Partial<Look>) => {
    const next = { ...(look ?? lookOf(nick || "anon")), ...part }
    void account().then((a) => {
      if (a) {
        saveLook(next)
        void pushProfile()
      } else setTryLook({ look: next, over: savedLook })
    })
  }
  // Los regalos de un evento llegan solos a quien está en el anfiteatro mientras pasa (inmailData.ts: event)
  const equipRef = useRef(equip)
  useEffect(() => {
    equipRef.current = equip
  })
  const inAmphi = powered && mode === "3d" && placeId === "anfiteatro"
  useEffect(() => {
    if (!inAmphi) return
    const give = () => {
      for (const m of liveEvents()) {
        const gifts = (m.gift ?? []).filter((g) => !readVisited().includes(g))
        if (!gifts.length) continue
        gifts.forEach((g) => unlockRoom(g))
        void pushRooms()
        equipRef.current(Object.fromEntries(gifts.map((g) => [GIFTS[g].part, GIFTS[g].index])))
        void account().then((a) => setFound({ name: lang === "en" ? m.event!.got.en : m.event!.got.es, guest: HAS_SUPABASE && !a, gift: true }))
      }
    }
    give()
    const id = window.setInterval(give, 15000) // si se entra antes de la hora, llegan al empezar
    return () => clearInterval(id)
  }, [inAmphi, lang])
  // Los fuegos artificiales de la navidad: a todos, estén donde estén; a quien ya está conectado, justo a las 00:00
  useEffect(() => {
    if (!powered || !nick) return
    const give = () => {
      if (!fuegosOpen() || !unlockRoom(FUEGOS)) return
      void pushRooms()
      void account().then((a) => setFound({ name: lang === "en" ? "fireworks" : "fuegos artificiales", guest: HAS_SUPABASE && !a, gift: true }))
    }
    give()
    const id = window.setInterval(give, 1000)
    return () => clearInterval(id)
  }, [powered, nick, lang])
  const mails = useMessages().length
  // En el estudio suena un ambiente analógico leve (soplido de cinta y zumbido). Al salir, el sampler se
  // para y se apaga el ambiente (lo armado queda guardado para cuando se vuelva)
  // Con el sistema apagado el ambiente también calla
  const studioLive = inStudio && powered
  const visitedStudio = useRef(false)
  useEffect(() => {
    if (studioLive) {
      visitedStudio.current = true
      let live = true
      void import("./sampler/engine").then((m) => live && m.getSampler().ambience(true))
      return () => void (live = false)
    }
    if (visitedStudio.current) void import("./sampler/engine").then((m) => m.sleepSampler())
  }, [studioLive])
  // Los parlantes del estudio: el loop que alguien puso suena para todos los que están en la sala
  const roomLoops = useRoomLoops()
  const onAir = studioLive && roomLoops.playing ? (roomLoops.loops.find((l) => l.key === roomLoops.playing?.key)?.loop ?? null) : null
  useEffect(() => {
    if (!visitedStudio.current) return
    void import("./sampler/engine").then((m) => m.getSampler().speakers(onAir))
  }, [onAir])
  // Mientras se usa el sampler, el ambiente baja casi a nada; al cerrar el panel vuelve
  useEffect(() => {
    if (!visitedStudio.current && !samplerOpen) return
    void import("./sampler/engine").then((m) => m.getSampler().setAmbienceLevel(samplerOpen ? 0.06 : 1))
  }, [samplerOpen])

  const switchMode = () => {
    const to: Mode = mode === "2d" ? "3d" : "2d"
    if (to === "3d") setHas3d(true)
    burstRef.current?.play(() => {
      setMode(to)
      window.history.replaceState(null, "", to === "3d" ? "/3d" : "/")
    })
  }

  // La barra de dirección: se escribe a dónde ir. tropi://isla es el escenario 2D; tropi://3d/<espacio>, los espacios 3D (tropi://3d solo lleva al pasillo). El "tropi://" se puede
  // omitir. Si la dirección no existe, lo dice una ventana de error (lost)
  // locked: la sala existe pero todavía no se descubrió (no está en el historial)
  const [lost, setLost] = useState<{ text: string; locked: boolean } | null>(null)
  // La nota escondida que se está leyendo (notes.ts): al abrirla queda en el diario
  const [reading, setReading] = useState<string | null>(null)
  const onNote = useCallback((id: string) => {
    setReading(id)
    if (readNote(id, readVisited())) void pushRooms()
  }, [])
  const goTo = (typed: string) => {
    const path = typed.trim().toLowerCase().replace(/^tropi:\/*/, "").replace(/^\/+|\/+$/g, "")
    if (!path) return
    const in3d = path === "3d" || path.startsWith("3d/")
    const id = in3d ? path.slice(3) || "pasillo" : path
    const scene2d = in3d ? undefined : SCENES.find((s) => s.id === id)
    if (scene2d) {
      if (mode === "2d") go(scene2d)
      else
        burstRef.current?.play(() => {
          go(scene2d)
          setMode("2d")
          window.history.replaceState(null, "", "/")
        })
    } else if (!SCENES_3D.some((s) => s.id === id) || !readVisited().includes(id)) {
      setLost({ text: typed.trim().slice(0, 48), locked: SCENES_3D.some((s) => s.id === id) })
    } else {
      setOrigin(doorTo(id))
      if (mode === "3d") travel(id)
      else {
        setHas3d(true)
        burstRef.current?.play(() => {
          travel(id)
          setMode("3d")
          window.history.replaceState(null, "", "/3d")
        })
      }
    }
  }

  // La entrada del 2D: la tele de la isla lleva a la cripta, los espacios 3D (se aparece en el pasillo,
  // frente a la puerta del cementerio que se cierra detrás)
  const onPortal = useCallback(
    (from: string) => {
      if (from === "isla") {
        setHas3d(true)
        const entry = doorTo("cementerio")
        setOrigin(entry)
        burstRef.current?.play(() => {
          travel("pasillo", entry)
          setMode("3d")
          window.history.replaceState(null, "", "/3d")
        })
      }
    },
    [travel],
  )

  // El navegador solo deja sonar audio después de un gesto: si ya hay nombre guardado, la radio
  // arranca con el primer toque, click o tecla en cualquier parte de la página
  useEffect(() => {
    if (!saved || tuned.current) return
    const start = () => {
      tuned.current = true
      radioRef.current?.connect()
      off()
    }
    const events = ["pointerup", "touchend", "keydown"] as const
    const off = () => events.forEach((e) => window.removeEventListener(e, start))
    events.forEach((e) => window.addEventListener(e, start))
    return off
  }, [saved])

  // Al apagar el sistema la radio se corta; al encenderlo se conecta sola, también para quien llega por primera vez:
  // la ventana de entrada aparece con la radio ya sonando (el aviso llega dentro del mismo gesto, así el navegador la deja sonar)
  useEffect(() => {
    const onPower = (e: Event) => {
      if ((e as CustomEvent).detail !== true) radioRef.current?.disconnect()
      else {
        tuned.current = true
        radioRef.current?.connect()
      }
    }
    window.addEventListener(POWER_EVENT, onPower)
    return () => window.removeEventListener(POWER_EVENT, onPower)
  }, [])

  // Ya se sabe si hay nombre y el aviso de encendido tiene quién lo escuche: se puede encender
  useEffect(() => {
    if (saved !== null) setReady()
  }, [saved])

  // Quien llega por primera vez arma su avatar y su cuenta apenas elige el nombre (quien entró con su cuenta ya los tiene)
  const gateSeen = useRef(false)
  useEffect(() => {
    if (saved === "") gateSeen.current = true
    else if (saved && gateSeen.current && HAS_ROOMS) {
      gateSeen.current = false
      void account().then((a) => !a && setAvatarOpen("nuevo"))
    }
  }, [saved])


  // Dónde se está, para el título, la dirección y la barra de estado
  const here = mode === "2d" ? scene : scene3d
  const address = mode === "2d" ? `tropi://${scene.id}` : `tropi://3d/${scene3d.id}`

  return (
    <main className="ts-cursor relative flex h-dvh w-full flex-col overflow-hidden bg-black">
      {/* El navegador: una ventana maximizada. En pantallas bajas se queda solo con botones y dirección */}
      <div className="ts-win flex min-h-0 flex-1 flex-col">
        <header className="ts-os shrink-0">
          <div className="ts-win-title ts-bold short:hidden">
            <OsIcon name="globe" />
            <p className="min-w-0 flex-1 truncate">Tropical Sadness 革命 - {here.label}</p>
            {/* Minimizar y maximizar son de adorno; cerrar la ventana apaga el sistema */}
            <span aria-hidden="true" className="flex">
              <span className="ts-win-ctl">
                <PixelIcon name="min" className="h-2 w-2" />
              </span>
              <span className="ts-win-ctl">
                <PixelIcon name="max" className="h-2 w-2" />
              </span>
            </span>
            <button
              type="button"
              onClick={() => setPower(false)}
              aria-label="Apagar tropi.OS"
              title="apagar"
              className="ts-win-ctl -ml-1"
            >
              <PixelIcon name="close" className="h-2 w-2" />
            </button>
          </div>

          {/* Al 3D se entra por la tele de la isla (lleva a la cripta); desde el 3D, "atrás" vuelve */}
          <div className="flex items-center gap-1 py-[3px]">
            <button
              type="button"
              onClick={switchMode}
              disabled={mode === "2d"}
              aria-label="Volver a la isla 2D"
              title="volver a la isla 2D"
              className="ts-px-btn h-7 gap-1.5 px-1.5"
            >
              <OsIcon name="back" />
              <span className="hidden sm:inline">atrás</span>
            </button>
            {mode === "2d" && next !== scene && (
              <button type="button" onClick={() => go(next)} aria-label={`Ir a ${next.label}`} className="ts-px-btn h-7 gap-1.5 px-1.5">
                <OsIcon name={PLACE_ICON[next.id] ?? "door"} />
                {next.name}
              </button>
            )}
            {/* Solo con el servidor de salas conectado: sin él nadie más vería el avatar */}
            {canAvatar && (
              <button type="button" data-tour="avatar" onClick={() => setAvatarOpen(true)} aria-haspopup="dialog" aria-keyshortcuts="I" title="avatar (I)" className="ts-px-btn h-7 gap-1.5 px-1.5">
                <OsIcon name="avatar" />
                avatar
              </button>
            )}
            {/* Las salas públicas (HUBS). En pantallas angostas, solo el ícono: los nombres no caben junto a la dirección */}
            {HUBS.map((h) =>
              placeId !== h.id || mode !== "3d" ? (
                <button key={h.id} type="button" onClick={() => goTo(`tropi://3d/${h.id}`)} title={t(h.title, h.titleEn)} aria-label={t(h.title, h.titleEn)} className="ts-px-btn h-7 gap-1.5 px-1.5">
                  <OsIcon name={h.icon} />
                  <span className="hidden md:inline">{t(h.es, h.en)}</span>
                </button>
              ) : null,
            )}
            <AddressBar
              address={address}
              icon={PLACE_ICON[here.id] ?? "door"}
              onGo={goTo}
              history={SCENES_3D.map((s) => (visited.includes(s.id) ? `tropi://3d/${s.id}` : null))}
              feats={FEATS.map((f) => ({ name: lang === "en" ? f.en : f.es, done: visited.includes(f.id) }))}
            />
          </div>

          <SocialLinks className="pb-[3px] short:hidden" />
        </header>

        {/* La página: los dos mundos, el logo y la ventana del chat */}
        <div className="ts-well min-h-0 flex-1">
          <div className="relative h-full w-full overflow-hidden bg-black text-white">
            <div className={mode === "2d" ? "absolute inset-0" : "hidden"}>
              <AsciiWorld scene={scene} active={powered && mode === "2d" && !avatarOpen} onPortal={onPortal} />
            </div>
            {has3d && (
              <div className={mode === "3d" ? "absolute inset-0" : "hidden"}>
                <Ascii3D
                  active={powered && mode === "3d" && !samplerOpen && !avatarOpen && !playing}
                  keepRoom={samplerOpen || !!playing}
                  nick={nick}
                  look={look}
                  scene={scene3d}
                  entry={place.entry}
                  visit={place.visit}
                  onEnter={onEnter}
                  onLeave={backToHall}
                  onAction={
                    placeId === "navidad"
                      ? openHallaca
                      : placeId === "anfiteatro"
                        ? openStreamWin
                        : placeId === "arcade"
                          ? (id) => id && setArcadeGame({ id, visit: place.visit })
                          : placeId === "bodegon"
                            ? (id) => (id === "cerveza" ? equip({ hand: 6 }) : id && setArcadeGame({ id, visit: place.visit })) // de la cava, una fría a la mano
                          : placeId === "espectrograma"
                            ? () => playHint()
                          : openSampler
                  }
                  onNote={onNote}
                  preload={SCENES_3D}
                  // Al centro solo con mouse: un celular acostado también pasa de sm, y el joystick quedaba encima del personaje
                  controlsClassName="bottom-3 left-3 items-start sm:pointer-fine:inset-x-0 sm:pointer-fine:bottom-4 sm:pointer-fine:items-center"
                />
              </div>
            )}

            {/* El logo, chico en la esquina como el de un canal de tele: así no tapa la escena */}
            <section className="pointer-events-none absolute right-2 top-2 z-10 sm:right-3 sm:top-3">
              <h1 className="sr-only">Tropical Sadness</h1>
              <img
                src="/logo-trim.webp"
                alt="Tropical Sadness 革命"
                width={634}
                height={701}
                className="logo-float h-auto w-11 select-none sm:w-14"
                draggable={false}
              />
            </section>

            {/* El vidrio de la pantalla: las líneas de barrido pasan sobre los dos mundos y el logo, y
                quedan debajo de los controles y las ventanas (z-20 en adelante) */}
            <div aria-hidden="true" className="ascii-scanlines pointer-events-none absolute inset-0 z-[15]" />

            {nick && <ChatRoom nick={nick} open={chatOpen} onOpenChange={setChatOpen} />}

            {/* (key: si llega un mensaje con la página abierta, se abre en ese) */}
            {/* El regalo del inmail se pone al reclamarlo (con cuenta queda guardado, sin cuenta dura la visita) */}
            <Inmail key={mails} open={inboxOpen} onOpenChange={setInboxOpen} nick={nick} onGift={equip} />

            {powered && streamOpen && <StreamWindow onClose={() => setStreamOpen(false)} />}
            {playing === "torneo" ? (
              <Torneo nick={nick} onTable={(k) => setArcadeGame({ id: `domino${k}`, visit: place.visit })} onClose={() => setArcadeGame(null)} />
            ) : playing?.startsWith("domino") ? (
              <DominoGame table={Number(playing.slice(6))} onClose={() => setArcadeGame(null)} />
            ) : (
              playing && <ArcadeGame game={playing} onClose={() => setArcadeGame(null)} />
            )}
            {hallacaOpen && nick && <HallacaGame nick={nick} holding={look?.hand === 1} onEquip={equipHallaca} onClose={() => setHallacaVisit(null)} />}
            {/* La primera vez en la isla y la primera en el 3D, ya con nombre y el sistema encendido: cómo funciona cada uno */}
            {/* El "?" lo vuelve a abrir (cada pedido lo monta de nuevo, desde la primera página) */}
            {powered && nick && !samplerOpen && (
              <>
                {/* El espectrograma y el obby tienen el suyo (ahí se juega distinto): sale la primera vez que se entra a la sala */}
                <ControlsHelp key={`${helpMode}${helpAsk.n}`} mode={helpMode} again={helpAsk.mode === helpMode} nick={nick} total={SCENES_3D.length - 1} avatar={HAS_ROOMS} />
                <button
                  type="button"
                  onClick={() => setHelpAsk((h) => ({ n: h.n + 1, mode: helpMode }))}
                  aria-label={t("Cómo funciona", "How it works")}
                  title={t("Cómo funciona", "How it works")}
                  className="ts-px-btn ts-bold absolute left-2 top-2 z-20 h-7 w-7 sm:left-3 sm:top-3"
                >
                  ?
                </button>
              </>
            )}

            {mode === "3d" && nick && !playing && !samplerOpen && !hallacaOpen && !avatarOpen && !found && duelVisit !== place.visit && <DuelNotice onGo={goDuel} />}
            {found && (
              <div role="status" className="ts-win ts-win--float ts-os pointer-events-none absolute left-1/2 top-2 z-30 -translate-x-1/2 px-2 py-1.5 text-center">
                <p className="ts-bold">
                  {found.gift ? t("regalo del evento", "event gift") : found.feat ? t("logro especial", "special achievement") : t("¡nuevo cromo!", "new card!")}: {found.name}
                </p>
                {!found.feat && !found.gift && (
                  <p>
                    {t("llevas", "you have")} {SCENES_3D.filter((s) => visited.includes(s.id)).length}/{SCENES_3D.length} ·{" "}
                    {t("míralos en tu avatar > logros", "see them in your avatar > achievements")}
                  </p>
                )}
                {found.guest && nick && (
                  <>
                    <p className="mt-1">{t("crea tu cuenta para no perder tus salas ni tu avatar.", "create your account so you don't lose your rooms or your avatar.")}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setFound(null)
                        setAvatarOpen("cuenta")
                      }}
                      className="ts-px-btn ts-px-btn--primary pointer-events-auto mt-1.5 h-7 px-3"
                    >
                      {t("guardar mis salas", "save my rooms")}
                    </button>
                  </>
                )}
              </div>
            )}

            {lost !== null && (
              <div
                role="alertdialog"
                aria-labelledby="ts-lost-title"
                aria-describedby="ts-lost-text"
                onKeyDown={(e) => e.key === "Escape" && setLost(null)}
                className="ts-win ts-win--float ts-os absolute left-1/2 top-1/2 z-40 w-[min(23rem,calc(100%-1rem))] -translate-x-1/2 -translate-y-1/2"
              >
                <div className="ts-win-title ts-bold">
                  <OsIcon name="globe" />
                  <p id="ts-lost-title" className="min-w-0 flex-1 truncate">
                    {lost.locked ? t("sala sin descubrir", "undiscovered room") : t("dirección no encontrada", "address not found")}
                  </p>
                  <button type="button" onClick={() => setLost(null)} aria-label="Cerrar" className="ts-win-ctl">
                    <PixelIcon name="close" className="h-2 w-2" />
                  </button>
                </div>
                <div className="flex gap-3 px-2 pb-2 pt-3">
                  <OsIcon name="error" className="h-8 w-8" />
                  <div className="min-w-0 flex-1">
                    <p id="ts-lost-text" className="break-words leading-tight">
                      {lost.locked
                        ? t(
                            `«${lost.text}» todavía no está en tus logros. encuéntrala detrás de alguna puerta del pasillo y quedará guardada para volver.`,
                            `«${lost.text}» isn't in your achievements yet. find it behind one of the hallway doors and it'll be saved so you can come back.`,
                          )
                        : t(
                            `no existe «${lost.text}». revisa cómo está escrita, o prueba con tropi://isla o tropi://3d/pasillo.`,
                            `«${lost.text}» doesn't exist. check the spelling, or try tropi://isla or tropi://3d/pasillo.`,
                          )}
                    </p>
                    <div className="mt-3 flex justify-end">
                      <button type="button" autoFocus onClick={() => setLost(null)} className="ts-px-btn h-7 min-w-24 px-3">
                        {t("aceptar", "ok")}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {reading && NOTES[reading] && (
              <div
                role="dialog"
                aria-labelledby="ts-note-title"
                onKeyDown={(e) => e.key === "Escape" && setReading(null)}
                className="ts-win ts-win--float ts-os absolute left-1/2 top-1/2 z-40 w-[min(26rem,calc(100%-1rem))] -translate-x-1/2 -translate-y-1/2"
              >
                <div className="ts-win-title ts-bold">
                  <OsIcon name="mail" />
                  <p id="ts-note-title" className="min-w-0 flex-1 truncate">
                    {t("una nota", "a note")} · {lang === "en" ? SCENES_3D.find((s) => s.id === reading)?.en.name : SCENES_3D.find((s) => s.id === reading)?.name}
                  </p>
                  <button type="button" onClick={() => setReading(null)} aria-label="Cerrar" className="ts-win-ctl">
                    <PixelIcon name="close" className="h-2 w-2" />
                  </button>
                </div>
                <div className="px-3 pb-3 pt-3">
                  <p className="ts-well bg-black px-3 py-2 leading-snug text-[#ececec]">{lang === "en" ? NOTES[reading].en : NOTES[reading].es}</p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] opacity-70">{t("guardada en tu diario (I)", "saved in your journal (I)")}</span>
                    <button type="button" autoFocus onClick={() => setReading(null)} className="ts-px-btn h-7 min-w-24 px-3">
                      {t("cerrar", "close")}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* La barra de tareas: la radio a la izquierda; el chat y la hora a la derecha */}
      <div className="ts-taskbar ts-os">
        {/* La radio se calla en el estudio, con el stream y en el espectrograma (ahí el sonido base es el dron de la sala) */}
        <MusicBar ref={radioRef} silenced={inStudio || streamSound || (mode === "3d" && placeId === "espectrograma")} />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {nick && <InmailToggle open={inboxOpen} onClick={() => setInboxOpen((o) => !o)} />}
          {nick && <ChatToggle open={chatOpen} onClick={() => setChatOpen((o) => !o)} />}
          {/* El idioma de los diálogos: español o inglés */}
          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "es" : "en")}
            data-tour="idioma"
            aria-label={t("Cambiar a inglés", "Switch to Spanish")}
            title={t("Cambiar a inglés", "Switch to Spanish")}
            className="ts-px-btn h-7 px-1.5"
          >
            {lang === "en" ? "ES" : "EN"}
          </button>
          <Clock />
        </div>
      </div>

      {inStudio && samplerOpen && <Sampler nick={nick} onMinimize={() => setSamplerOpen(false)} onLeave={backToHall} />}

      {avatarOpen && nick && (
        <AvatarCreator
          nick={nick}
          initial={look}
          toAccount={avatarOpen === "cuenta"}
          onboarding={avatarOpen === "nuevo"}
          onClose={closeAvatar}
          onTry={(l) => setTryLook({ look: l, over: savedLook })}
          onSave={(l) => {
            setTryLook(null)
            saveLook(l)
            pushProfile()
          }}
        />
      )}

      <WelcomeMail nick={nick} look={savedLook} />
      <ConfirmLink />

      {saved === "" && (
        <RadioGate
          onLogin={() => {
            // Igual que al conectar: la radio arranca dentro del click de "entrar"
            tuned.current = true
            radioRef.current?.connect()
          }}
        />
      )}

      <StaticBurst ref={burstRef} />
    </main>
  )
}
