// El stream del anfiteatro: un <video> con el HLS del evento, que se sube como textura (unidad 2) para que
// la pantalla de la escena lo dibuje en ASCII, y que la ventana "ver el stream" muestra tal cual, con sonido.
// Un solo video por página: el mismo elemento sirve para las dos cosas (no se decodifica dos veces).
// Arranca silenciado (así el navegador lo deja reproducir solo); el sonido se abre desde un toque.
// El servidor del stream tiene que mandar CORS abierto: sin eso el navegador no deja leer el cuadro.

import type Hls from "hls.js"

// El HLS de MediaMTX en Dokploy (NEXT_PUBLIC_STREAM_URL); sin la variable, un stream de prueba. ?stream= lo pisa
const TEST_URL = process.env.NEXT_PUBLIC_STREAM_URL || "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"
export const streamUrl = () => (typeof location !== "undefined" && new URLSearchParams(location.search).get("stream")) || TEST_URL

const UNIT = 2 // las unidades 0 y 1 las usa el motor (edges.ts)
const EVERY = 66 // ms entre cuadros subidos: unos 15 por segundo bastan en ASCII

let video: HTMLVideoElement | null = null
let hls: Hls | null = null

export const streamVideo = () => video

export const openStream = () => {
  if (video) return video
  const v = (video = document.createElement("video"))
  v.crossOrigin = "anonymous"
  v.muted = true
  v.playsInline = true
  v.autoplay = true
  // Fuera de la vista pero en la página: en iPhone un video suelto no siempre decodifica
  v.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none"
  document.body.appendChild(v)
  const url = streamUrl()
  void import("hls.js").then(({ default: H }) => {
    if (video !== v) return
    if (H.isSupported()) {
      // capLevelToPlayerSize: escondido pide la calidad más baja (de sobra para ASCII); en grande, más
      hls = new H({ capLevelToPlayerSize: true, maxBufferLength: 10 })
      hls.loadSource(url)
      hls.attachMedia(v)
    } else v.src = url // Safari lo reproduce solo
    void v.play().catch(() => {})
  })
  return v
}

export const closeStream = () => {
  hls?.destroy()
  hls = null
  video?.remove()
  video = null
}

// Por cuadro, en la escena del anfiteatro: sube el cuadro del video si toca. true si la pantalla tiene video
let tex: WebGLTexture | null = null
let texGl: WebGLRenderingContext | null = null
let last = 0
let lastTime = -1
let texW = 0
let texH = 0
let shown = false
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
    shown = false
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
    } catch {
      shown = false // sin CORS el cuadro no se puede leer: queda la estática
    }
    gl.activeTexture(gl.TEXTURE0)
  }
  return shown
}
