"use client"

// "ver el stream" en el anfiteatro: una ventana de tropi.OS con el video del stream nítido y con sonido.
// Es el mismo <video> que la pantalla de la escena dibuja en ASCII (ascii3d/stream.ts): se muestra acá
// mientras la ventana está abierta y al cerrarla vuelve a esconderse, silenciado
import { useEffect, useRef } from "react"
import OsIcon from "./OsIcon"
import PixelIcon from "./PixelIcon"
import { openStream, streamVideo } from "./ascii3d/stream"
import { useLang } from "./lang"

export default function StreamWindow({ onClose }: { onClose: () => void }) {
  const lang = useLang()
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const v = openStream()
    const hidden = v.style.cssText
    v.style.cssText = "display:block;width:100%;aspect-ratio:16/9;background:#000"
    boxRef.current!.appendChild(v)
    // Se abrió con un toque: ahora sí puede sonar (en iPhone el volumen no se toca, solo muted)
    v.muted = false
    void v.play().catch(() => {})
    return () => {
      v.muted = true
      v.style.cssText = hidden
      if (streamVideo() !== v) return v.remove() // se salió de la sala: el stream ya se soltó
      document.body.appendChild(v)
      void v.play().catch(() => {})
    }
  }, [])

  return (
    <div
      role="dialog"
      aria-labelledby="ts-stream-title"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="ts-win ts-win--float ts-os absolute left-1/2 top-1/2 z-40 flex w-[min(40rem,calc(100%-1rem))] -translate-x-1/2 -translate-y-1/2 flex-col"
    >
      <div className="ts-win-title ts-bold">
        <OsIcon name="tv" />
        <p id="ts-stream-title" className="min-w-0 flex-1 truncate">
          {lang === "en" ? "amphitheater · live" : "anfiteatro · en vivo"}
        </p>
        <button type="button" autoFocus onClick={onClose} aria-label={lang === "en" ? "Close" : "Cerrar"} className="ts-win-ctl">
          <PixelIcon name="close" className="h-2 w-2" />
        </button>
      </div>
      <div ref={boxRef} className="ts-inset m-2 bg-black" />
    </div>
  )
}
