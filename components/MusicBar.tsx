"use client"

import { useRef, useState, useEffect, useLayoutEffect, useImperativeHandle, useSyncExternalStore, type Ref } from "react"
import OsIcon from "./OsIcon"
import { BOOTED_EVENT, POWER_EVENT } from "./power"

// El nombre de la radio
export const RADIO_NAME = "Tropicks FM"

// Lo que está al aire (app/api/radio). Es una radio: no se elige tema ni se adelanta, se sintoniza.
// start/end en milisegundos del reloj de este navegador (ya corregido contra el del servidor)
export type OnAir = { url: string; kind: string; id: string; title: string; artist: string; start: number; end: number }
let onAir: OnAir | null = null
const listeners = new Set<() => void>()
const setOnAir = (v: OnAir | null) => {
  onAir = v
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useOnAir = () => useSyncExternalStore(subscribe, () => onAir, () => null)

export type RadioHandle = { connect: () => void; disconnect: () => void }

// Todos escuchan el mismo momento: la posición sale del reloj, no de cuándo entraste
const livePosition = () => (onAir ? Math.max(0, (Date.now() - onAir.start) / 1000) : 0)

// Temas y cortinas entran y salen con fundido (segundos). Sale del reloj de la programación, igual que la posición
const FADE: Record<string, number> = { song: 3, cortina: 0.5 }
const fadeNow = () => {
  const s = onAir && FADE[onAir.kind]
  if (!onAir || !s) return 1
  const now = Date.now()
  return Math.max(0, Math.min(1, (now - onAir.start) / 1000 / s, (onAir.end - now) / 1000 / s))
}

export const DUCK_EVENT = "ts-duck"

// silenced: en el estudio la radio se calla (y se esconde de la barra de tareas); al salir vuelve al vivo si estaba sonando
export default function MusicBar({ ref, silenced = false }: { ref?: Ref<RadioHandle>; silenced?: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const syncPending = useRef(false)
  const retune = useRef(() => {}) // volver a preguntar qué está al aire (al volver a la pestaña, al volver la red, si el audio falla)
  const [isPlaying, setIsPlaying] = useState(false)
  const [tuning, setTuning] = useState(false)
  const [volume, setVolume] = useState(70)
  const [muted, setMuted] = useState(false)
  const air = useOnAir()

  // Sintonizar: pide lo que está al aire y vuelve a pedir justo cuando termina. La URL se carga antes de
  // conectar, así conectar puede sonar dentro del mismo click
  useEffect(() => {
    let timer = 0
    let alive = true
    let seq = 0 // tune se llama también desde fuera: solo cuenta el último pedido
    let queued: OnAir | null = null // lo que sigue, vino con el pedido anterior
    const file = (x: OnAir) => x.url.split("?")[0] // la URL firmada cambia en cada pedido; el archivo no
    const tune = async () => {
      const my = ++seq
      // Lo que sigue entra sin esperar a la red. En el teléfono, con Chrome en segundo plano, ese rato sin sonido
      // entre temas es cuando Android duerme la pestaña y la radio se cae
      if (queued && Date.now() >= queued.start - 50) {
        if (Date.now() < queued.end) setOnAir(queued)
        queued = null
      }
      let cur: OnAir | null = null
      let next: OnAir | null = null
      try {
        const r = await fetch("/api/radio", { cache: "no-store" })
        if (r.ok) {
          const { next: n, ...j } = await r.json()
          const skew = Date.now() - j.now
          const local = (x: OnAir) => ({ ...x, start: x.start + skew, end: x.end + skew })
          cur = local(j)
          next = n ? local(n) : null
        }
      } catch {}
      if (!alive || my !== seq) return
      if (cur) {
        queued = next
        // Si ya suena ese archivo no se toca (cargarlo de nuevo cortaría el audio), salvo que el audio haya fallado
        if (!onAir || file(onAir) !== file(cur) || audioRef.current?.error) setOnAir(cur)
      } else if (onAir && Date.now() >= onAir.end) setOnAir(null) // sin señal: lo que suena sigue hasta terminar
      clearTimeout(timer) // recién aquí: mientras llega la respuesta, el cambio de tema pendiente sigue en pie
      const left = onAir ? Math.max(onAir.end - Date.now(), 500) : 15000
      timer = window.setTimeout(tune, cur ? left : Math.min(left, 15000)) // sin señal: reintenta
    }
    retune.current = tune
    tune()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [])

  // Conectar = saltar al punto en vivo y sonar. Se llama dentro del click para que el navegador deje reproducir.
  const silencedRef = useRef(silenced)
  const wasOn = useRef(false)
  const wantOn = useRef(false) // el visitante quiere oír: al cambiar de tema, el siguiente arranca solo
  const connect = () => {
    // En el estudio no suena: queda anotado para cuando se salga
    if (silencedRef.current) {
      wasOn.current = true
      return
    }
    wantOn.current = true
    const audio = audioRef.current
    if (!audio || !audio.paused) return // ya está sonando: no saltar de nuevo al vivo
    if (Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = livePosition()
    else syncPending.current = true
    setTuning(true)
    audio.play().catch(() => setTuning(false))
  }

  // Desconectar (al apagar el sistema): tampoco vuelve sola al salir del estudio
  const disconnect = () => {
    wasOn.current = false
    wantOn.current = false
    audioRef.current?.pause()
  }

  // Cambió lo que está al aire: si se estaba oyendo, sigue con lo nuevo en el punto en vivo
  useEffect(() => {
    const audio = audioRef.current
    if (!air || !audio || !wantOn.current) return
    syncPending.current = true
    setTuning(true)
    if (audio.error) audio.load() // falló y la URL es la misma: sin esto no la vuelve a pedir
    audio.play().catch(() => setTuning(false))
  }, [air])

  useImperativeHandle(ref, () => ({ connect, disconnect }))

  // Al volver a la pestaña o a tener red, la radio se pone al día: mientras Chrome estuvo en segundo plano el teléfono
  // pudo dormir la pestaña o pausar el audio (una llamada, otra app). Si el visitante la tenía conectada, vuelve al vivo
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== "visible") return
      // Si lo que sonaba ya terminó, no se reconecta aquí: lo hace sonar el cambio de tema
      const audio = audioRef.current
      if (wantOn.current && audio?.paused && !audio.ended && onAir && Date.now() < onAir.end) connect()
      retune.current()
    }
    const online = () => retune.current()
    document.addEventListener("visibilitychange", back)
    window.addEventListener("online", online)
    // Los botones de la notificación del teléfono hacen lo mismo que el de la barra: pausar es desconectar (si no,
    // volvía sola con el tema siguiente) y reproducir salta al vivo
    navigator.mediaSession?.setActionHandler("play", () => connect())
    navigator.mediaSession?.setActionHandler("pause", () => disconnect())
    return () => {
      document.removeEventListener("visibilitychange", back)
      window.removeEventListener("online", online)
      navigator.mediaSession?.setActionHandler("play", null)
      navigator.mediaSession?.setActionHandler("pause", null)
    }
  }, [])

  useEffect(() => {
    silencedRef.current = silenced
    const audio = audioRef.current
    if (!audio) return
    if (silenced) {
      // También si estaba cargando (pausada pero con ganas de sonar): si no, al volver quedaba callada
      wasOn.current = !audio.paused || wantOn.current
      wantOn.current = false
      audio.pause()
    } else if (wasOn.current) {
      wasOn.current = false
      connect()
    }
  }, [silenced])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const onMeta = () => {
      if (syncPending.current) {
        syncPending.current = false
        audio.currentTime = livePosition()
      }
    }
    const onPlay = () => setIsPlaying(true)
    const onPause = () => {
      setIsPlaying(false)
      setTuning(false)
    }
    const onWaiting = () => setTuning(true)
    const onPlaying = () => setTuning(false)
    // Se cayó la red a mitad de tema: sin esto quedaba muda hasta el tema siguiente.
    // shortcut: reintenta cada 3 s sin espaciar; si el bucket se cae seguido y eso pesa en /api/radio, espaciar los reintentos
    let retry = 0
    const onError = () => {
      setTuning(false)
      clearTimeout(retry)
      retry = window.setTimeout(() => retune.current(), 3000)
    }

    audio.addEventListener("error", onError)
    audio.addEventListener("loadedmetadata", onMeta)
    audio.addEventListener("play", onPlay)
    audio.addEventListener("pause", onPause)
    audio.addEventListener("waiting", onWaiting)
    audio.addEventListener("playing", onPlaying)
    return () => {
      clearTimeout(retry)
      audio.removeEventListener("error", onError)
      audio.removeEventListener("loadedmetadata", onMeta)
      audio.removeEventListener("play", onPlay)
      audio.removeEventListener("pause", onPause)
      audio.removeEventListener("waiting", onWaiting)
      audio.removeEventListener("playing", onPlaying)
    }
  }, [])

  // Durante un susto del 3D la radio baja casi a nada un momento (si no, tapa el chillido) y vuelve sola.
  // Se pide con window.dispatchEvent(new CustomEvent(DUCK_EVENT, { detail: { ms, to } })) (to: 0..1, cuánto queda)
  const duck = useRef(1) // 1 = volumen normal
  useEffect(() => {
    let raf = 0
    const onDuck = (e: Event) => {
      const d = (e as CustomEvent).detail
      const ms = Number(typeof d === "object" ? d?.ms : d) || 1200
      const to = typeof d === "object" && typeof d?.to === "number" ? d.to : 0.1
      const t0 = performance.now()
      cancelAnimationFrame(raf)
      const step = (now: number) => {
        const t = Math.max(now - t0, 0) // el tiempo del cuadro puede ser anterior a t0: negativo, el volumen pasaría de 1
        // Baja en 60 ms, se queda abajo y vuelve en el último tercio
        const back = Math.min(Math.max((t - ms * 0.6) / (ms * 0.4), 0), 1)
        duck.current = t < 60 ? 1 - (t / 60) * (1 - to) : to + (1 - to) * back
        if (audioRef.current) audioRef.current.volume = (volume / 100) * duck.current * fadeNow()
        if (t < ms) raf = requestAnimationFrame(step)
        else duck.current = 1
      }
      raf = requestAnimationFrame(step)
    }
    window.addEventListener(DUCK_EVENT, onDuck)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener(DUCK_EVENT, onDuck)
    }
  }, [volume])

  // Al encender, la radio arranca dentro del toque (si no, el navegador no la deja sonar) pero callada
  // hasta que termina la animación de arranque. Con muted y no con volume, que en iPhone no se puede cambiar
  const [booting, setBooting] = useState(true)
  useEffect(() => {
    const onBooted = () => setBooting(false)
    const onPower = (e: Event) => {
      if ((e as CustomEvent).detail === false) setBooting(true)
    }
    window.addEventListener(BOOTED_EVENT, onBooted)
    window.addEventListener(POWER_EVENT, onPower)
    return () => {
      window.removeEventListener(BOOTED_EVENT, onBooted)
      window.removeEventListener(POWER_EVENT, onPower)
    }
  }, [])

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = (volume / 100) * duck.current * fadeNow()
      audioRef.current.muted = muted || booting
    }
  }, [volume, muted, booting])

  // El fundido se aplica 20 veces por segundo (con la pestaña oculta el navegador lo baja a una, pero no se queda pegado).
  // En iPhone el volumen no se cambia desde código: ahí no hay fundido
  useEffect(() => {
    const id = setInterval(() => {
      if (audioRef.current && !audioRef.current.paused) audioRef.current.volume = (volume / 100) * duck.current * fadeNow()
    }, 50)
    return () => clearInterval(id)
  }, [volume])

  const toggle = () => {
    if (isPlaying) {
      wantOn.current = false
      audioRef.current?.pause()
    } else connect()
  }

  const label = [RADIO_NAME, air?.title, air?.artist].filter(Boolean).join(" · ")

  // El tema que se está oyendo, para el sistema (pantalla de bloqueo, teclas de medios) y para web-scrobbler, que lo
  // lee de aquí cuando cambia algo dentro de #player. Solo canciones y solo mientras suena: en pausa o con una
  // cortina no hay nada que anotar. Con useLayoutEffect: el addon se entera del cambio del DOM antes de que corra un useEffect
  const song = isPlaying && air?.title ? air : null
  useLayoutEffect(() => {
    if (!("mediaSession" in navigator)) return
    navigator.mediaSession.metadata = song ? new MediaMetadata({ title: song.title, artist: song.artist }) : null
  }, [song])

  // La radio es la parte de la barra de tareas que va a la izquierda: el botón de inicio conecta y
  // desconecta, el visor dice qué suena y al lado quedan el silencio y el volumen
  return (
    <div
      id="player" // (el nombre que busca el conector de web-scrobbler)
      data-track-id={song?.id || undefined}
      role="region"
      aria-label={RADIO_NAME}
      data-tour="radio"
      hidden={silenced}
      className="flex min-w-0 flex-1 items-center gap-1"
    >
      <audio ref={audioRef} src={air?.url} preload="metadata" />

      <button
        type="button"
        onClick={toggle}
        aria-label={isPlaying ? "Desconectar" : "Conectar"}
        title={isPlaying ? "desconectar" : undefined}
        className={`ts-px-btn ts-bold h-7 gap-1.5 pl-1 pr-2 ${isPlaying ? "ts-px-btn--on" : ""}`}
      >
        <OsIcon name="tropi" />
        {isPlaying ? (
          <>
            <span className="ts-onair h-2 w-2 bg-[#ff3b3b]" aria-hidden="true" />
            en vivo
          </>
        ) : (
          "conectar"
        )}
      </button>

      <p className="ts-lcd flex h-7 min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap px-2" title={label}>
        {tuning ? (
          <span className="block truncate">sintonizando…</span>
        ) : isPlaying ? (
          <span className="ts-marquee">
            <span className="pr-10">{label}</span>
            <span className="pr-10" aria-hidden="true">
              {label}
            </span>
          </span>
        ) : (
          <span className="block truncate">{label}</span>
        )}
      </p>

      <button
        type="button"
        onClick={() => setMuted((m) => !m)}
        aria-label={muted ? "Activar sonido" : "Silenciar"}
        className="ts-px-btn h-7 w-7"
      >
        <OsIcon name={muted || volume === 0 ? "mute" : "sound"} />
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={muted ? 0 : volume}
        aria-label="Volumen"
        onChange={(e) => {
          setVolume(Number(e.target.value))
          setMuted(false)
        }}
        className="ts-range hidden w-16 sm:block"
      />
    </div>
  )
}
