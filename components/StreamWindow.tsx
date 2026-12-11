"use client"

// "ver el stream" en el anfiteatro: una ventanita de tropi.OS con el video del stream nítido y con sonido.
// Es el mismo <video> que la pantalla de la escena dibuja en ASCII (ascii3d/stream.ts): se muestra acá
// mientras la ventana está abierta y al cerrarla vuelve a esconderse (el sonido sigue mientras se esté en la sala).
// Sale chica en una esquina, se arrastra desde el título y viaja contigo a otras salas y al 2D hasta que la cierras
import { useEffect, useRef } from "react"
import OsIcon from "./OsIcon"
import PixelIcon from "./PixelIcon"
import { openStream, pinStream, streamVideo } from "./ascii3d/stream"
import { useLang } from "./lang"
import { useDragWindow } from "./useDragWindow"

export default function StreamWindow({ onClose }: { onClose: () => void }) {
  const lang = useLang()
  const win = useDragWindow()
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const v = openStream()
    pinStream(true)
    const hidden = v.style.cssText
    v.style.cssText = "display:block;width:100%;aspect-ratio:16/9;background:#000"
    boxRef.current!.appendChild(v)
    // Se abrió con un toque: ahora sí puede sonar (en iPhone el volumen no se toca, solo muted)
    v.muted = false
    void v.play().catch(() => {})
    return () => {
      pinStream(false) // cerrada fuera del anfiteatro, el stream se suelta (TropicalSadnessLanding)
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
      style={win.style}
      className="ts-win ts-win--float ts-os absolute right-2 top-16 z-40 flex w-[min(20rem,calc(100%-1rem))] flex-col sm:w-[24rem]"
    >
      <div
        {...win.handle}
        className="ts-win-title ts-bold cursor-move touch-none select-none"
      >
        <OsIcon name="tv" />
        <p id="ts-stream-title" className="min-w-0 flex-1 truncate">
          {lang === "en" ? "amphitheater · live" : "anfiteatro · en vivo"}
        </p>
        <button type="button" onClick={onClose} aria-label={lang === "en" ? "Close" : "Cerrar"} className="ts-win-ctl">
          <PixelIcon name="close" className="h-2 w-2" />
        </button>
      </div>
      <div ref={boxRef} className="ts-inset m-1.5 bg-black" />
    </div>
  )
}
