"use client"

// Motor ASCII en 3D: la GPU dibuja la escena con raymarching a una imagen chiquita
// (un píxel por celda) y cada píxel se vuelve un carácter: la luz elige qué tan lleno es,
// los bordes de profundidad eligen la dirección del trazo.
//
// Las piezas del motor están en engine/: shader (armar y compilar), camera (dónde está, qué mira y
// la foto en ASCII), ascii (la película que revela la foto en caracteres) y lighting (luces
// dinámicas). Este componente las junta con el juego: el laberinto, el susto y las transiciones.
//
// El zoom es un "dolly zoom": alejado, el lente es casi plano y todo se ve 2D; al acercarse el
// lente se abre, aparece la profundidad, y al final la cámara entra en el espacio.

import { useEffect, useImperativeHandle, useRef, useState, type PointerEvent as ReactPointerEvent, type Ref } from "react"
import { clamp, hash, rgb } from "../ascii/math"
import PixelIcon, { type PixelIconName } from "../PixelIcon"
import { createLiveSky } from "./live"
import { AsciiFilm, type Quality } from "./engine/ascii"
import { Camera, dolly, sub, type V3 } from "./engine/camera"
import type { CellRect } from "./engine/edges"
import { LightRig } from "./engine/lighting"
import { lookOf, poseDrop, MAX_AVATARS, STRIDE, uploadAvatars, withAvatars, type Avatar, type Look } from "./engine/avatars"
import { createBots, stepBots } from "./bots"
import { SAY_EVENT, SAY_MAX, drawBubble, drawNick, sayAlpha, sayLife, type Said } from "./bubbles"
import { createRoomLink } from "./net"
import { PLAY_LOOP_EVENT, SHARE_LOOP_EVENT, type Loop } from "../sampler/shared"
import { HALLACA_EVENT, HALLACA_MAKE_EVENT, readVisited, unlockFeat, useVisited } from "../useVisited"
import { FUEGOS } from "../inmailData"
import { FUEGOS_MAX, FUEGO_MS, LIFE_MS, RISE_MS, newFuego, sparksOf, type Fuego } from "./fuegos"
import { DOMINO_SEND_EVENT, dominoSeat, type DomSend } from "../domino/store"
import { useLang } from "../lang"
import { createShaderCache, fullscreenTriangle } from "./engine/shader"
import { FALL_Y, courseCodes, fellParkour, parkourCourse, landParkour, nextShape, parkourLit, parkourShape, playHint, resetParkour, setVoice } from "./parkour"
import Espectrograma, { ShapeButton } from "./Espectrograma"
import ObbyLevel from "./ObbyLevel"
import { enterObby, obbyBg, obbyBody, obbyCourse, obbyFalls, obbyLevel, obbyPhase, playObby } from "./obby"
import { BUFFER_MS, newBody, stepBody } from "./engine/physics"
import { AVATAR_PASS, buildAvatarShader, buildShader } from "./world"
import { DOOR_GAP, DOORS, HALL_TO, kindAt, LABEL_OF, SCENE_OF, sideOf, type Entry } from "./maze"
import { SCENES_3D } from "./scenes"
import { closeStream, streamFrame, streamLive } from "./stream"
import { createSfx } from "./sfx"
import type { Scene3D } from "./scenes"
import { NOTE_NEAR, NOTES } from "../notes"

const NOTE_SEE = 14 // desde cuántos metros se ve la marca de la nota en el piso
const RUNES = "/\\|-=+<>^~:;" // las letras de la inscripción

const FPS = 30 // cuadros por segundo base (las cuentas por cuadro están pensadas a este ritmo)
const FPS_HI = 60 // en la compu, si la escena va holgada, se dibuja al doble para que el movimiento sea más fluido
// Con la cámara quieta la sala se vuelve a calcular cada tanto (ms) en vez de en cada cuadro: los avatares
// siguen a todo ritmo y lo que se mueve en la sala va a 10 por segundo (Camera.shoot). Apagado: los
// delfines, las ballenas, el agua y las camionetas se veían a saltos. Solo se prende con ?quieta=1
const HOLD_MS = 100
// Los cuadros llegan tarde si entre uno y otro pasa más de esto. Con la CPU sobrada, la que no llega es la GPU,
// que no se puede medir: se prueba bajar la calidad y, si no ayuda, se deshace. vsync: cada cuántos ms refresca
// la pantalla. Se dibuja en el primer refresco que pasa de 30 ms: a 60 Hz cada 33 ms, pero a 75 Hz (o 50, o 100)
// cada 40. Con un límite fijo de 37 ms esas pantallas iban "tarde" siempre y la letra quedaba agrandada
const lateMs = (vsync: number) => Math.ceil((1000 / FPS - 3) / vsync) * vsync * 1.12
// La calidad a la que llegó cada sala en este dispositivo: la próxima vez arranca ahí en vez de probar de
// nuevo. Vale una semana (después se le da otra oportunidad a lo que no alcanzó) y para una ventana de
// tamaño parecido (girar el teléfono cambia cuánto cuesta)
const QUALITY_KEY = "ts-calidad2" // 2: lo guardado antes pudo quedar con la letra agrandada por el límite fijo (ver lateMs)
const QUALITY_MS = 7 * 864e5
type SavedQuality = { q: Quality; noLate: boolean; area: number; at: number }
const readQualities = (): Record<string, SavedQuality> => {
  try {
    const v = JSON.parse(localStorage.getItem(QUALITY_KEY) ?? "{}")
    return v && typeof v === "object" ? v : {}
  } catch {
    return {}
  }
}
// Cuánto avanza al caminar cada empujón (metros por unidad de rueda): 6 se sentía como correr, 3.2 muy lento
const STEP_M = 4.5
const ZOOM_MAX = 1.8 // de 1 a 1.8 la cámara ya no abre el lente: avanza hacia adentro
// Con el zoom al mínimo el lente es casi ortográfico (5°); al máximo, gran angular
const LENS = { fovFlat: 5, fovWide: 80, zoomMax: ZOOM_MAX }
const OUT_MS = 550 // al irse: la cámara se mete de golpe y todo se vuelve estática
const IN_MS = 1000 // al llegar: la estática se disuelve y el lente se abre desde plano
const ENTRY_ZOOM = 0.35
// El servidor de salas en vivo (server/rooms). Sin él, los avatares son solo los bots de prueba
const ROOMS_URL = process.env.NEXT_PUBLIC_ROOMS_URL
const THIRD_BACK = 2.4 // tercera persona: a cuántos metros orbita la cámara
const THIRD_AIM = 1.2 // y a qué altura del avatar mira (el pecho)
const THIRD_TILT = 0.25 // cuánto más desde arriba mira que en primera persona
const ROAM_SPEED = 1.8 // metros por segundo como mucho en los planos redondos (más rápido, el ASCII se rompe)
const ROAM_QUEUE = 0.9 // metros que se pueden acumular empujando (al soltar se frena enseguida)
const PARKOUR_QUEUE = 0.3 // en el parkour, menos: al soltar la cruceta de la pantalla te paras casi en seco
const KEY_TURN = 440 // en el parkour, las flechas de costado giran la cámara parejo mientras se aprietan (px de arrastre por segundo)
const MOVE_KEYS = ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"]
const SLIDE_TURNS = [0.35, -0.35, 0.7, -0.7, 1.05, -1.05] // giros del paso (radianes) para resbalar por un borde
const RUN_X = 2 // corriendo se va al doble
const CROUCH_X = 0.5 // agachado, a la mitad
const JUMP_H = 0.7 // el salto (espacio): cuánto sube, en metros
const JUMP_MS = 650 // y cuánto dura en el aire
const CHAIR_Y = 0.3 // sentado en una silla del bodegón: cuánto más arriba que sentado en el piso


type GL = WebGLRenderingContext

// La puerta que se tiene al lado en el pasillo (para mostrar "entrar")
export type NearDoor = { door: number; kind: number }
export type Ascii3DHandle = { open: () => void }

type Props = {
  scene: Scene3D
  controlsClassName?: string // dónde van los controles de zoom (para no chocar con la radio)
  preload?: Scene3D[] // escenas que se preparan de antemano, así el cambio no se traba
  // Laberinto: dónde se aparece al entrar al pasillo, y un número que cambia en cada viaje
  // (de un pasillo a otro la escena es la misma, así que el número es lo que avisa que hay que viajar)
  entry?: Entry
  visit?: number
  onNear?: (door: NearDoor | null) => void
  onEnter?: (kind: number, from: Entry) => void // se cruzó una puerta del pasillo
  onLeave?: () => void // se llegó al final de una escena que sale (la puerta de arriba de la escalera)
  onAction?: (machine?: string) => void // se tocó el botón de la cosa que se usa en la escena (camera.action, o el id de camera.machines)
  onNote?: (scene: string) => void // se leyó la nota escondida de la sala (notes.ts)
  nick?: string // con qué nombre se entra a las salas en vivo (sin nick no se conecta)
  look?: Look | null // el avatar que se armó (sin él, los demás ven uno al azar según el nick)
  // false = montado pero en pausa (mientras se ve el 2D): no dibuja, solo termina de preparar shaders
  active?: boolean
  // En pausa pero sin soltar el lugar en la sala (el sampler abierto en el estudio: los demás siguen
  // viendo a uno junto a la mesa, y los loops compartidos siguen llegando)
  keepRoom?: boolean
  ref?: Ref<Ascii3DHandle>
}

const OPEN_MS = 1300 // la puerta se abre, la cámara gira y entra
const CLOSE_MS = 1500 // al llegar: se ve la puerta cerrándose y la cámara vuelve a mirar el pasillo
const NEAR_M = 1.8 // a cuántos metros de una puerta se la puede abrir
const EXIT_NEAR = 3.2 // a cuántos metros de la puerta de salida aparece "volver al pasillo"
const PASS_M = 1.6 // cuánto hay que seguir empujando para pasar de largo una puerta con luz

const SCARE_GRAB = 0.6 // metros que te jala hacia el demonio
const SCARE_SHOVE = 2 // metros que después te avienta para atrás (desde donde te jaló)

// Cruceta (compu): cuánto se mueve y gira cada 40 ms con la flecha apretada
// (0.05 de avance son 30 cm caminando: unos 7 m/s; 12 px de giro, unos 1.5 rad/s)
const DPAD_MOVE = 0.03
const DPAD_TURN = 12
// Joystick (celular): a fondo, cuánto avanza y gira por segundo
// (el doble de avance que la cruceta, que en el celular se sentía muy lento; 300 px de giro, unos 1.5 rad/s)
const PAD_MOVE = 1.5
const PAD_TURN = 300

const HOLD_MAX = 2500

// Que los sustos sean esporádicos: [mínimo, + al azar hasta], en ms (susto) o segundos (aparición)
const SCARE_FIRST = [50000, 50000] // el primer susto, después de llegar al pasillo
const SCARE_GAP = [150000, 100000] // entre un susto y el siguiente
const SCARE_ODDS = 1 / 130 // ya habilitado, la chance por segundo de que se corten las luces
const SCARE_TURN = 0.5 // ya habilitado, la chance de que esté atrás al darse la vuelta
const APP_FIRST = [20, 25] // la primera aparición al fondo
const APP_GAP = [35, 40] // entre una aparición y la siguiente
const APP_SCARY_GAP = 150 // el demonio o los ojos, como mucho uno cada tantos segundos: lo demás es momoy
const APP_DARK = 0.85 // cuánta luz pierde el pasillo durante la aparición (el corte de luz pierde 0.65)
const MOMOY_CHANCE = 0.7 // cuántas de las apariciones son un momoy cruzando el pasillo (scenes/hallway.ts)
const APP_SECS = 4.5 // cuánto se queda // si el shader nuevo no termina en este tiempo, se espera de una

