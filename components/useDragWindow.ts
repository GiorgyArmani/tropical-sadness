"use client"

// Ventanas de tropi.OS que se arrastran desde el título (stream, chat, inmail, avatar).
// Se mueven con un translate encima de donde las pone su CSS, así cada una conserva su sitio de partida
import { useRef, useState, type PointerEvent } from "react"

export function useDragWindow() {
  const [off, setOff] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; r: DOMRect; a: DOMRect; o: { x: number; y: number } } | null>(null)
  // Siempre dentro de su recuadro; si la ventana es más grande, manda el borde de arriba/izquierda (el título queda a mano)
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max))
  const drop = () => void (drag.current = null)

  const handle = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if ((e.target as HTMLElement).closest("button, input, a")) return
      const win = e.currentTarget.closest<HTMLElement>(".ts-win")!
      const a = win.offsetParent?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight)
      drag.current = { x: e.clientX, y: e.clientY, r: win.getBoundingClientRect(), a, o: off }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const d = drag.current
      if (!d) return
      const left = clamp(d.r.left + e.clientX - d.x, d.a.left, d.a.right - d.r.width)
      const top = clamp(d.r.top + e.clientY - d.y, d.a.top, d.a.bottom - d.r.height)
      setOff({ x: d.o.x + left - d.r.left, y: d.o.y + top - d.r.top })
    },
    onPointerUp: drop,
    onPointerCancel: drop,
  }
  return { style: { transform: `translate(${off.x}px, ${off.y}px)` }, handle }
}
