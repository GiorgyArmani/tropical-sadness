// El stream del anfiteatro: un <video> con el HLS del evento, que se sube como textura (unidad 2) para que
// la pantalla de la escena lo dibuje en ASCII, y que la ventana "ver el stream" muestra tal cual, con sonido.
// Un solo video por página: el mismo elemento sirve para las dos cosas (no se decodifica dos veces).
// Arranca silenciado (así el navegador lo deja reproducir solo); el sonido se abre con el primer toque o tecla en la sala.
// El servidor del stream tiene que mandar CORS abierto: sin eso el navegador no deja leer el cuadro.

import type Hls from "hls.js"

// El HLS de MediaMTX en Dokploy (NEXT_PUBLIC_STREAM_URL); sin la variable, un stream de prueba. ?stream= lo pisa
const TEST_URL = process.env.NEXT_PUBLIC_STREAM_URL || "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"
export const streamUrl = () => (typeof location !== "undefined" && new URLSearchParams(location.search).get("stream")) || TEST_URL

const UNIT = 2 // las unidades 0 y 1 las usa el motor (edges.ts)
const EVERY = 66 // ms entre cuadros subidos: unos 15 por segundo bastan en ASCII

let video: HTMLVideoElement | null = null
let hls: Hls | null = null
let retry: ReturnType<typeof setTimeout> | undefined
const RETRY = 5000 // ms entre intentos mientras no hay vivo

export const streamVideo = () => video

// Avisa si el stream se está oyendo (con sonido y en vivo): mientras tanto la radio se calla (TropicalSadnessLanding)
export const STREAM_SOUND_EVENT = "ts-stream-sonido"
const announce = () => {
  const v = video
  window.dispatchEvent(new CustomEvent(STREAM_SOUND_EVENT, { detail: !!v && !v.muted && !v.paused && v.readyState >= 2 }))
}

// El navegador solo deja abrir el sonido dentro de un gesto: el primero en la sala lo abre. Si igual lo niega, vuelve a silencio
const GESTURES = ["pointerup", "touchend", "keydown"] as const
const unmute = () => {
  const v = video
  if (!v || !v.muted) return
  v.muted = false
  void v.play().catch(() => {
    v.muted = true
    void v.play().catch(() => {})
  })
}

export const openStream = () => {
  if (video) return video
  const v = (video = document.createElement("video"))
  v.crossOrigin = "anonymous"
  v.muted = true
  v.playsInline = true
  v.autoplay = true
  v.poster = "/logo-trim.webp" // en la ventana, mientras no hay vivo: el logo, como en la pantalla de la sala
  // Fuera de la vista pero en la página: en iPhone un video suelto no siempre decodifica
  v.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none"
  document.body.appendChild(v)
  for (const e of ["volumechange", "playing", "pause", "emptied"]) v.addEventListener(e, announce)
  GESTURES.forEach((e) => window.addEventListener(e, unmute))
  // Si ya hubo un toque en la página (se llegó caminando), se intenta con sonido desde el arranque
  if (navigator.userActivation?.hasBeenActive) v.addEventListener("playing", unmute, { once: true })
  const url = streamUrl()
  void import("hls.js").then(({ default: H }) => {
    // Sin vivo (todavía no empezó, o se cortó) el servidor da 404: se vuelve a probar hasta que haya
    const start = () => {
      if (video !== v) return
      if (H.isSupported()) {
        // capLevelToPlayerSize: escondido pide la calidad más baja (de sobra para ASCII); en grande, más.
        // liveSyncDurationCount 4: se mira unos 8 s detrás del vivo, colchón para conexiones lejanas (el VPS está a ~180 ms)
        const h = (hls = new H({ capLevelToPlayerSize: true, maxBufferLength: 10, liveSyncDurationCount: 4 }))
        h.on(H.Events.ERROR, (_, d) => {
          if (!d.fatal || hls !== h) return
          h.destroy()
          hls = null
          retry = setTimeout(start, RETRY)
        })
        h.loadSource(url)
        h.attachMedia(v)
      } else v.src = url // Safari lo reproduce solo
      void v.play().catch(() => {})
    }
    if (!H.isSupported()) v.addEventListener("error", () => (retry = setTimeout(start, RETRY)))
    start()
  })
  return v
}

// Con la ventana del stream abierta, salir del anfiteatro no lo corta (StreamWindow lo fija mientras está abierta)
let pinned = false
export const pinStream = (on: boolean) => void (pinned = on)

export const closeStream = () => {
  if (!video || pinned) return
  GESTURES.forEach((e) => window.removeEventListener(e, unmute))
  clearTimeout(retry)
  hls?.destroy()
  hls = null
  video.remove()
  video = null
  announce()
}

// Sin evento, la pantalla muestra el logo: centrado sobre negro en 16:9 (la pantalla), para que no se estire
let logo: HTMLCanvasElement | null = null
let logoReady = false
const logoCanvas = () => {
  if (logo) return logo
  const c = (logo = document.createElement("canvas"))
  c.width = 640
  c.height = 360
  const img = new Image()
  img.onload = () => {
    const ctx = c.getContext("2d")!
    ctx.fillStyle = "#000"
    ctx.fillRect(0, 0, c.width, c.height)
    const h = c.height // a todo el alto: en ASCII un logo chico no se lee
    const w = (h * img.width) / img.height
    ctx.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h)
    logoReady = true
  }
  img.src = "/logo-trim.webp"
  return c
}

// Por cuadro, en la escena del anfiteatro: sube el cuadro del video (o el logo, sin vivo). true si la pantalla tiene imagen
let tex: WebGLTexture | null = null
let texGl: WebGLRenderingContext | null = null
let last = 0
let lastTime = -1
let texW = 0
let texH = 0
let shown = false
let onLogo = false
export const streamFrame = (gl: WebGLRenderingContext, now: number) => {
  const v = openStream()
  if (texGl !== gl) {
    texGl = gl
    tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + UNIT)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    gl.activeTexture(gl.TEXTURE0)
    texW = texH = 1
    lastTime = -1
    shown = onLogo = false
  }
  // Sin vivo (todavía no empezó, se cortó o está cargando): el logo, subido una sola vez
  if (v.readyState < 2) {
    const c = logoCanvas()
    if (logoReady && !onLogo) {
      gl.activeTexture(gl.TEXTURE0 + UNIT)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
      gl.activeTexture(gl.TEXTURE0)
      texW = c.width
      texH = c.height
      lastTime = -1
      shown = onLogo = true
    }
    return shown
  }
  // Solo si el video avanzó: un cuadro repetido (pausa, buffer) no se vuelve a subir
  if (v.readyState >= 2 && now - last >= EVERY && v.currentTime !== lastTime) {
    last = now
    lastTime = v.currentTime
    gl.activeTexture(gl.TEXTURE0 + UNIT)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    try {
      // La textura se reserva una vez por tamaño; después solo se pisa (texSubImage2D no realoca en cada cuadro)
      if (v.videoWidth !== texW || v.videoHeight !== texH) {
        texW = v.videoWidth
        texH = v.videoHeight
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v)
      } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, v)
      shown = true
      onLogo = false
    } catch {
      shown = onLogo = false // sin CORS el cuadro no se puede leer: queda la estática
    }
    gl.activeTexture(gl.TEXTURE0)
  }
  return shown
}
// ¿Lo que hay en la pantalla es el vivo (cambia en cada cuadro) y no el logo?
export const streamLive = () => shown && !onLogo