export default function Ascii3D({
  scene,
  controlsClassName = "inset-x-0 bottom-6 items-center",
  preload = [],
  entry,
  visit = 0,
  onNear,
  onEnter,
  onLeave,
  onAction,
  onNote,
  nick = "",
  look = null,
  active = true,
  keepRoom = false,
  ref,
}: Props) {
  const preloadRef = useRef(preload)
  const activeRef = useRef(active)
  const keepRoomRef = useRef(keepRoom)
  useEffect(() => {
    keepRoomRef.current = keepRoom
  }, [keepRoom])
  const wakeRef = useRef(false) // volvió a verse: hay que medir la pantalla de nuevo
  const wantVisit = useRef({ visit, entry }) // el viaje pedido (se lee junto con la escena)
  const calls = useRef({ onNear, onEnter, onLeave, onAction, onNote })
  const openReq = useRef(false) // se pidió abrir la puerta de al lado
  const lockRef = useRef(false) // mientras una puerta se abre o se cierra no se camina
  useImperativeHandle(ref, () => ({ open: () => void (openReq.current = true) }))
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLCanvasElement>(null) // donde la GPU estampa las letras
  const fineRef = useRef<HTMLCanvasElement>(null) // la capa fina de los avatares, encima
  const glowRef = useRef<HTMLCanvasElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const wantRef = useRef(scene) // la escena pedida; el motor la muestra cuando termina la transición
  const sceneRef = useRef(scene) // la escena que se está dibujando
  // La cámara vive entre renders: los botones y los gestos le piden adónde mirar (want)
  // (se crea al montar, en el efecto del motor)
  const camRef = useRef<Camera | null>(null)
  const failRef = useRef<HTMLParagraphElement>(null)
  const perfRef = useRef<HTMLPreElement>(null) // el panel de ?perf=1
  const doorBtnRef = useRef<HTMLButtonElement>(null) // "abrir puerta", que el motor pone encima de la puerta
  const doorTextRef = useRef<HTMLSpanElement>(null) // y dice adónde lleva (los colores solos no alcanzan)
  const exitBtnRef = useRef<HTMLButtonElement>(null) // "volver al pasillo", sobre la puerta de cada escena
  const actionBtnRef = useRef<HTMLButtonElement>(null) // "tocar el sampler", sobre lo que se usa (camera.action)
  const machineRef = useRef<{ id: string; label: string; en: string } | null>(null) // la máquina más cercana (camera.machines)
  const actionTextRef = useRef<HTMLSpanElement>(null)
  const eatBtnRef = useRef<HTMLButtonElement>(null) // "echar a la olla" o "comer hallaca", sobre la olla de la navidad (camera.cook)
  const eatRef = useRef<() => void>(() => {})
  const fuegoRef = useRef<() => void>(() => {}) // lanzar un fuego artificial (el regalo de la navidad)
  const hasFuegos = useVisited().includes(FUEGOS)
  const noteBtnRef = useRef<HTMLButtonElement>(null) // "leer nota", sobre la nota escondida de la sala (notes.ts)

  useEffect(() => {
    wantRef.current = scene
    wantVisit.current = { visit, entry }
  }, [scene, visit, entry])
  useEffect(() => {
    calls.current = { onNear, onEnter, onLeave, onAction, onNote }
  }, [onNear, onEnter, onLeave, onAction, onNote])
  const nickRef = useRef(nick)
  const avatarLookRef = useRef(look)
  // Tercera persona (en los planos redondos con avatares): la cámara va detrás y se ve el avatar propio
  const [third, setThird] = useState(false)
  const thirdRef = useRef(third)
  useEffect(() => {
    thirdRef.current = third
  }, [third])
  // Correr (Shift, el joystick a fondo o el botón) y la pose: 0 de pie, 1 agachado, 2 sentado,
  // y los gestos: 3 saluda, 4 baila, 5 celebra
  const [runOn, setRunOn] = useState(false)
  const [pose, setPose] = useState(0)
  const en = useLang() === "en"
  const t = (es: string, eng: string) => (en ? eng : es)
  const enRef = useRef(en)
  useEffect(() => void (enRef.current = en), [en])
  const runRef = useRef({ toggle: false, shift: false, joyAt: 0 })
  const poseRef = useRef(0)
  const jumpRef = useRef(-Infinity) // cuándo saltó (performance.now)
  // El parkour en el celular: hacia dónde empuja el joystick respecto de la cámara (0 adelante, + a la izquierda, como el yaw), cuánto (0 a 1) y cuándo
  const joyRef = useRef({ ang: 0, m: 0, at: -Infinity })
  useEffect(() => {
    runRef.current.toggle = runOn
  }, [runOn])
  useEffect(() => {
    poseRef.current = pose
  }, [pose])
  const togglePose = (n: number) => setPose((v) => (v === n ? 0 : n))
  const parkour = scene.camera.walk?.roam?.parkour
  // En el parkour se juega en tercera persona: hay que ver dónde se cae
  useEffect(() => {
    if (parkour) setThird(true)
  }, [parkour])
  // La rueda de gestos del celular (un botón en vez de seis chiquitos)
  const [wheel, setWheel] = useState(false)
  // Quiénes están en tu sala, y el aviso de quién entró o salió
  const [roster, setRoster] = useState<string[]>([])
  const [rosterNote, setRosterNote] = useState("")
  const [potReady, setPotReady] = useState(false) // el botón de la olla: echar la hallaca que se lleva, o comérsela
  // Reacciones: salen como burbuja sobre la cabeza y van a la sala, sin quedar en el chat
  const react = (text: string) => window.dispatchEvent(new CustomEvent(SAY_EVENT, { detail: text }))
  // Saludar dura un momento; bailar y celebrar siguen hasta que uno se mueve o los vuelve a tocar
  useEffect(() => {
    if (pose !== 3) return
    const id = setTimeout(() => setPose((v) => (v === 3 ? 0 : v)), 2600)
    return () => clearTimeout(id)
  }, [pose])
  useEffect(() => {
    nickRef.current = nick
    avatarLookRef.current = look
  }, [nick, look])
  useEffect(() => {
    if (active && !activeRef.current) wakeRef.current = true
    activeRef.current = active
  }, [active])

  const walkRef = useRef(0) // metros recorridos en las escenas para caminar
  // Plano redondo (walk.roam): metros que faltan caminar. La rueda, la cruceta y el joystick los suman y
  // cada cuadro se gasta una parte hacia donde se mira en ese momento: al girar no se pierde velocidad
  const roamRef = useRef(0)
  // Las puertas con luz frenan: al llegar a una, se queda parado frente a ella. Para seguir hay que
  // empujar un poco más (PASS_M), o volver por donde se vino. held/passed son números de puerta sin dar
  // la vuelta; dir es el sentido en que se venía caminando (1 hacia -z, -1 hacia +z).
  const stopRef = useRef<{ held: number | null; passed: number | null; push: number; prev: number; dir: number }>({
    held: null,
    passed: null,
    push: 0,
    prev: 0,
    dir: 1,
  })
  // El zoom de la cámara en las escenas para caminar (la rueda, el pellizco y + / -): 1 normal, menos
  // acerca. En primera persona cierra el ángulo de visión; en tercera, acerca la cámara al avatar.
  // Caminar queda para las teclas, la cruceta y el joystick
  const viewRef = useRef(1)
  const viewBy = (d: number) => {
    viewRef.current = clamp(viewRef.current * Math.exp(-d), 0.5, 1.6)
  }
  const zoomBy = (d: number) => {
    // En las escenas para caminar no acerca: camina hacia donde se mira. Dándose la vuelta se camina de
    // verdad hacia atrás (mirando para allá), no en reversa.
    if (sceneRef.current.camera.walk) {
      if (lockRef.current) return
      // En un plano redondo se camina hacia donde se mira, a cualquier lado
      if (sceneRef.current.camera.walk.roam) {
        const cap = sceneRef.current.camera.walk.roam?.parkour ? PARKOUR_QUEUE : ROAM_QUEUE
        roamRef.current = clamp(roamRef.current + d * STEP_M * (sceneRef.current.camera.walk.speed ?? 1), -cap, cap) // tope: al soltar no sigue de largo
        return
      }
      const f = Math.cos(camRef.current?.want.yaw ?? 0)
      const m = d * STEP_M * (sceneRef.current.camera.walk.speed ?? 1) * (f < 0 ? -1 : 1) * Math.max(Math.abs(f), 0.3)
      const st = stopRef.current
      if (st.held !== null) {
        const onward = Math.sign(m) === st.dir
        if (onward) {
          st.push += Math.abs(m)
          if (st.push < PASS_M) return
          walkRef.current += st.dir * 0.6 // pasa de largo
        }
        st.passed = st.held
        st.held = null
        if (onward) return
      }
      walkRef.current += m
    } else {
      const w = camRef.current?.want
      if (w) w.zoom = clamp(w.zoom + d, 0, ZOOM_MAX)
    }
  }
  // Girar la vista (lo usan las flechas de costado de la cruceta); el motor lo conecta al montar
  const lookRef = useRef<(dx: number, dy: number) => void>(() => {})
  const turnAround = () => {
    if (!lockRef.current && camRef.current) camRef.current.want.yaw += Math.PI
  }

  useEffect(() => {
    const canvas = canvasRef.current!
    const glowCanvas = glowRef.current!
    const layer = layerRef.current!
    // preserveDrawingBuffer: la foto de la escena se lee un cuadro después (Camera.shoot) y tiene que
    // seguir ahí. El lienzo es chico (una celda por píxel), así que no cuesta
    // WebGL2 si hay: los shaders son los mismos y la lectura de la foto no hace esperar (edges.ts)
    const glCanvas = document.createElement("canvas")
    const glOpts = { premultipliedAlpha: false, antialias: false, alpha: true, preserveDrawingBuffer: true }
    const gl = (glCanvas.getContext("webgl2", glOpts) ?? glCanvas.getContext("webgl", glOpts)) as GL | null
    if (!gl) {
      if (failRef.current) failRef.current.hidden = false
      return
    }
    fullscreenTriangle(gl)
    // En el celular (sobre todo Android) la pantalla muestra más oscuro: se abre más la luz
    const phone = window.matchMedia("(pointer: coarse)").matches || /Android/i.test(navigator.userAgent)
    let hitch = false // este cuadro terminó un shader: no cuenta para la calidad automática
    const shaders = createShaderCache<Scene3D>(gl, (s) => (phone ? "#define PHONE\n" : "") + buildShader(s.avatars ? withAvatars(s.glsl) : s.glsl), () => (hitch = true))
    const { request, ready, parallel } = shaders
    // Los avatares son un programa aparte, uno solo para todas las salas: tarda en compilar, pero una vez
    // por visita (antes cada sala compilaba el suyo y uno tardaba hasta un minuto en verse)
    const avShaders = createShaderCache(gl, buildAvatarShader, () => (hitch = true))
    const camera = new Camera()
    camera.reset(sceneRef.current.camera.yaw, sceneRef.current.camera.pitch)
    camRef.current = camera
    const rig = new LightRig()
    // Qué escenas preparar ahora: no todas (compilar cada shader cuesta, y en el celular compilar las
    // ocho juntas trababa la carga), solo el pasillo y, estando en él, las de las puertas con luz más
    // cercanas (tres para cada lado). Al caminar se van preparando las que siguen
    const wanted = () => {
      const ids = new Set(["pasillo"])
      if (sceneRef.current.camera.doors) {
        const n0 = Math.round(walk / DOOR_GAP)
        for (let k = -3; k <= 3; k++) {
          const kind = kindAt(level, n0 + k)
          if (kind > 0 && SCENE_OF[kind]) ids.add(SCENE_OF[kind])
        }
      }
      return preloadRef.current.filter((s) => ids.has(s.id) && !shaders.has(s.id))
    }
    // Precarga: con compilación en paralelo se piden todas juntas; sin ella, una por vez y con calma
    let preloadAt = performance.now() + 1500
    const warmNext = (now: number) => {
      if (now < preloadAt) return
      // La hoja de estática se hace en un rato libre (tarda)
      if (film.warm()) {
        hitch = true
        preloadAt = now + 150
        return
      }
      const rest = wanted()
      // El programa de los avatares: con compilación en paralelo, de una; sin ella (traba un momento),
      // recién estando en una sala con avatares para quedarse
      const sc = sceneRef.current
      const av = !avShaders.has(AVATAR_PASS.id) && (parallel || (!!sc.avatars && !!sc.camera.walk?.roam))
      if (!rest.length && !av) return
      if (parallel) {
        rest.forEach(request)
        rest.forEach((s) => ready(s, false))
        if (av) avShaders.ready(AVATAR_PASS, false)
        preloadAt = now + 200
      } else {
        if (rest.length) ready(rest[0], true)
        else avShaders.ready(AVATAR_PASS, true)
        preloadAt = now + 900
      }
    }
    const liveSky = createLiveSky()

    let frame = 0
    let last = -Infinity
    // El movimiento depende del tiempo, no de los cuadros: fs = cuántos cuadros de 30 por segundo pasaron
    // desde el anterior (1 a 30 cuadros por segundo, 0.5 a 60). ease(k) es el suavizado "k por cuadro de
    // 30" llevado a ese tiempo, así se mueve igual de rápido a 30 o a 60 y un cuadro tarde no da un salto
    let fs = 1
    const ease = (k: number) => 1 - Math.pow(1 - k, fs)
    let fpsCap = FPS // sube a FPS_HI en la compu si sobra tiempo (ver el loop)
    // Calidad automática (la película agranda o achica la letra): se revisa cada 2 segundos
    let cost = 0
    let costAt = performance.now()
    let settled = false // la calidad automática ya no tiene nada que ajustar en esta sala: recién ahí se guarda la sala quieta
    let pace = 0 // ms reales entre un cuadro y el siguiente (promedio): ver lateMs
    let vsync = 1000 / 60 // cada cuánto refresca la pantalla: el menor tiempo entre dos avisos (ver el loop)
    let rafAt = -Infinity
    let noLate = false // en esta sala bajar la calidad no arregló el atraso: no se insiste
    // Lo último que se bajó por llegar tarde: la calidad de antes y cómo venía, para deshacerlo si no mejoró
    let trial: { q: Quality; pace: number; held: boolean; waits: number } | null = null
    let seen = { n: 0, held: 0 } // cuadros desde la última revisión, y cuántos con la sala quieta
    const query = new URLSearchParams(window.location.search)
    const holdMs = query.get("quieta") === "1" ? HOLD_MS : 0
    // ?perf=1: un panel con lo que cuesta cada cuadro y qué extras están prendidos, para medir en un teléfono de verdad
    const perfBox = query.get("perf") === "1" ? perfRef.current : null
    if (perfBox) perfBox.hidden = false
    const gpuInfo = perfBox ? gl.getExtension("WEBGL_debug_renderer_info") : null
    const gpuName = gpuInfo ? String(gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL)) : ""
    let perf = { at: performance.now(), n: 0, held: 0, peak: 0, sum: 0, read: 0, film: 0 }
    const perfTick = (now: number, ms: number) => {
      if (!perfBox) return
      perf.n++
      if (camera.held) perf.held++
      perf.peak = Math.max(perf.peak, ms)
      perf.sum += ms
      perf.read += camera.readMs
      perf.film += camera.filmMs
      if (now - perf.at < 500) return
      const yes = (b: boolean) => (b ? "sí" : "no")
      const secs = (ms?: number) => (ms === undefined ? "…" : (ms / 1000).toFixed(1) + " s")
      perfBox.textContent = [
        `${(perf.sum / perf.n).toFixed(1)} ms (pico ${perf.peak.toFixed(0)}) · ${Math.round((perf.n * 1000) / (now - perf.at))} c/s`,
        `leer la GPU ${(perf.read / perf.n).toFixed(1)} ms · revelar ${(perf.film / perf.n).toFixed(1)} ms`,
        `letra ${film.px} px · ${film.cols}x${film.rows}`,
        `pos ${roamPos.x.toFixed(2)} ${roamY.toFixed(2)} ${roamPos.z.toFixed(2)} · giro ${camera.want.yaw.toFixed(2)}`,
        // El espectrograma: las alturas de cada fila y la nota de la pista (carril y forma), para probarlo
        ...(sceneRef.current.camera.walk?.roam?.parkour === "notas" ? [`pista ${parkourCourse().map((c) => `${c.tiers.join("")}:${c.lane}${c.shape}`).join(" ")}`] : []),
        `esquinas ${yes(film.creases)} · capa fina ${yes(film.fineActive)} · 2x2 ${yes(film.sub > 1)}`,
        `sala quieta ${Math.round((perf.held * 100) / perf.n)}%${holdMs ? "" : " (apagada)"} · calidad medida con ${cost.toFixed(1)} ms`,
        `entre cuadros ${pace.toFixed(1)} ms${trial ? " · probando si bajar ayuda" : noLate ? " · bajar no ayudó" : pace > lateMs(vsync) && fpsCap === FPS ? " · tarde" : ""} · pantalla ${Math.round(1000 / vsync)} Hz`,
        `${sceneRef.current.id} compiló en ${secs(shaders.took(sceneRef.current.id))} · avatares en ${secs(avShaders.took(AVATAR_PASS.id))}`,
        gpuName,
      ].join("\n")
      perf = { at: now, n: 0, held: 0, peak: 0, sum: 0, read: 0, film: 0 }
    }
    let walk = 0
    let roamPos = { x: 0, z: 0 } // dónde se está en un plano redondo
    let roamY = 0 // la altura del piso ahí (walk.roam.floor), suavizada para la cámara
    let hop = 0 // lo que va del salto por encima del piso
    // El parkour (roam.parkour): el cuerpo con su velocidad (engine/physics.ts), el último salto ya visto y cuándo cayó al vacío
    const body = newBody()
    let jumpSeen = jumpRef.current
    let fellAt = -1e9
    let camY = 0 // la altura que sigue la cámara: en el parkour va un poco atrás de roamY, así en el salto se mueve la figura y no todo el cuadro
    // Las teclas de moverse que están apretadas. En el parkour se camina con esto y no con la repetición de la
    // tecla: al apretar espacio el teclado deja de repetir la flecha y el salto salía vertical, en el mismo lugar
    const held = new Set<string>()
    let moveAng = 0 // en el parkour, hacia dónde se camina respecto de la cámara (A, D y el joystick mueven de lado)
    let dragAt = -Infinity // la última vez que se deslizó el dedo para mirar (mientras, la cámara no se acomoda sola)
    let satFrom: { x: number; z: number } | null = null // jugando dominó: de dónde se vino a la silla (ahí vuelve al levantarse)
    let hallAt = { x: 0, z: 0, yaw: 0 } // en el pasillo, dónde se está (para que los del mismo nivel lo vean)
    // El obby lleva su propio cuerpo (obby.ts): de ahí sale dónde se está. La hora es la del reloj, para que las
    // plataformas que se mueven estén en el mismo lugar para todos
    const wall = (now: number) => Math.round(performance.timeOrigin + now)
    const atObby = () => {
      const b = obbyBody()
      roamPos = { x: b.x, z: b.z }
      roamY = b.y
    }
    const placeRoam = (c: Scene3D["camera"]) => {
      if (c.walk?.roam?.parkour === "obby") {
        enterObby(wall(performance.now()))
        return atObby()
      }
      roamPos = { x: c.target[0], z: c.target[2] - (c.walk?.start ?? 0) }
      // Cada quien aparece un poco corrido, así no quedan todos uno adentro del otro
      const floor = c.walk?.roam?.floor
      const here = floor ? floor(roamPos.x, roamPos.z) : 0
      for (let k = 0; k < 6; k++) {
        const x = roamPos.x + (Math.random() * 2 - 1) * 1.8
        const z = roamPos.z + (Math.random() * 2 - 1) * 0.8
        const h = floor ? floor(x, z) : 0
        if (h !== null && here !== null && Math.abs(h - here) < 0.3) {
          roamPos = { x, z }
          break
        }
      }
      roamY = c.walk?.roam?.floor?.(roamPos.x, roamPos.z) ?? 0
    }
    const firstCam = sceneRef.current.camera // si se entra directo a un plano redondo (?escena=)
    if (firstCam.walk?.roam) placeRoam(firstCam)
    if (firstCam.walk?.roam?.parkour === "notas") playHint(1500)
    // Bots para probar los avatares sin red: ?bots=N
    const botCount = clamp(parseInt(new URLSearchParams(window.location.search).get("bots") ?? "", 10) || 0, 0, MAX_AVATARS)
    // Para probar las apariciones del pasillo: ?aparicion=N (0 demonio, 1 ojos, 2 muchos ojos, 3 momoy) sale siempre esa, a los 12 s
    const forceApp = new URLSearchParams(window.location.search).get("aparicion")
    const appForced = forceApp !== null && /^[0-3]$/.test(forceApp) ? Number(forceApp) : null
    const botsFor = (sc: Scene3D) => createBots(sc.avatars ? botCount : 0, sc.camera)
    let bots = botsFor(sceneRef.current)
    // Las otras personas de la sala (si hay servidor) y cuánto se camina uno (para su avatar)
    // Los fuegos artificiales en el aire (fuegos.ts): los propios y los de los demás
    let fuegos: Fuego[] = []
    let firedAt = -Infinity
    const addFuego = (feet: V3, yaw: number, seed: number, mine = false) => {
      if (!activeRef.current) return // en pausa no se ven ni se oyen
      const now = performance.now()
      fuegos = [...fuegos.filter((f) => now - f.at < LIFE_MS), newFuego(now, feet, yaw, seed, !!sceneRef.current.outdoor)].slice(-FUEGOS_MAX)
      sfx.fuego(mine, RISE_MS)
    }
    const link = ROOMS_URL ? createRoomLink(ROOMS_URL, addFuego) : null
    // Lo último que uno dijo en el chat (su burbuja, bubbles.ts). Si está en una sala, va también a los demás
    let mySay: Said | null = null
    let inRoomNow = false
    fuegoRef.current = () => {
      const now = performance.now()
      if (!inRoomNow || now - firedAt < FUEGO_MS || !readVisited().includes(FUEGOS)) return
      firedAt = now
      const { doors, walk } = sceneRef.current.camera
      const hall = !!doors && !walk?.roam
      const yaw = hall ? hallAt.yaw : camera.yaw // hacia donde se mira, no hacia donde apunta el avatar
      const seed = Math.floor(Math.random() * 1000)
      addFuego(hall ? [hallAt.x, 0, hallAt.z] : [roamPos.x, roamY, roamPos.z], yaw, seed, true)
      link?.fuego(yaw, seed)
    }
    const onSay = (e: Event) => {
      const text = String((e as CustomEvent).detail ?? "").slice(0, SAY_MAX)
      if (!text) return
      mySay = { text, at: performance.now() }
      if (inRoomNow) link?.say(text)
    }
    const onShareLoop = (e: Event) => link?.shareLoop((e as CustomEvent<Loop>).detail)
    const onPlayLoop = (e: Event) => link?.play((e as CustomEvent<string | null>).detail)
    const onDomino = (e: Event) => link?.domino((e as CustomEvent<DomSend>).detail) // una jugada en las mesas del bodegón
    // Una hallaca terminada: se cuenta en la mesa de la sala (sin sala, solo acá) y te la llevas en la mano
    // hasta la olla de la fogata. Ahí la echas a hervir (con guiso crudo tarda el doble); cuando está lista
    // suena y se come de cerca
    let myHallacas = 0
    let pot: { stage: "carry" | "boil" | "ready"; raw: boolean; readyAt: number } | null = null
    const onHallaca = (e: Event) => {
      if (!link?.hallaca()) myHallacas++
      pot = { stage: "carry", raw: !!(e as CustomEvent<{ raw?: boolean } | null>).detail?.raw, readyAt: 0 }
      setPotReady(false)
    }
    const potNote = (text: string) => {
      setRosterNote(text)
      clearTimeout(noteTimer)
      noteTimer = window.setTimeout(() => setRosterNote(""), 6000)
    }
    let eatShown = false
    let noteShown = false
    eatRef.current = () => {
      if (pot?.stage === "carry") {
        pot = { ...pot, stage: "boil", readyAt: performance.now() + (pot.raw ? 60000 : 30000) }
        sfx.plop()
        potNote(tr("¡al agua! espera a que suene", "in it goes! wait for the sound"))
      } else if (pot?.stage === "ready") {
        pot = null
        sfx.eat()
        potNote(tr("¡qué rica! te comiste tu hallaca", "yum! you ate your hallaca"))
      }
    }
    // Haciendo una hallaca (HallacaGame): el paso y los adornos. Mientras dure se mira la mesa en primera persona
    let craft: { step: number; mask: number } | null = null
    const onMake = (e: Event) => void (craft = (e as CustomEvent<{ step: number; mask: number } | null>).detail)
    let rosterRoom = "" // la sala de la lista (al cambiar, los que ya estaban no se anuncian)
    let rosterKey = ""
    let rosterPrev: string[] = []
    let quietUntil = 0
    const tr = (es: string, eng: string) => (enRef.current ? eng : es)
    let noteTimer = 0
    let dancedWith = false // el logro de bailar con alguien ya se pidió en esta visita
    let myStep = 0
    let myWalk = 0
    let thirdK = 0 // 0 primera persona, 1 tercera (suavizado)
    let craftK = 0 // cuánto se mira lo que se está haciendo (camera.action.view), suavizado
    let thirdBack = THIRD_BACK // a cuántos metros está la cámara en tercera (se acerca de golpe, se aleja despacio)
    let charYaw = 0 // hacia dónde mira el avatar propio (en tercera persona la cámara orbita sin girarlo)
    let myPhase = 0 // el paso del avatar propio (radianes)
    let crouchK = 0 // agachado y sentado, suavizados (0..1)
    let sitK = 0
    let emoteK = 0 // cuánto del gesto, y cuál (el último, mientras se apaga)
    let myEmote = 0
    // Transición: "out" se mete en la escena actual, "in" aparece la nueva desde plano
    let phase: { kind: "in" | "out" | "none"; at: number } = { kind: "in", at: performance.now() }
    camera.want.zoom = ENTRY_ZOOM
    // Laberinto
    let level = wantVisit.current.entry?.level ?? 0
    let shownVisit = wantVisit.current.visit
    let door: { n: number; side: number; kind: number; type: "open" | "close"; at: number; fired: boolean } | null = null
    let nearKey = ""
    let nearAt: { n0: number; side: number } | null = null // la puerta de al lado, para poner el botón encima
    let btnShown = false
    // Jumpscare del pasillo: a veces el demonio está detrás de quien se da la vuelta, o se cortan las luces
    // y al volver lo tiene en la cara. dark = ms a oscuras antes; pos/ang se fijan cuando aparece.
    // behind: salió detrás (te jala y te avienta fuerte); side: para qué lado se ladea la cabeza
    let scare: { at: number; dark: number; pos: V3 | null; ang: number; behind: boolean; side: number } | null = null
    let scareReady = Infinity // antes de esto no hay susto (se arma al llegar al pasillo)
    let facingSign = 1 // hacia dónde se miraba la última vez que se miró derecho por el pasillo
    const sfx = createSfx() // el chillido del susto, la aparición y las puertas
    setVoice(sfx.note, sfx.ready) // las notas del espectrograma
    // La aparición al fondo del pasillo es esporádica (si no, no deja disfrutar el recorrido)
    let appAt = -Infinity // segundo en que empezó la última (en el reloj t)
    let appNext = Infinity // cuándo puede salir la próxima
    let appKind = 0 // 0 demonio, 1 un par de ojos, 2 varios, 3 un momoy
    let appScaryAt = -Infinity // la última aparición que asustó
    let exitShown = false
    let actionShown = false
    let exited = false // ya se salió por el final (escalera)
    const report = (d: NearDoor | null) => {
      const key = d ? `${level}:${d.door}` : ""
      if (key === nearKey) return
      nearKey = key
      calls.current.onNear?.(d)
      // Solo dice adónde lleva si ya se entró a esa sala: la primera vez es sorpresa (los pasillos, siempre)
      if (d && doorTextRef.current) {
        const hall = HALL_TO.indexOf(d.kind)
        const en = SCENES_3D.find((s) => s.id === SCENE_OF[d.kind])?.en.name
        const known = readVisited().includes(SCENE_OF[d.kind])
        const name = !known
          ? tr("abrir puerta", "open door")
          : tr(LABEL_OF[d.kind] ?? "", hall >= 0 ? `${["yellow", "red", "green"][hall]} hallway` : (en ?? ""))
        doorTextRef.current.textContent = name
        doorBtnRef.current?.setAttribute("aria-label", known ? tr(`Abrir la puerta: ${name}`, `Open the door: ${name}`) : tr("Abrir la puerta", "Open the door"))
      }
    }
    const arrive = (now: number, sc: Scene3D) => {
      const e = wantVisit.current.entry
      level = e?.level ?? 0
      exited = false
      door = null
      if (sc.camera.walk?.start) walk = walkRef.current = sc.camera.walk.start
      if (sc.camera.walk?.roam) {
        roamRef.current = 0
        placeRoam(sc.camera)
      }
      if (sc.camera.walk?.roam?.parkour === "notas") {
        // El espectrograma: se empieza como persona, en el piso, y al ratito suena la pista
        body.vx = body.vy = body.vz = 0
        body.air = false
        resetParkour()
        playHint(1500)
      }
      stopRef.current = { held: null, passed: null, push: 0, prev: walk, dir: 1 }
      bots = botsFor(sc)
      fuegos = []
      scare = null
      facingSign = 1
      // Recién llegado al pasillo hay un rato de calma antes del primer susto
      scareReady = sc.camera.doors ? now + SCARE_FIRST[0] + Math.random() * SCARE_FIRST[1] : Infinity
      appNext = sc.camera.doors ? (now - start) / 1000 + (appForced !== null ? 12 : APP_FIRST[0] + Math.random() * APP_FIRST[1]) : Infinity
      if (sc.camera.walk && sc.camera.doors && e) {
        // Se aparece justo frente a la puerta por la que se vuelve, mirándola mientras se cierra
        walk = walkRef.current = e.door * DOOR_GAP
        stopRef.current = { held: null, passed: e.door, push: 0, prev: walk, dir: 1 } // esa no frena al salir
        door = { n: e.door, side: sideOf(e.door), kind: kindAt(level, e.door), type: "close", at: now, fired: false }
      }
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const phoneBoost = phone ? 1.3 : 1
    rig.shadows = !phone // las sombras suaves cuestan: en el celular no
    // La película de la cámara: donde la foto se revela en ASCII
    const film = new AsciiFilm(canvas, textRef.current!, glowCanvas, phone, fineRef.current, null, true) // el look críptico
    const start = performance.now()
    // Si se carga directo en el pasillo no hay llegada (arrive): la primera aparición se programa aquí (t arranca en 0)
    if (sceneRef.current.camera.doors) appNext = appForced !== null ? 12 : APP_FIRST[0] + Math.random() * APP_FIRST[1]

    const resize = () => film.resize()
    const qualities = readQualities()
    let qualityOld = true // lo guardado de esta sala falta o venció: se vuelve a escribir aunque quede igual
    const enterQuality = (id: string) => {
      const s = qualities[id] as SavedQuality | undefined
      const fits = !!s?.q && Math.abs(s.area / (window.innerWidth * window.innerHeight) - 1) < 0.2
      qualityOld = !s || !fits || Date.now() - s.at > QUALITY_MS
      // Del recuerdo valen los niveles, no los "no alcanzó": un tropiezo pasajero (la sala compilando, otra
      // pestaña usando la GPU) no debe dejar un extra apagado por días; con tiempo de sobra se vuelve a probar
      const base = fits ? s!.q : film.quality
      film.setQuality({ ...base, floor: qualityOld ? 0 : base.floor, noSub: false, noFine: false, noCreases: false })
      noLate = !qualityOld && !!s!.noLate
      pace = 0
      trial = null
    }
    const rememberQuality = () => {
      const id = sceneRef.current.id
      const prev = qualities[id]
      const next: SavedQuality = { q: film.quality, noLate, area: window.innerWidth * window.innerHeight, at: Date.now() }
      if (!qualityOld && prev && JSON.stringify([prev.q, prev.noLate]) === JSON.stringify([next.q, next.noLate])) return
      qualities[id] = next
      qualityOld = false
      try {
        localStorage.setItem(QUALITY_KEY, JSON.stringify(qualities))
      } catch {} // modo privado: vale por esta visita
    }
    enterQuality(sceneRef.current.id)

    // El recuadro de celdas que ocupan los avatares en pantalla (para la capa fina de ascii.ts): una caja
    // que los envuelve con alas, aureola y lo que tengan en la mano. null si no hay ninguno a la vista,
    // o si tapan casi toda la pantalla (alguien pegado a la cámara)
    const avatarCells = (list: readonly Avatar[]): CellRect | null => {
      if (!film.fineActive || !list.length) return null
      let c0 = Infinity
      let r0 = Infinity
      let c1 = -Infinity
      let r1 = -Infinity
      for (const a of list) {
        // De frente a la cámara: la línea de los pies a la cabeza (2.5 m: flotando, las alas llegan a ~2.45), con el
        // ancho a cada lado. Las alas abren 1.05 m y van 0.68 m atrás: vistas de costado ocupan hasta 1.25 m
        const [x, y, z] = a.pos
        const [rx, , rz] = camera.rt
        const half = a.look.wings > 0 && a.look.wings < 7 ? 1.3 : 0.75
        const ends = [y - 0.05, y + 2.5].map((h) => [camera.project([x, h, z]), camera.project([x + rx * half, h, z + rz * half])])
        // Detrás de la cámara (o atravesándola) va en la capa de siempre
        if (ends.some(([q, e]) => !q || !e)) continue
        for (const [q, e] of ends) {
          const sp = film.toScreen(q!)
          const w = Math.abs(film.toScreen(e!).x - sp.x)
          c0 = Math.min(c0, (sp.x - w) / film.cw)
          c1 = Math.max(c1, (sp.x + w) / film.cw)
          r0 = Math.min(r0, sp.y / film.lh)
          r1 = Math.max(r1, sp.y / film.lh)
        }
      }
      const rect = {
        c0: clamp(Math.floor(c0) - 1, 0, film.cols),
        r0: clamp(Math.floor(r0) - 1, 0, film.rows),
        c1: clamp(Math.ceil(c1) + 1, 0, film.cols),
        r1: clamp(Math.ceil(r1) + 1, 0, film.rows),
      }
      const area = (rect.c1 - rect.c0) * (rect.r1 - rect.r0)
      return area > 0 && area < film.cols * film.rows * 0.85 ? rect : null
    }

    const draw = (now: number) => {
      const t = (now - start) / 1000
      const traveling = wantRef.current.id !== sceneRef.current.id || wantVisit.current.visit !== shownVisit
      if (traveling && phase.kind !== "out") {
        // Si se pide otra escena mientras la anterior todavía aparece, la estática sigue desde
        // donde estaba en vez de volver a cero (antes se veía un destello de la escena limpia)
        const left = phase.kind === "in" ? 1 - clamp((now - phase.at) / IN_MS, 0, 1) : 0
        phase = { kind: "out", at: now - left * OUT_MS }
      }
      let rush = 0
      let staticAmt = 0
      if (phase.kind === "out") {
        const p = clamp((now - phase.at) / OUT_MS, 0, 1)
        rush = p * p * 0.9
        staticAmt = p
        // La escena nueva empieza a compilarse apenas se pide; se pasa recién cuando está lista,
        // y mientras tanto la estática queda llena en vez de congelar la página
        const nextScene = wantRef.current
        request(nextScene)
        if (p >= 1 && !traveling) phase = { kind: "in", at: now } // se arrepintió: vuelve
        else if (p >= 1 && ready(nextScene, now - phase.at > HOLD_MAX || !parallel)) {
          sceneRef.current = nextScene
          // La escena nueva cuesta distinto: la calidad automática empieza a medir de cero, desde la calidad
          // que se recuerda de esa sala (el cambio de letra queda tapado por la estática)
          cost = 0
          costAt = now
          settled = false
          enterQuality(nextScene.id)
          camera.reset(nextScene.camera.yaw, nextScene.camera.pitch, 0, ENTRY_ZOOM)
          walk = 0
          walkRef.current = 0
          shownVisit = wantVisit.current.visit
          report(null)
          arrive(now, nextScene)
          phase = { kind: "in", at: now }
        }
      } else if (phase.kind === "in") {
        const p = clamp((now - phase.at) / IN_MS, 0, 1)
        staticAmt = 1 - p
        if (p >= 1) phase = { kind: "none", at: now }
      } else warmNext(now)
      const sc = sceneRef.current
      const cam = sc.camera
      // La primera escena: con compilación en paralelo no se congela la página esperándola,
      // se muestra estática hasta que esté (y la entrada empieza recién ahí)
      if (!ready(sc, !parallel || now - start > HOLD_MAX)) {
        film.clear()
        film.drawStatic(1, Math.floor(now / 50))
        if (phase.kind === "in") phase.at = now
        return
      }
      const program = shaders.get(sc.id)
      if (!program) return

      // Cámara suavizada hacia lo que pide el visitante
      camera.smooth(ease(0.1), ease(0.12))
      const { yaw, pitch } = camera
      const drift = reduced || cam.walk ? 0 : Math.sin(t * 0.07) * 0.06
      const { tan, dist } = dolly(camera.zoom + rush, cam.frame, LENS)
      const a = yaw + drift
      let ax = 0 // corrimiento de costado: entrar por una puerta
      let face = a
      let open = 0
      nearAt = null
      if (cam.walk) {
        const L = cam.walk.loop
        // Laberinto: la puerta de al lado, abrirla, y la animación de abrir o cerrar
        if (cam.doors) {
          // ¿Se cruzó una puerta con luz desde el cuadro anterior? Entonces frena ahí
          const st = stopRef.current
          const target = walkRef.current
          if (st.passed !== null && Math.abs(target - st.passed * DOOR_GAP) > 3) st.passed = null
          // (en los dos sentidos: dándose la vuelta también se frena en las puertas de atrás)
          if (st.held === null && !door && phase.kind === "none" && target !== st.prev) {
            const dir = target > st.prev ? 1 : -1
            const first = dir > 0 ? Math.ceil(st.prev / DOOR_GAP) : Math.floor(st.prev / DOOR_GAP)
            for (let c = first; dir > 0 ? c * DOOR_GAP <= target : c * DOOR_GAP >= target; c += dir) {
              if (c !== st.passed && kindAt(level, c) > 0) {
                st.held = c
                st.dir = dir
                st.push = 0
                walkRef.current = c * DOOR_GAP
                break
              }
            }
          }
          st.prev = walkRef.current
          const n0 = st.held ?? Math.round(walk / DOOR_GAP)
          const n = ((n0 % DOORS) + DOORS) % DOORS
          const kind = kindAt(level, n)
          const near = !door && phase.kind === "none" && Math.abs(walk - n0 * DOOR_GAP) < NEAR_M && kind > 0
          report(near ? { door: n, kind } : null)
          nearAt = near ? { n0, side: sideOf(n) } : null
          if (openReq.current && near) {
            door = { n, side: sideOf(n), kind, type: "open", at: now, fired: false }
            sfx.door()
          }
          openReq.current = false
          if (door) {
            const ease = (x: number) => x * x * (3 - 2 * x)
            // Girar para mirar la puerta, por el lado más corto (se puede venir mirando para cualquier lado)
            const raw = -door.side * Math.PI * 0.5
            const toDoor = a + (((raw - a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI
            if (door.type === "open") {
              const p = clamp((now - door.at) / OPEN_MS, 0, 1)
              open = ease(clamp(p * 1.4, 0, 1))
              face = a + (toDoor - a) * ease(clamp(p * 2, 0, 1))
              ax = door.side * ease(clamp((p - 0.45) / 0.55, 0, 1)) * 1.5 + door.side * rush * 2
              walkRef.current = walk = walk + (Math.round(walk / DOOR_GAP) * DOOR_GAP - walk) * ease(0.2)
              if (p >= 1 && !door.fired) {
                door.fired = true
                calls.current.onEnter?.(door.kind, { level, door: door.n })
              }
            } else {
              const p = clamp((now - door.at - IN_MS * 0.4) / CLOSE_MS, 0, 1)
              open = 1 - ease(p)
              // El chirrido y el golpe, a tiempo con la puerta que se cierra detrás
              if (p >= 0.25 && !door.fired) {
                door.fired = true
                sfx.door(true)
              }
              face = toDoor + (a - toDoor) * ease(clamp((p - 0.2) / 0.8, 0, 1))
              if (p >= 1) door = null
            }
          }
        }
        // Solo se deja de caminar mientras una puerta del pasillo se abre o se cierra
        lockRef.current = !!cam.doors && !!door
        const roam = cam.walk.roam
        if (roam) {
          // Plano redondo: cada cuadro se gasta una parte de lo que falta caminar (más el avance solo,
          // despacito), siempre hacia donde se mira ahora. El borde del círculo no deja pasar
          // A paso parejo, con un tope de velocidad
          // Corriendo, el doble; agachado, la mitad. Sentado no se camina: moverse lo levanta
          // Jugando dominó: sentado en la silla de su puesto (la máquina domino<k> es el centro de la mesa).
          // Los puestos van en el sentido del turno: el 1 a la derecha de quien está en el 0
          const ds = dominoSeat()
          const tableAt = ds && cam.machines?.find((m) => m.id === `domino${ds.table}`)?.at
          const chair = tableAt && ds ? { x: tableAt[0] + Math.sin((ds.seat * Math.PI) / 2) * 0.72, z: tableAt[2] + Math.cos((ds.seat * Math.PI) / 2) * 0.72, yaw: (ds.seat * Math.PI) / 2 } : null
          if (chair) {
            satFrom ??= { ...roamPos }
            roamRef.current = 0
            if (poseRef.current !== 2) (poseRef.current = 2), setPose(2)
          } else if (satFrom) {
            // Se levantó: de vuelta a donde estaba parado (la silla no es piso donde caminar)
            roamPos = satFrom
            satFrom = null
            poseRef.current = 0
            setPose(0)
          }
          const rr = runRef.current
          const running = roam.parkour !== "obby" && (rr.toggle || rr.shift || now - rr.joyAt < 200) // en el obby nadie corre: en el celular no se puede, y se saltarían filas
          if (poseRef.current >= 2 && Math.abs(roamRef.current) > 0.01) {
            poseRef.current = 0
            setPose(0)
          }
          crouchK += ((poseRef.current === 1 ? 1 : 0) - crouchK) * ease(0.15)
          sitK += ((poseRef.current === 2 ? 1 : 0) - sitK) * ease(0.1)
          if (poseRef.current >= 3) myEmote = poseRef.current
          emoteK += ((poseRef.current >= 3 ? 1 : 0) - emoteK) * ease(0.15)
          const gait = poseRef.current === 1 ? CROUCH_X : running ? RUN_X : 1
          const maxStep = ((ROAM_SPEED * gait * (cam.walk.speed ?? 1)) / FPS) * fs
          // (el parkour no gasta pasos: va con velocidad, más abajo)
          let stepM = roam.parkour ? 0 : clamp(roamRef.current * ease(0.12), -maxStep, maxStep)
          roamRef.current -= stepM
          if (Math.abs(roamRef.current) < 0.001) roamRef.current = 0
          // El avance solo, despacito, solo en primera persona (en tercera el avatar se queda quieto)
          if (!reduced && !thirdRef.current) stepM += (cam.walk.drift / FPS) * fs
          // En el parkour se empuja con el joystick, con WASD (A y D caminan de lado, sin girar) o con la cruceta
          // de la pantalla (los metros que faltan), siempre respecto de la cámara. push: cuánto, de 0 a 1.
          // Las flechas de costado giran la cámara, parejo mientras se aprietan
          let push = 0
          if (roam.parkour) {
            const kx = +held.has("d") - +held.has("a")
            const kz = +(held.has("w") || held.has("arrowup")) - +(held.has("s") || held.has("arrowdown"))
            if (now - joyRef.current.at < 120) (moveAng = joyRef.current.ang), (push = joyRef.current.m)
            else if (kx || kz) (moveAng = Math.atan2(-kx, kz)), (push = 1)
            else if (roamRef.current) {
              moveAng = roamRef.current > 0 ? 0 : Math.PI
              push = 1
              roamRef.current -= Math.sign(roamRef.current) * Math.min(Math.abs(roamRef.current), maxStep)
            }
            if (push && poseRef.current >= 2) (poseRef.current = 0), setPose(0) // moverse lo levanta
            camera.look((+held.has("arrowright") - +held.has("arrowleft")) * KEY_TURN * (fs / FPS), 0, cam)
          } else moveAng = 0
          const my = yaw + moveAng
          let nx = roamPos.x - Math.sin(my) * stepM
          let nz = roamPos.z - Math.cos(my) * stepM
          const ox = nx - roam.center[0]
          const oz = nz - roam.center[1]
          const out = Math.hypot(ox, oz)
          if (out > roam.radius) {
            nx = roam.center[0] + (ox / out) * roam.radius
            nz = roam.center[1] + (oz / out) * roam.radius
          }
          // Con piso (escaleras, la cresta): solo se pasa donde hay dónde pararse y sin saltos de altura.
          // Si de frente no se puede, se resbala por el borde: primero solo en x o solo en z (si eso
          // avanza algo) y si no, girando el paso de a poco para un lado y el otro, con menos avance
          // cuanto más se gira. Así los bordes en diagonal (el camino curvo de la cresta) no traban
          const floor = roam.floor
          if (floor && roam.parkour) {
            // Salto de verdad, con velocidad (engine/physics.ts): el impulso, la gravedad, el aterrizaje y lo que
            // se corrige en el aire. Se puede saltar un instante después de salirse del borde, y apretar un poco
            // antes de aterrizar también salta al tocar el piso. Afuera del círculo es pared
            const speed = ROAM_SPEED * gait * (cam.walk.speed ?? 1) * push
            const pressed = jumpRef.current !== jumpSeen
            jumpSeen = jumpRef.current
            if (roam.parkour === "obby") {
              // Sus cuentas van aparte (obby.ts), en números enteros: la web las repite para medir la carrera
              const e = playObby(wall(now), my, speed, pressed ? 1 + clamp(Math.round(now - jumpSeen), 0, BUFFER_MS) : 0)
              nx = obbyBody().x
              nz = obbyBody().z
              roamY = obbyBody().y
              if (e === "check") sfx.ready()
              if (e === "fell") fellAt = now
            } else {
              if (pressed) body.pressAt = body.t - (now - jumpSeen)
              body.x = roamPos.x
              body.y = roamY
              body.z = roamPos.z
              const landed = stepBody(body, fs / FPS, -Math.sin(my) * speed, -Math.cos(my) * speed, (x, z) =>
                Math.hypot(x - roam.center[0], z - roam.center[1]) > roam.radius ? Infinity : (floor(x, z) ?? -Infinity),
              )
              nx = body.x
              nz = body.z
              roamY = body.y
              if (landed) landParkour(nx, nz)
              if (roamY < FALL_Y) {
                // Al vacío: de vuelta a la entrada, con un golpe de estática
                placeRoam(cam)
                nx = roamPos.x
                nz = roamPos.z
                body.vx = body.vy = body.vz = 0
                fellAt = now
                fellParkour()
              }
            }
            stepM = push ? Math.hypot(nx - roamPos.x, nz - roamPos.z) : 0 // hacia dónde mira la figura lo decide lo que se empuja
            staticAmt = Math.max(staticAmt, clamp(1 - (now - fellAt) / 600, 0, 1))
          } else if (floor) {
            const here = floor(roamPos.x, roamPos.z) ?? roamY
            const ok = (x: number, z: number) => {
              const h = floor(x, z)
              return h !== null && Math.abs(h - here) < 0.6 && Math.hypot(x - roam.center[0], z - roam.center[1]) <= roam.radius
            }
            if (!ok(nx, nz)) {
              const tries: [number, number][] = [
                [nx - roamPos.x, 0],
                [0, nz - roamPos.z],
              ]
              for (const a of SLIDE_TURNS) {
                const s = stepM * Math.cos(a)
                tries.push([-Math.sin(my + a) * s, -Math.cos(my + a) * s])
              }
              const slide = tries.find(([dx, dz]) => Math.abs(dx) + Math.abs(dz) > 1e-4 && ok(roamPos.x + dx, roamPos.z + dz))
              nx = roamPos.x + (slide?.[0] ?? 0)
              nz = roamPos.z + (slide?.[1] ?? 0)
            }
            roamY += ((floor(nx, nz) ?? here) - roamY) * ease(0.3)
          }
          // Usando algo con vista propia (la hallaca): se para frente a eso, sin caminar, y mira lo que hace
          const view = craft ? cam.action?.view : undefined
          if (view) {
            roamRef.current = 0
            nx = roamPos.x + (view.at[0] - roamPos.x) * ease(0.1)
            nz = roamPos.z + (view.at[1] - roamPos.z) * ease(0.1)
            const dx = view.look[0] - view.at[0]
            const dz = view.look[2] - view.at[1]
            const w = camera.want
            w.yaw += ((((Math.atan2(-dx, -dz) - w.yaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI
            w.pitch = Math.atan2(roamY + cam.target[1] - view.look[1], Math.hypot(dx, dz))
          }
          if (chair) {
            nx = roamPos.x + (chair.x - roamPos.x) * ease(0.15)
            nz = roamPos.z + (chair.z - roamPos.z) * ease(0.15)
            const w = camera.want
            charYaw = chair.yaw
            w.yaw += ((((chair.yaw - w.yaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI
          }
          craftK += ((view ? 1 : 0) - craftK) * ease(0.08)
          walk += Math.hypot(nx - roamPos.x, nz - roamPos.z) // para el balanceo del paso
          // Corriendo, cada zancada cubre más: el paso no se acelera tanto como la velocidad
          myPhase += (Math.hypot(nx - roamPos.x, nz - roamPos.z) * STRIDE) / (1 + 0.5 * Math.max(myWalk - 1, 0))
          myStep += Math.hypot(nx - roamPos.x, nz - roamPos.z)
          roamPos = { x: nx, z: nz }
          // Parkour con joystick: la cámara se acomoda sola, despacio, detrás de hacia donde se camina. De lado
          // puro no gira (se camina de costado) y deslizando el dedo manda el dedo un momento
          if (roam.parkour && now - joyRef.current.at < 120 && now - dragAt > 800 && Math.abs(stepM) > 0.002) {
            const w = camera.want
            const d = ((((my - w.yaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI
            w.yaw += d * ease(0.03) * Math.max(0, Math.cos(moveAng))
          }
          camY = roam.parkour && Math.abs(roamY - camY) < 3 ? camY + (roamY - camY) * ease(0.2) : roamY
          const bob = reduced ? 0 : Math.sin(walk * 2.2) * 0.025
          // Al salir se empuja un poco hacia donde se mira
          const px = roamPos.x - Math.sin(face) * rush * 3
          const pz = roamPos.z - Math.cos(face) * rush * 3
          // Tercera persona, como en un MMORPG: la cámara orbita alrededor del avatar (arrastrando se lo
          // ve de costado o de frente) y el avatar gira hacia donde apunta la cámara solo al caminar. Si
          // atrás no hay dónde pararse (una pared, un escalón alto) la cámara se acerca
          thirdK += ((thirdRef.current && !view ? 1 : 0) - thirdK) * ease(0.08)
          if (thirdK < 0.01 || Math.abs(stepM) > 0.002) {
            const turn = ((((face + moveAng - charYaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI
            charYaw += thirdK < 0.01 ? turn : turn * ease(0.15)
          }
          const jt = (now - jumpRef.current) / JUMP_MS
          hop = jt >= 0 && jt < 1 ? JUMP_H * 4 * jt * (1 - jt) : 0 // una parábola: sube y baja
          if (chair) hop = CHAIR_Y * sitK // la pose de sentado es en el piso: en la silla, a la altura del asiento
          if (roam.parkour) hop = 0 // ahí el salto ya va en roamY
          const steady = 1 - thirdK // de lejos no se nota el bamboleo del paso
          const low = poseDrop(avatarLookRef.current, crouchK, sitK) // cuánto bajó el cuerpo
          const eye: V3 = [px + Math.sin(walk * 1.1) * 0.04 * steady, camY + hop + cam.target[1] + bob * steady - low, pz]
          const tilt = pitch + THIRD_TILT * thirdK
          if (thirdK > 0.001) {
            const far = THIRD_BACK * viewRef.current
            let back = far
            if (roam.cam || roam.floor) {
              for (let d = 0.3; d <= far; d += 0.15) {
                const x = px + Math.sin(face) * d
                const z = pz + Math.cos(face) * d
                const h = roam.cam ? 0 : roam.floor!(x, z)
                // Lo frena el piso que sube por encima de donde iría la cámara (un escalón que sube, no uno
                // que baja) o, salvo donde afuera es aire, salirse del piso
                const eyeY = Math.max(camY + 0.25, camY + THIRD_AIM - low + Math.sin(tilt) * d)
                if (roam.cam ? !roam.cam(x, z) : h === null ? !roam.open : h > eyeY - 0.15) {
                  back = Math.max(0.6, d - 0.3)
                  break
                }
              }
            }
            // Contra una pared se acerca enseguida; al despejarse vuelve despacio, sin saltos al pasar junto a algo
            thirdBack = back < thirdBack ? back : thirdBack + (back - thirdBack) * ease(0.05)
            back = thirdBack
            // Detrás del pecho del avatar, en la dirección opuesta a donde mira la cámara (sin bajar del piso)
            const ch = Math.cos(tilt)
            const orbit: V3 = [
              px + Math.sin(face) * ch * back,
              Math.max(camY + 0.25, camY + THIRD_AIM - low + Math.sin(tilt) * back),
              pz + Math.cos(face) * ch * back,
            ]
            for (let k = 0; k < 3; k++) eye[k] += (orbit[k] - eye[k]) * thirdK
          }
          const fov = cam.walk.fov * (1 + (Math.min(viewRef.current, 1.25) - 1) * steady)
          camera.firstPerson(eye, face, tilt, fov + ((cam.action?.view?.fov ?? fov) - fov) * craftK)
          if (roam.exitAt) {
            const left = Math.hypot(roamPos.x - roam.exitAt[0], roamPos.z - roam.exitAt[1]) - (roam.exitR ?? 2)
            if (cam.walk.flash) staticAmt = Math.max(staticAmt, clamp(1 - left / cam.walk.flash, 0, 1))
            if (left < 0 && !exited) {
              exited = true
              calls.current.onLeave?.()
            }
          }
        } else {
        // Primera persona: se avanza solo, despacito, y la rueda empuja; cerca de una puerta con luz se frena
        // Frente a una puerta con luz se queda quieto, esperando
        // (hacia donde se mira: si se mira la pared no se avanza, si se mira atrás se va para atrás)
        if (!reduced && !lockRef.current && stopRef.current.held === null) walkRef.current += (cam.walk.drift / FPS) * fs * Math.cos(yaw)
        const walkBefore = walk
        walk += (walkRef.current - walk) * ease(0.08)
        // Para el avatar que ven los demás: el paso sigue a lo caminado
        myStep += Math.abs(walk - walkBefore)
        myPhase += Math.abs(walk - walkBefore) * STRIDE
        // Al salir se empuja un poco hacia donde se mira (antes eran 27 m: en la escalera daba varias vueltas y parpadeaba)
        const push = walk + rush * 3 * Math.cos(face)
        let along = (((push % L) + L) % L)
        if (cam.walk.exit) {
          // Esta escena no da la vuelta: al llegar a la puerta del final se sale (y para atrás no se baja del primer escalón)
          walkRef.current = clamp(walkRef.current, cam.walk.start ?? 0, L)
          along = clamp(push, 0, L - 0.01)
          if (walk > L - 0.3 && !exited) {
            exited = true
            calls.current.onLeave?.()
          }
        }
        const bob = reduced ? 0 : Math.sin(walk * 2.2) * 0.025
        // En la escalera se sube: la altura sigue a los escalones
        const climb = cam.walk.climb
        const lift = climb ? clamp(along / climb.run, 0, climb.steps) * climb.rise : 0
        const rail = cam.walk.rail
        if (rail) {
          // Sobre riel: el camino lo dice la escena; la vista gira sola con las curvas (yaw y pitch son
          // lo que se mira además) y en las subidas se levanta un poco la vista
          const p0 = rail(along)
          const pa = rail(Math.max(along - 1, 0))
          const pb = rail(along + 1)
          const tx = pb[0] - pa[0]
          const tz = pb[2] - pa[2]
          const heading = Math.atan2(-tx, -tz)
          const slope = Math.atan2(pb[1] - pa[1], Math.hypot(tx, tz))
          camera.firstPerson([p0[0] + Math.sin(walk * 1.1) * 0.04, p0[1] + cam.target[1] + bob, p0[2]], heading + face, pitch - slope * 0.5, cam.walk.fov * Math.min(viewRef.current, 1.25))
        } else camera.firstPerson([cam.target[0] + Math.sin(walk * 1.1) * 0.04 + ax, cam.target[1] + lift + bob, cam.target[2] - along], face, pitch, cam.walk.fov * Math.min(viewRef.current, 1.25))
        hallAt = { x: cam.target[0] + ax, z: cam.target[2] - along, yaw: face }
        // Al cruzar el final (la puerta) todo se vuelve estática y se reaparece al principio
        if (cam.walk.flash) {
          const f = cam.walk.flash
          staticAmt = Math.max(staticAmt, clamp((along - (L - f)) / f, 0, 1), clamp(1 - along / f, 0, 1))
        }
        }
      } else camera.orbit(cam.target, a, pitch, dist, tan)
      let ro = camera.pos // el susto la sacude y la empuja
      // El susto (solo en el pasillo, y nunca con movimiento reducido)
      let scareW = 0
      let dim = 0
      if (cam.doors && !reduced) {
        const cy = Math.cos(yaw)
        // (nunca pegado a una aparición)
        if (!scare && phase.kind === "none" && !door && now > scareReady && t - appAt > 20) {
          // Se terminó de dar la vuelta: a veces estaba ahí atrás. Si no, muy de vez en cuando, se cortan las luces
          const turned = Math.abs(cy) > 0.85 && Math.sign(cy) !== facingSign
          if ((turned && Math.random() < SCARE_TURN) || Math.random() < (SCARE_ODDS / FPS) * fs) {
            scare = { at: now, dark: turned ? 0 : 700, pos: null, ang: 0, behind: turned, side: Math.random() < 0.5 ? -1 : 1 }
            scareReady = now + SCARE_GAP[0] + Math.random() * SCARE_GAP[1]
          }
        }
        if (Math.abs(cy) > 0.85) facingSign = Math.sign(cy)
        if (scare) {
          const hit = now - scare.at - scare.dark
          if (hit < 0) dim = 0.65
          else {
            if (!scare.pos) {
              // Parado en el piso, a un paso, mirando a la cámara
              scare.pos = [ro[0] - Math.sin(face) * 1.35, 0, ro[2] - Math.cos(face) * 1.35]
              scare.ang = face
              sfx.scream(scare.behind ? 1 : 0.7)
            }
            // El golpe: te jala hacia él (te mete la cara) y te avienta para atrás. Si salió detrás tuyo
            // es mucho más fuerte. La cabeza se ladea, el lente se cierra y se abre de golpe.
            const sec = hit / 1000
            const power = scare.behind ? 1 : 0.45
            const eo = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3
            const grab = eo(sec / 0.12)
            const shove = eo((sec - 0.12) / 0.45)
            const settle = 1 - eo((sec - 0.65) / 0.35) // el ladeo y el lente vuelven al final
            const fwd = (SCARE_GRAB * grab - SCARE_SHOVE * shove) * power // metros hacia el demonio (negativo = atrás)
            const kick = (sec < 0.12 ? -12 * grab : -12 + 30 * eo((sec - 0.12) / 0.25)) * power * settle
            const nod = (sec < 0.12 ? -0.08 * grab : -0.08 + 0.24 * eo((sec - 0.12) / 0.3)) * power * settle
            const roll = 0.32 * power * eo((sec - 0.1) / 0.4) * settle * scare.side
            const k = hit < 650 ? 1 - hit / 650 : 0 // temblor
            camera.firstPerson(
              [
                clamp(ro[0] - Math.sin(scare.ang) * fwd + (Math.random() - 0.5) * 0.09 * k, -1.2, 1.2),
                ro[1] + (Math.random() - 0.5) * 0.09 * k,
                ro[2] - Math.cos(scare.ang) * fwd,
              ],
              face,
              pitch + nod,
              (cam.walk?.fov ?? 72) + kick,
              roll,
            )
            ro = camera.pos
            if (hit < 650) {
              scareW = 1
              if (hit < 140) staticAmt = Math.max(staticAmt, 0.55)
            } else staticAmt = Math.max(staticAmt, clamp(1 - (hit - 650) / 350, 0, 1) * 0.9)
            if (hit > 1000) {
              // Quedas donde te aventó: el empujón pasa a ser camino recorrido (sin saltos)
              const moved = Math.cos(scare.ang) * (SCARE_GRAB - SCARE_SHOVE) * power
              walk += moved
              walkRef.current += moved
              stopRef.current.prev = walkRef.current
              scare = null
            }
          }
          nearAt = null
        }
        if (scare) lockRef.current = true // durante el susto no se camina ni se abren puertas
      }

      // La aparición al fondo del pasillo: de vez en cuando (APP_GAP), el demonio o unos ojos se asoman
      // unos segundos (APP_SECS) y suena una vez. Nunca durante el susto ni mientras se abre una puerta
      if (cam.doors && t >= appNext && phase.kind === "none" && !scare && !door) {
        appAt = t
        // El momoy sale en 7 de cada 10; lo demás, como antes (la mitad el demonio, la otra mitad ojos)
        appKind = appForced ?? (t - appScaryAt < APP_SCARY_GAP || Math.random() < MOMOY_CHANCE ? 3 : Math.random() < 0.5 ? 0 : Math.random() < 0.5 ? 1 : 2)
        appNext = t + APP_GAP[0] + Math.random() * APP_GAP[1]
        if (appKind !== 3) appScaryAt = t
        if (appKind !== 3) sfx.presence(appKind === 0) // el momoy no asusta: pasa callado
      }
      const appT = cam.doors ? t - appAt : -1 // segundos desde que apareció
      const appOn = appT >= 0 && appT <= APP_SECS
      // Mientras está, el pasillo se oscurece fuerte para que resalte (entra y sale en una rampa corta)
      if (appOn && appKind !== 3) dim = Math.max(dim, APP_DARK * clamp(appT / 0.4, 0, 1) * clamp((APP_SECS - appT) / 0.6, 0, 1))

      // Los botones de las puertas van sobre la puerta misma: se proyecta su centro a la pantalla, igual
      // que el shader. Devuelve si quedó a la vista.
      const pin = (btn: HTMLElement | null, at: V3 | null, was: boolean) => {
        let show = false
        if (btn && at) {
          const q = camera.project(at)
          if (q) {
            const sp = film.toScreen(q)
            // Si la puerta queda medio afuera, el botón se queda pegado al borde de ese lado
            const x = clamp(sp.x, 80, film.W - 80)
            const y = clamp(sp.y, 40, film.H - 40)
            btn.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`
            show = true
          }
        }
        if (btn && show !== was) btn.style.visibility = show ? "visible" : "hidden"
        return show
      }
      // En el pasillo: la puerta con luz de al lado
      btnShown = pin(
        doorBtnRef.current,
        nearAt && cam.walk ? [nearAt.side * 1.8, 1.3, ro[2] - (nearAt.n0 * DOOR_GAP - walk)] : null,
        btnShown,
      )
      // En las otras escenas: la puerta de vuelta al pasillo (no mientras se entra o se sale, ni desde atrás)
      const ex = cam.exitDoor
      let exAt: V3 | null = null
      // Qué tan cerca se está se mide desde uno: en un plano redondo, desde el avatar (en tercera persona
      // la cámara queda unos metros atrás)
      const here: V3 = cam.walk?.roam ? [roamPos.x, roamY + cam.target[1], roamPos.z] : ro
      if (ex && phase.kind === "none" && !exited) {
        const exD = sub(ex.at, here)
        const len = Math.hypot(exD[0], exD[1], exD[2])
        const f = ex.facing
        // Solo frente a la puerta: cerca, y si tiene frente, mirándola de ese lado (no de costado ni de lejos)
        if (len <= EXIT_NEAR && !(f && -(exD[0] * f[0] + exD[1] * f[1] + exD[2] * f[2]) / len < 0.25)) exAt = ex.at
      }
      exitShown = pin(exitBtnRef.current, exAt, exitShown)
      // Lo que se usa en la escena: el botón aparece encima solo de cerca
      const act = cam.action
      let actAt: V3 | null = null
      if (act && phase.kind === "none" && !exited) {
        const d = sub(act.at, here)
        if (Math.hypot(d[0], d[1], d[2]) <= act.near) actAt = act.at
      }
      // Con varias máquinas (el arcade), el botón va sobre la más cercana y dice cuál es
      if (cam.machines && phase.kind === "none" && !exited) {
        let best = Infinity
        let near: (typeof cam.machines)[number] | null = null
        for (const m of cam.machines) {
          const d = sub(m.at, here)
          const len = Math.hypot(d[0], d[1], d[2])
          if (len <= m.near && len < best) [best, near] = [len, m]
        }
        actAt = near?.at ?? null
        const label = near && tr(near.label, near.en)
        if (label && actionTextRef.current && actionTextRef.current.textContent !== label) actionTextRef.current.textContent = label
        machineRef.current = near
      }
      actionShown = pin(actionBtnRef.current, actAt, actionShown)
      // La hallaca en la olla: avisa una vez cuando está lista; de cerca de la olla, el botón para comerla
      if (pot?.stage === "boil" && performance.now() >= pot.readyAt) {
        pot.stage = "ready"
        setPotReady(true)
        sfx.ready()
        potNote(tr("¡tu hallaca está lista! acércate a la olla y cómetela", "your hallaca is ready! go to the pot and eat it"))
      }
      let eatAt: V3 | null = null
      if (cam.cook && pot && pot.stage !== "boil" && !craft && phase.kind === "none" && !exited) {
        const d = sub(cam.cook.at, here)
        if (Math.hypot(d[0], d[1], d[2]) <= cam.cook.near) eatAt = cam.cook.at
      }
      eatShown = pin(eatBtnRef.current, eatAt, eatShown)
      // La nota escondida: no está en el shader; su marca va en el lienzo de encima (ver draw) y de cerca, su botón
      const note = NOTES[sceneRef.current.id]
      let noteAt: V3 | null = null
      if (note && !craft && phase.kind === "none" && !exited) {
        const d = sub(note.at, here)
        if (Math.hypot(d[0], d[1], d[2]) <= NOTE_NEAR) noteAt = note.at
      }
      noteShown = pin(noteBtnRef.current, noteAt, noteShown)

      // Los avatares del cuadro: las personas de la sala y, para probar, los bots
      const dt = fs / FPS
      stepBots(bots, dt)
      // Salas en vivo: en los planos redondos y en el pasillo (una sala por nivel), ya adentro (no mientras se sale)
      const hall = !!cam.doors && !cam.walk?.roam
      const inRoom = !!sc.avatars && (!!cam.walk?.roam || hall) && phase.kind !== "out"
      inRoomNow = inRoom
      link?.want(inRoom ? (hall ? `${sc.id}${level}` : sc.id) : null, nickRef.current, avatarLookRef.current)
      myWalk += (clamp(myStep / dt / ROAM_SPEED, 0, 2) - myWalk) * ease(0.3) // 1 caminando, 2 corriendo
      myStep = 0
      if (inRoom)
        link?.send(
          now,
          hall
            ? { x: hallAt.x, y: 0, z: hallAt.z, yaw: hallAt.yaw, walk: myWalk, pose: poseRef.current }
            : { x: roamPos.x, y: roamY + hop, z: roamPos.z, yaw: charYaw, walk: myWalk, pose: cam.walk?.roam?.parkour === "notas" ? 7 + parkourShape() : poseRef.current }, // en el espectrograma la pose es la forma (7, 8, 9). shortcut: el salto les llega a los demás en la altura (cada SEND_MS, algo suave); si se ve flojo, mandarlo como gesto
        )
      const people = link?.avatars(dt) ?? []
      const room = inRoom ? (hall ? `${sc.id}${level}` : sc.id) : ""
      if (room !== rosterRoom) {
        rosterRoom = room
        rosterPrev = []
        quietUntil = now + 2500 // lo que llega con la bienvenida no es "entró"
      }
      const names = people.map((o) => o.nick).filter(Boolean)
      const nk = [...names].sort().join(",")
      if (nk !== rosterKey) {
        rosterKey = nk
        if (now > quietUntil) {
          const inn = names.find((n) => !rosterPrev.includes(n))
          const out = rosterPrev.find((n) => !names.includes(n))
          const note = inn ? tr(`${inn} entró`, `${inn} joined`) : out ? tr(`${out} salió`, `${out} left`) : ""
          if (note) {
            setRosterNote(note)
            clearTimeout(noteTimer)
            noteTimer = window.setTimeout(() => setRosterNote(""), 4000)
          }
        }
        rosterPrev = names
        setRoster(names)
      }
      // Logro: bailar al lado de otra persona que también baila (los bots no cuentan)
      if (!dancedWith && poseRef.current === 4 && people.some((o) => o.pose === 4 && Math.hypot(o.pos[0] - (hall ? hallAt.x : roamPos.x), o.pos[2] - (hall ? hallAt.z : roamPos.z)) < 3)) {
        dancedWith = true
        unlockFeat("bailar")
      }
      // En tercera persona, uno mismo también (ya lejos de la cámara, para no verse desde adentro). Llevando
      // la hallaca a la olla, se ve en la mano
      const carried = (l: Look): Look => (pot?.stage === "carry" ? { ...l, hand: 1 } : l)
      const me: Avatar[] =
        sc.avatars && cam.walk?.roam && phase.kind !== "out" && thirdK > 0.35 && thirdBack > 0.9
          ? [{ pos: [roamPos.x, roamY + hop, roamPos.z], yaw: charYaw, look: carried(avatarLookRef.current ?? lookOf(nickRef.current || "anon")), walk: myWalk, phase: myPhase, seed: 0.5, crouch: crouchK, sit: sitK, emote: myEmote, emoteK, shape: cam.walk.roam.parkour === "notas" ? parkourShape() : undefined }]
          : []
      // Quien está parado encima de la cámara (en la mesa de las hallacas todos miran desde el mismo puesto)
      // no se dibuja: desde adentro de su cuerpo y sus alas no se ve nada
      // Ordenados por cercanía: en el anfiteatro la sala admite más gente de la que se dibuja (EVENT_MAX en server/rooms)
      const far = (o: Avatar) => Math.hypot(o.pos[0] - ro[0], o.pos[2] - ro[2])
      const others = people.filter((o) => far(o) > (craft ? 1.6 : 0.7)).sort((a, b) => far(a) - far(b))
      const crowd: Avatar[] = me.length || others.length ? [...me, ...others, ...bots].slice(0, MAX_AVATARS) : bots
      // Con compilación en paralelo se pregunta sin esperar; sin ella se espera una vez (la primera vez
      // que aparece alguien)
      const avp = sc.avatars && crowd.length && phase.kind !== "out" && avShaders.ready(AVATAR_PASS, !parallel) ? avShaders.get(AVATAR_PASS.id) : null

      // Luces dinámicas: la escena las arma para este cuadro
      if (sc.lights) {
        rig.set(
          sc.lights({
            t,
            cam: { pos: ro, fw: camera.fw },
            level,
            door: door && open > 0 ? { n: door.n, side: door.side, kind: door.kind, open } : null,
            scare: scareW > 0.5 && scare?.pos ? scare.pos : null,
            dim,
          }),
        )
      } else rig.clear()
      const sky = liveSky.read(now, t, !!sc.weather)
      // De noche se puede abrir más la exposición; de día no, o el cielo se quema
      const exposure = (sc.exposure ?? 1) * (1 + (sc.nightBoost ?? 0) * (1 - sky.light)) * phoneBoost
      const wea = sky.wea
      const dl = Math.hypot(...sky.dir)
      const sp = scare?.pos ?? [0, 0, 0]
      // La pantalla del anfiteatro: el cuadro del stream (fuera de la sala, el video se suelta)
      const screenOn = sc.id === "anfiteatro" ? streamFrame(gl, now) : (closeStream(), false)
      // Los mismos uniforms al programa de los avatares (si hay) y al de la escena, que queda en uso
      for (const p of avp ? [avp, program] : [program]) {
        p.use()
        p.f1("uTime", t)
        p.f1("uStart", cam.walk ? 0 : Math.max(0, dist - cam.clip))
        p.f1("uFogRef", cam.walk ? 0 : Math.max(0, dist - cam.frame * 1.5))
        camera.upload(p)
        rig.upload(p)
        p.f3("uSkyTop", sky.top)
        p.f3("uSkyHor", sky.hor)
        p.f3("uSkyCloud", sky.cloud)
        p.f1("uLight", sky.light)
        p.f1("uStars", sky.stars)
        p.f3("uSunDir", [sky.dir[0] / dl, sky.dir[1] / dl, sky.dir[2] / dl])
        p.f3("uLightCol", sky.lightCol)
        p.f1("uClouds", wea.clouds)
        p.f1("uRain", wea.rain)
        p.f1("uFogW", wea.fog)
        p.f1("uFlash", sky.flash)
        p.f1("uLevel", level)
        p.f1("uCount", Math.max(link?.hallacas() ?? 0, myHallacas))
        p.f1("uMake", craft ? Math.min(craft.step + 1, 6) : 0)
        p.f1("uPot", pot?.stage === "boil" ? 1 : pot?.stage === "ready" ? 2 : 0)
        p.f1("uMakeMix", craft?.mask ?? 0)
        p.f1("uDoor", door ? door.n : -1)
        p.f1("uOpen", open)
        p.f4("uScare", sp[0], sp[1], sp[2], scareW)
        p.f1("uScareA", scare?.ang ?? 0)
        p.f1("uDim", dim)
        p.f2("uAppear", appOn ? appT : -1, appKind)
        p.f4("uAvSun", ...(sc.avSun ?? [0, 0, 0]), sc.avSun ? 1 : 0)
        if (sc.id === "obby") {
          const { levels, base, low } = obbyCourse()
          p.f4("uObby", obbyLevel(), obbyPhase(), base[base.length - 1], low)
          p.v4("uLv", new Float32Array(levels.flatMap((l) => [l.x, l.rise, l.w, l.move ? -l.d : l.d])))
          p.f3("uBg", obbyBg())
          p.v4("uFall", obbyFalls())
        }
        if (sc.camera.walk?.roam?.parkour === "notas") {
          const rows = courseCodes()
          p.f4("uRowsA", rows[0], rows[1], rows[2], rows[3])
          p.f4("uRowsB", rows[4], rows[5], rows[6], rows[7])
          p.f4("uPad", ...parkourLit(now))
        }
        p.i1("uVideo", 2)
        p.f1("uVideoOn", screenOn ? 1 : 0)
        uploadAvatars(p, crowd)
      }
      // La foto, revelada en ASCII
      const tick = Math.floor(now / 50)
      // La sala quieta se guarda solo con la calidad ya asentada y sin nada que pida todos los cuadros: una
      // transición, el vivo en la pantalla (el logo no), un susto, una aparición o un relámpago
      const hold = settled && phase.kind === "none" && staticAmt === 0 && !(screenOn && streamLive()) && !scare && !appOn && sky.flash <= 0 ? holdMs : 0
      camera.shoot(program, film, { exposure, saturation: sc.saturation, grade: sc.grade, detail: sc.detail }, staticAmt, tick, avp ? avatarCells(crowd) : null, avp, hold)
      // Lluvia por delante, solo en los espacios abiertos
      if (sc.outdoor && wea.rain > 0.02 && staticAmt < 0.5) {
        const { ctx, W, H, lh } = film
        const drops = Math.floor(film.cols * film.rows * 0.012 * wea.rain)
        const slant = 0.15 + wea.wind * 0.35
        ctx.fillStyle = rgb([190, 205, 235], 0.55 + 0.3 * sky.light)
        const ch = slant > 0.3 ? "/" : "|"
        for (let k = 0; k < drops; k++) {
          const speed = H * (1 + wea.rain * 0.6) * (0.8 + hash(k, 2) * 0.4)
          const y = (hash(k, 1) * (H + 40) + t * speed) % (H + 40)
          const x = hash(k, 3) * (W + H * slant) - y * slant
          for (let j = 0; j < 3; j++) ctx.fillText(j === 2 ? "'" : ch, x + slant * lh * j, y - lh * j)
        }
      }
      // Partículas por delante (nieve, luciérnagas, ceniza): pocas, en pantalla, igual de baratas que la
      // lluvia. Se corren un poco al girar la cámara, así parecen estar en el aire y no pegadas al vidrio
      if (sc.particles && staticAmt < 0.5) {
        const { ctx, W, H } = film
        const kind = sc.particles
        const n = Math.floor(film.cols * film.rows * (kind === "snow" ? 0.004 : 0.0012))
        const pan = (charYaw * W) / 2
        for (let k = 0; k < n; k++) {
          const sp = 0.6 + hash(k, 2) * 0.8 // las más rápidas parecen más cerca
          let x = hash(k, 3) * W
          let y = hash(k, 1) * H
          let a = 0.5
          let ch = "*"
          if (kind === "snow") {
            y = (y + t * H * 0.06 * sp) % H
            x += Math.sin(t * 0.8 + k) * 12 * sp
            ch = sp > 1 ? "*" : "."
            a = 0.35 + 0.35 * sp
            ctx.fillStyle = rgb([235, 240, 255], a)
          } else if (kind === "fireflies") {
            x += Math.sin(t * 0.3 * sp + k * 1.7) * 40
            y = H * (0.35 + 0.6 * hash(k, 1)) + Math.cos(t * 0.4 * sp + k) * 25
            a = Math.max(0, Math.sin(t * 1.3 * sp + k * 2.3)) // se prenden y se apagan
            ch = "*"
            ctx.fillStyle = rgb([210, 255, 140], a * 0.9)
          } else {
            y = H - ((H - y + t * H * 0.03 * sp) % H) // la ceniza sube despacio
            x += Math.sin(t * 0.5 + k) * 18
            ch = "."
            ctx.fillStyle = rgb([200, 190, 185], 0.3 + 0.2 * sp)
          }
          if (a < 0.05) continue
          x = (((x - pan * sp) % W) + W) % W
          ctx.fillText(ch, x, y)
        }
      }
      // Los fuegos artificiales, por delante de la escena y detrás de los nicks
      if (fuegos.length && phase.kind !== "out" && staticAmt < 0.5) {
        const ctx = film.ctx
        ctx.save()
        ctx.textAlign = "center"
        for (const f of fuegos) {
          const px = Math.round(clamp(320 / Math.max(Math.hypot(f.to[0] - ro[0], f.to[2] - ro[2]), 1), 14, 30))
          ctx.font = `bold ${px}px ui-monospace, Menlo, Consolas, monospace`
          for (const s of sparksOf(f, now)) {
            const q = camera.project(s.pos)
            if (!q) continue
            const sp = film.toScreen(q)
            ctx.fillStyle = rgb(s.col, s.a)
            ctx.fillText(s.ch, sp.x, sp.y)
          }
        }
        ctx.restore()
      }
      // Sobre la cabeza de cada persona, su nick (los bots no tienen), que se apaga al final; y encima, lo
      // último que dijo en el chat, un rato. La burbuja propia se ve en tercera persona (sobre el avatar)
      const heads: (Avatar & { nick: string; say?: Said; pose?: number })[] =
        me.length && mySay && now - mySay.at < sayLife(mySay.text) ? [...people, { ...me[0], nick: "", say: mySay }] : people
      if (sc.avatars && heads.length && phase.kind !== "out" && staticAmt < 0.5) {
        const ctx = film.ctx
        const farOf = (o: Avatar) => Math.hypot(o.pos[0] - ro[0], o.pos[2] - ro[2])
        // Primero los lejanos: el nombre de quien está cerca queda encima
        for (const o of [...heads].sort((a, b) => farOf(b) - farOf(a))) {
          const far = farOf(o)
          if (far > 16) continue
          // La cabeza baja si está agachado o sentado
          const q = camera.project([o.pos[0], o.pos[1] + 2.05 - poseDrop(o.look, o.crouch ?? 0, o.sit ?? 0), o.pos[2]])
          if (!q) continue
          const sp = film.toScreen(q)
          const near = clamp((16 - far) / 2, 0, 1)
          let tip = sp.y
          // Quien está tocando el sampler lleva una nota
          if (o.nick) tip -= drawNick(ctx, o.pose === 6 ? `♪ ${o.nick}` : o.nick, sp.x, sp.y, far, near)
          if (o.say) drawBubble(ctx, o.say.text, sp.x, tip - 2, near * sayAlpha(o.say, now))
        }
      }
      // La nota escondida, como los mensajes en el piso de Dark Souls: letras de fuego en el suelo y un "!" que
      // flota encima, a la vista desde lejos para que se pueda descubrir. Ya leída queda tenue
      const nt = NOTES[sc.id]
      const nf = nt ? Math.hypot(nt.at[0] - ro[0], nt.at[2] - ro[2]) : Infinity
      if (nt && nf < NOTE_SEE && phase.kind !== "out" && staticAmt < 0.5) {
        const ctx = film.ctx
        const fade = clamp((NOTE_SEE - nf) / 4, 0, 1) * (readVisited().includes(`nota-${sc.id}`) ? 0.35 : 1)
        const ts = now / 1000
        const fy = nt.at[1] - 0.5 // la nota está a medio metro del piso
        ctx.save()
        ctx.textAlign = "center"
        ctx.shadowColor = rgb([255, 90, 10], fade)
        ctx.shadowBlur = 10
        // La letra crece al acercarse, como si estuviera pintada en el piso
        const px = Math.round(clamp((film.lh * 7) / Math.max(nf, 1), film.lh * 1.1, film.lh * 3))
        ctx.font = `bold ${px}px ui-monospace, Menlo, Consolas, monospace`
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 9; c++) {
            const q = camera.project([nt.at[0] + (c - 4) * 0.15, fy + 0.02, nt.at[2] + (r - 1) * 0.22])
            if (!q) continue
            const sp = film.toScreen(q)
            ctx.fillStyle = rgb([255, 170, 70], fade * (0.8 + 0.2 * Math.sin(ts * 2.5 + c * 1.3 + r * 2.1)))
            ctx.fillText(RUNES[Math.floor(hash(c + r * 9, 7) * RUNES.length)], sp.x, sp.y)
          }
        }
        const q = camera.project([nt.at[0], fy + 1.3 + 0.08 * Math.sin(ts * 2), nt.at[2]])
        if (q) {
          const sp = film.toScreen(q)
          ctx.font = `bold ${Math.round(clamp((film.lh * 14) / Math.max(nf, 1), film.lh * 2.2, film.lh * 5))}px ui-monospace, Menlo, Consolas, monospace`
          ctx.fillStyle = rgb([255, 210, 100], fade)
          ctx.fillText("!", sp.x, sp.y)
        }
        ctx.restore()
      }
      film.glow()
    }

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      // Sube de a poco por si la pantalla cambia (otro monitor, ahorro de batería)
      if (now - rafAt > 4) vsync = Math.min(vsync * 1.001, now - rafAt)
      rafAt = now
      sfx.base(activeRef.current && sceneRef.current.camera.walk?.roam?.parkour === "notas") // el dron del espectrograma
      if (!activeRef.current) {
        // En 2D no se ocupa lugar en la sala; con el sampler abierto en el estudio sí (keepRoom)
        if (!keepRoomRef.current) {
          link?.want(null, "", null)
          inRoomNow = false
        } else if (inRoomNow) link?.send(now, { x: roamPos.x, y: roamY, z: roamPos.z, yaw: charYaw, walk: 0, pose: 6 }) // tocando el sampler
        // En pausa: no se dibuja nada; con compilación en paralelo se siguen preparando las escenas
        if (parallel && now >= preloadAt) {
          wanted().forEach((s) => ready(s, false))
          avShaders.ready(AVATAR_PASS, false) // los avatares se van preparando desde la isla
          preloadAt = now + 500
        }
        return
      }
      if (wakeRef.current) {
        // Volvió a verse: medir de nuevo (oculto mide cero) y aparecer desde la estática
        wakeRef.current = false
        // Solo se vuelve a medir si la pantalla cambió mientras estaba oculto (si no, la estática sirve)
        if (film.stale()) resize()
        phase = { kind: "in", at: now }
        cost = 0
        costAt = now
        pace = 0
      }
      // Con margen: a 60 o 120 Hz los refrescos llegan cada 33,33 ms y a veces una milésima antes del
      // límite exacto; sin margen ese cuadro se salteaba y la animación caía a ~20 por segundo
      if (now - last >= 1000 / fpsCap - 3) {
        fs = clamp((now - last) / (1000 / FPS), 0.25, 3)
        const t0 = performance.now()
        hitch = false
        draw(now)
        const ms = performance.now() - t0
        // Los cuadros que terminaron un shader son lentos una sola vez: no deben bajar la calidad. Los de
        // la sala guardada son baratos y tampoco cuentan: la calidad se decide con la sala calculada entera
        // Tampoco mientras se compila algo en segundo plano: la GPU contesta tarde y no es culpa de la sala
        if (shaders.busy() || avShaders.busy()) hitch = true
        if (!hitch && !camera.held) cost = cost ? cost * 0.9 + ms * 0.1 : ms
        // Lo que de verdad pasa entre cuadros (sin los que terminaron un shader ni las pausas de la pestaña)
        if (!hitch && now - last < 250) pace = pace ? pace * 0.9 + (now - last) * 0.1 : now - last
        seen.n++
        if (camera.held) seen.held++
        // Durante una transición no se cambia el tamaño de letra (se vería un salto)
        if (phase.kind === "none" && cost && now - costAt > 2000) {
          costAt = now
          const held = seen.held * 2 > seen.n
          seen = { n: 0, held: 0 }
          const late = fpsCap === FPS && !noLate && pace > lateMs(vsync)
          if (trial) {
            // Se bajó algo porque los cuadros llegaban tarde: si siguen igual de tarde no era eso, se deshace
            // y en esta sala no se insiste. Con la sala quieta antes y ahora no (o al revés) las dos medidas
            // no se comparan: se espera un par de vueltas y, si sigue así, también se deshace
            if (held === trial.held || trial.waits++ >= 2) {
              if (held !== trial.held || (late && pace > trial.pace * 0.93)) {
                film.setQuality(trial.q)
                noLate = true
                pace = 0
                rememberQuality()
              }
              trial = null
            }
          }
          // En la compu: si cada cuadro sale rápido se dibuja a 60 por segundo; si a 60 ya no alcanza, se
          // vuelve a 30 antes de bajar la calidad. En el celular siempre 30 (cuida la batería y el calor)
          else if (fpsCap === FPS_HI && cost > 11) {
            fpsCap = FPS
            settled = false
          } else {
            const q = film.quality
            if (film.adapt(cost, late)) {
              // Por atraso la sala quieta sigue como estaba: así el antes y el después se miden igual
              if (late && cost <= 24) trial = { q, pace, held, waits: 0 }
              else settled = false
              pace = 0
            } else if (!phone && fpsCap === FPS && cost < 6 && !late) {
              fpsCap = FPS_HI
              settled = false
            } else {
              settled = true
              rememberQuality()
            }
          }
        }
        perfTick(now, ms)
        last = now
      }
    }

    // --- Controles: arrastrar para mirar; rueda o pellizco, el zoom de la cámara ---
    const pointers = new Map<number, { x: number; y: number }>()
    let pinch = 0
    // La rueda, el pellizco y + / -: caminando, el zoom de la cámara; en las demás escenas, acercarse
    const zoomView = (d: number) => (sceneRef.current.camera.walk ? viewBy(d) : zoomBy(d))
    const look = (dx: number, dy: number) => {
      camera.look(dx, dy, sceneRef.current.camera)
    }
    const onDown = (e: PointerEvent) => {
      try {
        layer.setPointerCapture(e.pointerId)
      } catch {} // algunos navegadores no dejan capturar: el gesto sigue igual
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    const onMove = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId)
      if (!p) return
      if (pointers.size === 2) {
        p.x = e.clientX
        p.y = e.clientY
        const [a, b] = [...pointers.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinch) zoomView((d - pinch) * 0.004)
        pinch = d
        return
      }
      // Deslizar mira para todos lados (también al cielo y al piso); en el celular se camina con el joystick
      look(e.clientX - p.x, e.clientY - p.y)
      dragAt = performance.now()
      p.x = e.clientX
      p.y = e.clientY
    }
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      pinch = 0
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomView(-e.deltaY * 0.0012)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") runRef.current.shift = false
      held.delete((e.key ?? "").toLowerCase())
    }
    const onBlur = () => {
      runRef.current.shift = false
      held.clear()
    }
    const onKey = (e: KeyboardEvent) => {
      if (!activeRef.current || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const walking = !!sceneRef.current.camera.walk
      const free = !!sceneRef.current.avatars && !!sceneRef.current.camera.walk?.roam
      const k = (e.key ?? "").toLowerCase()
      // En el parkour las teclas de moverse valen mientras están apretadas (el motor las lee en cada cuadro)
      if (sceneRef.current.camera.walk?.roam?.parkour && MOVE_KEYS.includes(k)) {
        held.add(k)
        return
      }
      if (e.key === "Shift") runRef.current.shift = true
      else if (free && k === " ") {
        e.preventDefault() // que no baje la página ni pulse el botón enfocado
        const at = performance.now()
        if (poseRef.current !== 2 && at - jumpRef.current > JUMP_MS) jumpRef.current = at // sentado no se salta; en el aire tampoco
      } else if (free && k === "q" && sceneRef.current.camera.walk?.roam?.parkour === "notas") nextShape() // el espectrograma: la siguiente forma
      else if (free && k === "c") togglePose(1)
      else if (free && k === "x") togglePose(2)
      // Los gestos también en el pasillo (ahí los ven los del mismo nivel)
      else if ((free || (!!sceneRef.current.avatars && !!sceneRef.current.camera.doors)) && (k === "1" || k === "2" || k === "3")) togglePose(2 + Number(k))
      else if (k === "f" && !e.repeat && !e.ctrlKey && !e.metaKey) fuegoRef.current()
      else if (e.key === "+" || e.key === "=") zoomView(0.12)
      else if (e.key === "-") zoomView(-0.12)
      else if (e.key === "ArrowLeft" || (walking && k === "a")) look(-40, 0)
      else if (e.key === "ArrowRight" || (walking && k === "d")) look(40, 0)
      // Caminando, arriba y abajo mueven (W/S también); en las demás escenas inclinan la vista
      else if (e.key === "ArrowUp" || (walking && k === "w")) walking ? zoomBy(0.12) : look(0, -30)
      else if (e.key === "ArrowDown" || (walking && k === "s")) walking ? zoomBy(-0.12) : look(0, 30)
      else if (walking && k === "q") turnAround()
      else if (k === "e" || (e.key === "Enter" && !(e.target instanceof HTMLButtonElement))) {
        // En el pasillo abre la puerta de al lado; en las demás escenas sale por su puerta
        const cam = sceneRef.current.camera
        if (cam.doors) openReq.current = true
        else if (k === "e" && noteShown) calls.current.onNote?.(sceneRef.current.id)
        else if (cam.cook && k === "e" && eatShown) eatRef.current() // de cerca de la olla: se echa la hallaca que se lleva, o se come la que está lista
        else if ((cam.action || cam.machines) && k === "e" && actionShown) calls.current.onAction?.(machineRef.current?.id) // de cerca, se usa
        else if (cam.exitDoor && k === "e" && exitShown) calls.current.onLeave?.() // solo frente a la puerta
      }
    }
    // En el celular el audio se destraba con un toque (el iPhone no deja sonar sin eso). En la compu se
    // crea recién cuando hace falta: crearlo antes cambiaba la salida de audio y la radio pegaba un salto
    window.addEventListener("touchend", sfx.unlock, { capture: true })
    // Safari en el iPhone ignora el "sin zoom" de la página: pellizcar la acercaba en vez de mover la escena
    const noGesture = (e: Event) => e.preventDefault()
    document.addEventListener("gesturestart", noGesture)
    lookRef.current = look
    layer.addEventListener("pointerdown", onDown)
    layer.addEventListener("pointermove", onMove)
    layer.addEventListener("pointerup", onUp)
    layer.addEventListener("pointercancel", onUp)
    layer.addEventListener("wheel", onWheel, { passive: false })
    window.addEventListener("keydown", onKey)
    window.addEventListener("keyup", onKeyUp)
    window.addEventListener("blur", onBlur)
    window.addEventListener(SAY_EVENT, onSay)
    window.addEventListener(SHARE_LOOP_EVENT, onShareLoop)
    window.addEventListener(DOMINO_SEND_EVENT, onDomino)
    window.addEventListener(PLAY_LOOP_EVENT, onPlayLoop)
    window.addEventListener(HALLACA_EVENT, onHallaca)
    window.addEventListener(HALLACA_MAKE_EVENT, onMake)

    resize()
    window.addEventListener("resize", resize)
    frame = requestAnimationFrame(loop)
    return () => {
      closeStream()
      cancelAnimationFrame(frame)
      liveSky.stop()
      link?.close()
      sfx.close()
      window.removeEventListener("resize", resize)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("keyup", onKeyUp)
      window.removeEventListener("blur", onBlur)
      window.removeEventListener(SAY_EVENT, onSay)
      window.removeEventListener(SHARE_LOOP_EVENT, onShareLoop)
      window.removeEventListener(DOMINO_SEND_EVENT, onDomino)
      window.removeEventListener(PLAY_LOOP_EVENT, onPlayLoop)
      window.removeEventListener(HALLACA_EVENT, onHallaca)
      window.removeEventListener(HALLACA_MAKE_EVENT, onMake)
      window.removeEventListener("touchend", sfx.unlock, { capture: true })
      setVoice(null, null)
      document.removeEventListener("gesturestart", noGesture)
      layer.removeEventListener("pointerdown", onDown)
      layer.removeEventListener("pointermove", onMove)
      layer.removeEventListener("pointerup", onUp)
      layer.removeEventListener("pointercancel", onUp)
      layer.removeEventListener("wheel", onWheel)
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      film.dispose()
    }
  }, [])

  // Saltar: al apoyar el dedo (no al soltar), sin gestos del navegador encima (touch-none)
  const jumpButton = (size: string) => (
    <button
      type="button"
      onPointerDown={(e) => {
        e.preventDefault()
        jumpRef.current = performance.now()
      }}
      onClick={(e) => e.detail === 0 && (jumpRef.current = performance.now())} // con el teclado (Enter) también
      data-tour="saltar"
      className={`ts-px-btn ts-px-btn--primary pointer-events-auto touch-none select-none lowercase ${size}`}
      aria-label={t("Saltar (espacio)", "Jump (space)")}
      title={t("Saltar (espacio)", "Jump (space)")}
    >
      <PixelIcon name="up" className="h-3 w-3" />
      {t("saltar", "jump")}
    </button>
  )
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <canvas ref={textRef} className="absolute inset-0 h-full w-full" />
        <canvas ref={fineRef} className="absolute inset-0 h-full w-full" />
        {/* El de encima (lluvia, nicks y burbujas del chat) pasa sobre el logo de la página (z-10) y
            queda debajo del vidrio CRT (z-15) y de los controles */}
        <canvas ref={canvasRef} className="absolute inset-0 z-[12] h-full w-full" />
        <canvas ref={glowRef} className="absolute inset-0 h-full w-full opacity-45 mix-blend-screen blur-md" />
      </div>
      <div ref={layerRef} aria-hidden="true" className="absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing" />
      <pre ref={perfRef} hidden aria-hidden="true" className="pointer-events-none absolute left-2 top-1/3 z-20 bg-black/75 px-2 py-1 font-mono text-[10px] leading-tight text-white" />
      <p ref={failRef} hidden className="absolute inset-x-0 top-1/2 text-center font-mono text-xs text-white/60">
        {t("este navegador no puede dibujar en 3d", "this browser can't draw in 3d")}
      </p>
      {/* Quiénes están en tu sala (debajo del "?"), y quién entró o salió */}
      {(roster.length > 0 || rosterNote) && (
        <div className="ts-os pointer-events-none absolute left-2 top-11 z-20 max-w-[45%] bg-black/70 px-2 py-1 text-[11px] leading-tight text-white sm:left-3 sm:top-12">
          {roster.length > 0 && (
            <p>
              <span className="text-[#2ef2c4]">{t(`en la sala (${roster.length + 1})`, `in the room (${roster.length + 1})`)}</span>
              <br />
              <span className="opacity-80">{roster.slice(0, 6).join(", ") + (roster.length > 6 ? "…" : "")}</span>
            </p>
          )}
          {rosterNote && (
            <p role="status" className="text-[#ffd600]">
              {rosterNote}
            </p>
          )}
        </div>
      )}
      {/* Siempre montado (el motor lo muestra y lo mueve); solo aparece al lado de una puerta con luz */}
      <button
        ref={doorBtnRef}
        type="button"
        onClick={() => void (openReq.current = true)}
        aria-label={t("Abrir la puerta", "Open the door")}
        style={{ position: "absolute", left: 0, top: 0, visibility: "hidden" }}
        className="ts-px-btn ts-px-btn--primary ts-os pointer-events-auto z-20 h-7 gap-1.5 px-2.5 lowercase will-change-transform"
      >
        <span ref={doorTextRef}>{t("abrir puerta", "open door")}</span>
        <PixelIcon name="right" className="h-2.5 w-2.5" />
      </button>
      <button
        ref={exitBtnRef}
        type="button"
        onClick={() => calls.current.onLeave?.()}
        aria-label={t("Volver al pasillo por la puerta", "Go back to the hallway through the door")}
        style={{ position: "absolute", left: 0, top: 0, visibility: "hidden" }}
        className="ts-px-btn ts-px-btn--primary ts-os pointer-events-auto z-20 h-7 gap-1.5 px-2.5 lowercase will-change-transform"
      >
        {t("volver al pasillo", "back to the hallway")}
        <PixelIcon name="right" className="h-2.5 w-2.5" />
      </button>
      <button
        ref={actionBtnRef}
        type="button"
        onClick={() => calls.current.onAction?.(machineRef.current?.id)}
        style={{ position: "absolute", left: 0, top: 0, visibility: "hidden" }}
        className="ts-px-btn ts-px-btn--primary ts-os pointer-events-auto z-20 h-7 gap-1.5 px-2.5 lowercase will-change-transform"
      >
        <span ref={actionTextRef}>{(en ? scene.en.action : scene.camera.action?.label) ?? t("usar", "use")}</span>
      </button>
      <button
        ref={eatBtnRef}
        type="button"
        onClick={() => eatRef.current()}
        style={{ position: "absolute", left: 0, top: 0, visibility: "hidden" }}
        className="ts-px-btn ts-px-btn--primary ts-os pointer-events-auto z-20 h-7 gap-1.5 px-2.5 lowercase will-change-transform"
      >
        {potReady ? t("comer hallaca", "eat the hallaca") : t("echar a la olla", "put it in the pot")}
      </button>
      <button
        ref={noteBtnRef}
        type="button"
        onClick={() => calls.current.onNote?.(sceneRef.current.id)}
        style={{ position: "absolute", left: 0, top: 0, visibility: "hidden" }}
        className="ts-px-btn ts-px-btn--primary ts-os pointer-events-auto z-20 h-7 gap-1.5 px-2.5 lowercase will-change-transform"
      >
        {t("leer nota", "read the note")}
      </button>

      {parkour === "notas" && <Espectrograma />}
      {parkour === "obby" && <ObbyLevel />}
      {/* Celular: el joystick con el pulgar izquierdo y saltar, grande, con el derecho (los dos a la vez) */}
      {parkour && (
        <div className="pointer-events-none absolute bottom-3 right-3 z-20 hidden flex-col items-end gap-3 pointer-coarse:flex">
          {parkour === "notas" && <ShapeButton />}
          {jumpButton("h-20 w-20 flex-col justify-center gap-1 rounded-full text-sm")}
        </div>
      )}
      <div className={`pointer-events-none absolute z-20 flex flex-col gap-2 ${controlsClassName}`}>
        {/* En la compu, cruceta: arriba avanza, abajo retrocede (o acerca y aleja) y a los costados gira;
            mantener apretado sigue moviendo. En el celular, joystick: se arrastra con el pulgar sin soltar
            (tocar botón por botón hacía que el dedo resbalara a la página y la recargara). */}
        <div data-tour="controles" className="flex items-end gap-3">
          <div className="grid grid-cols-3 gap-1 pointer-coarse:hidden">
            <span />
            <HoldButton icon="up" label={scene.camera.walk ? t("Avanzar", "Walk forward") : t("Acercarse", "Move closer")} onStep={() => zoomBy(DPAD_MOVE)} onTap={() => zoomBy(0.2)} />
            <span />
            <HoldButton icon="left" label={t("Girar a la izquierda", "Turn left")} onStep={() => lookRef.current(-DPAD_TURN, 0)} onTap={() => lookRef.current(-40, 0)} />
            <HoldButton icon="down" label={scene.camera.walk ? t("Retroceder", "Walk back") : t("Alejarse", "Move away")} onStep={() => zoomBy(-DPAD_MOVE)} onTap={() => zoomBy(-0.2)} />
            <HoldButton icon="right" label={t("Girar a la derecha", "Turn right")} onStep={() => lookRef.current(DPAD_TURN, 0)} onTap={() => lookRef.current(40, 0)} />
          </div>
          <Joystick
            label={
              parkour
                ? t("Joystick: camina hacia donde empujas; desliza el dedo para girar la cámara", "Joystick: walks where you push; swipe to turn the camera")
                : scene.camera.walk
                ? t("Joystick: arriba avanza, abajo retrocede, a los lados gira", "Joystick: up walks forward, down walks back, sideways turns")
                : t("Joystick: arriba acerca, abajo aleja, a los lados gira", "Joystick: up moves closer, down moves away, sideways turns")
            }
            onMove={(x, y, dt) => {
              // En el espectrograma mueve hacia donde se empuja (de lado también); la cámara se gira deslizando el dedo
              if (parkour) {
                // La perilla llega al cuadrado (suave al principio): acá se deshace, que si no en diagonal tira
                // hacia el eje más cercano y la velocidad no va pareja con cuánto se empuja. A fondo es caminar:
                // corriendo los saltos pasan de largo
                const ux = Math.sign(x) * Math.sqrt(Math.abs(x))
                const uy = Math.sign(y) * Math.sqrt(Math.abs(y))
                const m = Math.min(1, Math.hypot(ux, uy))
                if (m) joyRef.current = { ang: Math.atan2(-ux, -uy), m, at: performance.now() } // el yaw crece hacia la izquierda
                return
              }
              if (y < -0.8) runRef.current.joyAt = performance.now() // a fondo hacia adelante, corre
              if (y) zoomBy(-y * PAD_MOVE * dt)
              if (x) lookRef.current(x * PAD_TURN * dt, 0)
            }}
          />
          {/* Una fila: los gestos y reacciones (un botón que abre el panel), darse la vuelta y la cámara */}
          <div data-tour="gestos" className="flex items-end gap-1.5">
            {/* En el espectrograma no van los gestos (como forma no hay brazos) ni la cámara (se juega en tercera persona): en el celular no entraban */}
            {scene.avatars &&
              !parkour &&
              (scene.camera.walk?.roam || scene.camera.doors) &&
              (() => {
                const items = (
                  [
                    ["run", t("Correr (Shift)", "Run (Shift)"), runOn, () => setRunOn((v) => !v)],
                    ["crouch", t("Agacharse (C)", "Crouch (C)"), pose === 1, () => togglePose(1)],
                    ["sit", t("Sentarse (X)", "Sit down (X)"), pose === 2, () => togglePose(2)],
                    ["wave", t("Saludar (1)", "Wave (1)"), pose === 3, () => togglePose(3)],
                    ["dance", t("Bailar (2)", "Dance (2)"), pose === 4, () => togglePose(4)],
                    ["cheer", t("Celebrar (3)", "Cheer (3)"), pose === 5, () => togglePose(5)],
                  ] as const
                )
                  // En el pasillo no hay tercera persona ni piso libre: solo los gestos
                  .filter(([icon]) => scene.camera.walk?.roam || icon === "wave" || icon === "dance" || icon === "cheer")
                const reactions = ["<3", "!", "?", "jaja"]
                const close = () => setWheel(false)
                const btn = (icon: (typeof items)[number][0], label: string, on: boolean, act: () => void, big = false) => (
                  <button
                    key={icon}
                    type="button"
                    onClick={act}
                    aria-pressed={on}
                    aria-label={label}
                    title={label}
                    className={`ts-px-btn pointer-events-auto ${big ? "h-10 w-10" : "h-8 w-8"} ${on ? "ts-px-btn--on" : ""}`}
                  >
                    <PixelIcon name={icon} className={big ? "h-3.5 w-3.5" : "h-3 w-3"} />
                  </button>
                )
                const say = (r: string, big = false, after?: () => void) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => (react(r), after?.())}
                    aria-label={t(`Reaccionar: ${r}`, `React: ${r}`)}
                    title={r}
                    className={`ts-px-btn pointer-events-auto px-1.5 ${big ? "h-10 min-w-10 text-sm" : "h-8 min-w-8 text-xs"}`}
                  >
                    {r}
                  </button>
                )
                return (
                  <div className="relative">
                    {/* Compu: un panel encima del botón, los gestos en una grilla y las reacciones debajo */}
                    {wheel && (
                      <div className="ts-px-panel pointer-events-auto absolute bottom-full left-0 mb-2 flex flex-col gap-1.5 p-2 font-mono text-[10px] lowercase text-white/70 pointer-coarse:hidden">
                        <span>{t("gestos", "gestures")}</span>
                        <div className="grid grid-cols-3 gap-1">{items.map(([icon, label, on, act]) => btn(icon, label, on, () => (act(), close())))}</div>
                        <span>{t("reacciones", "reactions")}</span>
                        <div className="flex gap-1">{reactions.map((r) => say(r, false, close))}</div>
                      </div>
                    )}
                    {/* Celular: la rueda con todos; elegir uno la cierra */}
                    {wheel && (
                      <div className="hidden pointer-coarse:block">
                        {[...items.map((it) => ["g", it] as const), ...reactions.map((r) => ["r", r] as const)].map((e, k, all) => {
                          // Un arco por encima y a la derecha del botón: a la izquierda está el joystick
                          const ang = Math.PI * (1.25 + (0.75 * k) / (all.length - 1))
                          const style = { left: `calc(50% + ${Math.cos(ang) * 150}px - 20px)`, top: `calc(${Math.sin(ang) * 150}px - 4px)` }
                          return (
                            <div key={k} className="absolute" style={style}>
                              {e[0] === "g" ? btn(e[1][0], e[1][1], e[1][2], () => (e[1][3](), close()), true) : say(e[1], true, close)}
                            </div>
                          )
                        })}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setWheel((v) => !v)}
                      aria-expanded={wheel}
                      aria-label={t("Gestos y reacciones", "Gestures and reactions")}
                      title={t("Gestos y reacciones", "Gestures and reactions")}
                      className={`ts-px-btn pointer-events-auto h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10 ${wheel ? "ts-px-btn--on" : ""}`}
                    >
                      <PixelIcon name="wave" className="h-3 w-3 pointer-coarse:h-3.5 pointer-coarse:w-3.5" />
                    </button>
                  </div>
                )
              })()}
            {/* Los fuegos artificiales de la navidad: el botón sale al recibirlos, en toda sala con gente */}
            {hasFuegos && scene.avatars && (scene.camera.walk?.roam || scene.camera.doors) && (
              <button
                type="button"
                onClick={() => fuegoRef.current()}
                className="ts-px-btn pointer-events-auto h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10"
                aria-label={t("Lanzar fuegos artificiales (F)", "Launch fireworks (F)")}
                title={t("Lanzar fuegos artificiales (F)", "Launch fireworks (F)")}
              >
                <PixelIcon name="firework" className="h-3 w-3 pointer-coarse:h-3.5 pointer-coarse:w-3.5" />
              </button>
            )}
            {/* En la compu, junto a la cruceta; en el celular van abajo a la derecha (jumpPad) */}
            {parkour && (
              <span className="contents pointer-coarse:hidden">
                {jumpButton("h-8 gap-1 px-2")}
                {parkour === "notas" && <ShapeButton />}
              </span>
            )}
            {scene.camera.walk && (
              <button
                type="button"
                onClick={turnAround}
                className="ts-px-btn pointer-events-auto h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10"
                aria-label={t("Darse la vuelta", "Turn around")}
                title={t("Darse la vuelta", "Turn around")}
              >
                <PixelIcon name="turn" className="h-3 w-3 pointer-coarse:h-3.5 pointer-coarse:w-3.5" />
              </button>
            )}
            {scene.avatars && scene.camera.walk?.roam && !parkour && (
              <button
                type="button"
                onClick={() => setThird((v) => !v)}
                aria-pressed={third}
                className="ts-px-btn pointer-events-auto h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10"
                aria-label={third ? t("Volver a primera persona", "Back to first person") : t("Verte en tercera persona", "See yourself in third person")}
                title={third ? t("Primera persona", "First person") : t("Tercera persona", "Third person")}
              >
                <PixelIcon name={third ? "eye" : "person"} className="h-3 w-3 pointer-coarse:h-3.5 pointer-coarse:w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

// Un botón de la cruceta: un toque da un paso (onTap); mantenerlo apretado repite onStep sin parar
function HoldButton({ icon, label, onStep, onTap }: { icon: PixelIconName; label: string; onStep: () => void; onTap: () => void }) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const held = useRef(false) // ya se movió manteniendo: al soltar no suma el paso del toque
  const stop = () => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
  }
  useEffect(() => stop, [])
  return (
    <button
      type="button"
      aria-label={label}
      className="ts-px-btn pointer-events-auto h-8 w-8 touch-none select-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        held.current = false
        stop()
        // Si se mantiene más de un instante, empieza a repetir
        timer.current = setInterval(() => {
          held.current = true
          onStep()
        }, 40)
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onClick={() => {
        if (!held.current) onTap() // un toque corto (o Enter / espacio con el teclado): un paso
        held.current = false
      }}
    >
      <PixelIcon name={icon} className="h-3 w-3" />
    </button>
  )
}

// Joystick: mientras el dedo lo arrastra, llama a onMove en cada cuadro con x, y entre -1 y 1
// (y positivo hacia abajo) y los segundos que pasaron. Al soltar, la perilla vuelve al centro.
const PAD_R = 34 // px que puede alejarse la perilla del centro
const PAD_DEAD = 0.15 // zona muerta en el centro, para que un dedo quieto no camine solo

function Joystick({ label, onMove }: { label: string; onMove: (x: number, y: number, dt: number) => void }) {
  const knobRef = useRef<HTMLSpanElement>(null)
  const move = useRef(onMove)
  useEffect(() => {
    move.current = onMove
  })
  const drag = useRef<{ id: number; cx: number; cy: number; x: number; y: number } | null>(null)
  const frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const curve = (v: number) => {
    // Fuera de la zona muerta, suave al principio y rápido a fondo
    const a = Math.max(0, (Math.abs(v) - PAD_DEAD) / (1 - PAD_DEAD))
    return Math.sign(v) * a * a
  }
  const tick = (prev: number) => (now: number) => {
    const d = drag.current
    if (!d) return
    const dt = Math.min((now - prev) / 1000, 0.1)
    move.current(curve(d.x), curve(d.y), dt)
    frame.current = requestAnimationFrame(tick(now))
  }
  const place = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    let dx = e.clientX - d.cx
    let dy = e.clientY - d.cy
    const len = Math.hypot(dx, dy)
    if (len > PAD_R) {
      dx = (dx / len) * PAD_R
      dy = (dy / len) * PAD_R
    }
    d.x = dx / PAD_R
    d.y = dy / PAD_R
    if (knobRef.current) knobRef.current.style.transform = `translate(${dx}px, ${dy}px)`
  }
  const release = (e: { pointerId: number }) => {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    cancelAnimationFrame(frame.current)
    if (knobRef.current) knobRef.current.style.transform = ""
  }
  // En el celular a veces el soltar no le llega a la perilla (una notificación, un borde de la pantalla):
  // la ventana también la suelta, y al dejar la pestaña se suelta del todo
  useEffect(() => {
    const up = (e: PointerEvent) => release(e)
    const away = () => drag.current && release({ pointerId: drag.current.id })
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", up)
    window.addEventListener("blur", away)
    document.addEventListener("visibilitychange", away)
    return () => {
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
      window.removeEventListener("blur", away)
      document.removeEventListener("visibilitychange", away)
    }
  }, [])

  return (
    <div
      role="application"
      aria-label={label}
      className="ts-px-btn pointer-events-auto relative hidden h-24 w-24 touch-none select-none rounded-full pointer-coarse:inline-flex"
      onPointerDown={(e) => {
        // Un dedo nuevo siempre toma la perilla: si quedó un arrastre colgado, ya no la deja trabada
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        const r = e.currentTarget.getBoundingClientRect()
        drag.current = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, x: 0, y: 0 }
        place(e)
        cancelAnimationFrame(frame.current)
        frame.current = requestAnimationFrame(tick(performance.now()))
      }}
      onPointerMove={place}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      {/* Marcas de las cuatro direcciones */}
      <PixelIcon name="up" className="absolute left-1/2 top-1.5 h-2 w-2 -translate-x-1/2 opacity-40" />
      <PixelIcon name="down" className="absolute bottom-1.5 left-1/2 h-2 w-2 -translate-x-1/2 opacity-40" />
      <PixelIcon name="left" className="absolute left-1.5 top-1/2 h-2 w-2 -translate-y-1/2 opacity-40" />
      <PixelIcon name="right" className="absolute right-1.5 top-1/2 h-2 w-2 -translate-y-1/2 opacity-40" />
      <span
        ref={knobRef}
        className="absolute left-1/2 top-1/2 -ml-5 -mt-5 h-10 w-10 rounded-full bg-white/80 shadow-[0_0_0_1px_rgba(0,0,0,0.8)] transition-transform duration-75 ease-out"
      />
    </div>
  )
}
