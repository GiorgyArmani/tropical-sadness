"use client"

// El avatar que se está armando, con el mismo motor ASCII que las salas: un vestidor oscuro con un
// foco de arriba y un contraluz del color de su brillo. Gira solo hasta que se lo arrastra: ahí queda donde se suelta.

import { useEffect, useRef } from "react"
import { AsciiFilm } from "./engine/ascii"
import { LOOK_COLORS, uploadAvatars, withAvatars, type Avatar, type Look } from "./engine/avatars"
import { Camera } from "./engine/camera"
import { LightRig } from "./engine/lighting"
import { createShaderCache, fullscreenTriangle, type ShaderSource } from "./engine/shader"
import { AVATAR_PASS, buildAvatarShader, buildShader } from "./world"

const VESTIDOR: ShaderSource = {
  id: "vestidor",
  glsl: /* glsl */ `
#define FOG 0.03
#define MAXD 30.0
vec2 map(vec3 p) {
  // Una plataforma redonda apenas levantada sobre el piso
  float stage = max(length(p.xz) - 0.9, p.y);
  return vec2(min(p.y + 0.06, max(stage, -p.y - 0.06)), 1.0);
}
vec3 sky(vec3 rd) { return mix(vec3(0.02, 0.015, 0.04), vec3(0.09, 0.05, 0.14), clamp(rd.y * 0.6 + 0.5, 0.0, 1.0)); }
vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  return vec3(0.42, 0.38, 0.52) * (lighting(p, n, rd, 0.0) * ao + 0.03);
}
`,
}

const FPS = 30
const CAM_TAN = Math.tan((24 * Math.PI) / 360)
const SHOT_FRAME = 20 // la foto se saca con la figura ya dibujada y un poco girada

// onShot: si se pasa, recibe una sola vez una foto (JPEG, como data URL) de la figura. Es la que va en el
// correo de bienvenida (WelcomeMail). bust: la cámara se acerca a la cara y los hombros
export default function AvatarPreview({ look, className = "", onShot, bust = false }: { look: Look; className?: string; onShot?: (jpeg: string) => void; bust?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLCanvasElement>(null)
  const fineRef = useRef<HTMLCanvasElement>(null) // la capa fina del avatar (ascii.ts)
  const layerRef = useRef<HTMLDivElement>(null)
  const lookRef = useRef(look)
  const shotRef = useRef(onShot)
  const bustRef = useRef(bust)
  useEffect(() => {
    lookRef.current = look
    shotRef.current = onShot
    bustRef.current = bust
  }, [look, onShot, bust])

  useEffect(() => {
    const canvas = canvasRef.current!
    const text = textRef.current!
    const layer = layerRef.current!
    const gl = document.createElement("canvas").getContext("webgl", { premultipliedAlpha: false, antialias: false, alpha: true, preserveDrawingBuffer: true })
    if (!gl) return
    fullscreenTriangle(gl)
    const phone = window.matchMedia("(pointer: coarse)").matches || /Android/i.test(navigator.userAgent)
    const shaders = createShaderCache<ShaderSource>(gl, (s) => buildShader(withAvatars(s.glsl)))
    const avShaders = createShaderCache(gl, buildAvatarShader)
    // El mismo look críptico de las salas (pedido del 15/12: el editor también, y en el celular también)
    const film = new AsciiFilm(canvas, text, null, phone, fineRef.current, null, true)
    film.resize()
    const camera = new Camera()
    const rig = new LightRig()
    rig.shadows = !phone
    const avatar: Avatar = { pos: [0, 0, 0], yaw: Math.PI, look: lookRef.current, walk: 0, phase: 0, seed: 1 }
    const start = performance.now()
    let yaw = 0.5
    let spin = 0.35 // radianes por segundo; al arrastrar se frena para siempre y se gira a mano
    let last = 0
    let frame = 0
    let shown = 0 // cuadros con la figura, para la foto
    let near = bustRef.current ? 1 : 0 // 0 el cuerpo entero, 1 el busto: la cámara va de uno a otro sin saltar

    let drag: { x: number } | null = null
    const onDown = (e: PointerEvent) => {
      drag = { x: e.clientX }
      layer.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      if (!drag) return
      yaw -= (e.clientX - drag.x) * 0.012
      drag.x = e.clientX
      spin = 0
    }
    const onUp = () => {
      drag = null
    }
    layer.addEventListener("pointerdown", onDown)
    layer.addEventListener("pointermove", onMove)
    layer.addEventListener("pointerup", onUp)
    layer.addEventListener("pointercancel", onUp)

    const draw = (now: number) => {
      const t = (now - start) / 1000
      const tick = Math.floor(now / 50)
      if (film.stale()) film.resize()
      if (!shaders.ready(VESTIDOR, !shaders.parallel) || !avShaders.ready(AVATAR_PASS, !shaders.parallel)) {
        film.drawStatic(1, tick)
        return
      }
      const program = shaders.get(VESTIDOR.id)
      const avp = avShaders.get(AVATAR_PASS.id)
      if (!program) return
      yaw += spin / FPS
      avatar.look = lookRef.current
      const glow = LOOK_COLORS.glow[avatar.look.glow].rgb
      rig.set({
        ambient: [0.04, 0.035, 0.06],
        lights: [
          { type: "spot", pos: [0.4, 3.4, 1.4], dir: [-0.12, -1, -0.4], angle: 0.5, softness: 0.5, range: 8, falloff: 0.05, color: [1, 0.96, 0.92], intensity: 2.6, shadow: true },
          { type: "point", pos: [0, 1.7, -1.6], range: 5, falloff: 0.3, color: glow, intensity: 1.6 },
        ],
      })
      // Los mismos uniforms a los avatares (su programa) y a la escena, que queda en uso
      for (const p of avp ? [avp, program] : [program]) {
        p.use()
        p.f1("uTime", t)
        p.f3("uSkyTop", [0.09, 0.05, 0.14])
        p.f3("uSkyHor", [0.05, 0.03, 0.08])
        p.f1("uLight", 0.25)
        p.f3("uSunDir", [0.3, 0.8, 0.5])
        p.f3("uLightCol", [0.8, 0.8, 1])
        rig.upload(p)
        uploadAvatars(p, [avatar])
      }
      // Entra de pies a aureola, también el espectro que flota y las alas abiertas; de cerca, la cara y los hombros
      near += ((bustRef.current ? 1 : 0) - near) * 0.2
      camera.orbit([0, 1.12 + 0.36 * near, 0], yaw, 0.1 - 0.07 * near, 5.6 - 3.7 * near, CAM_TAN)
      camera.shoot(program, film, { exposure: 1.25, saturation: 0.8, grade: 0.12, detail: "fine" }, 0, tick, { c0: 0, r0: 0, c1: film.cols, r1: film.rows }, avp)
      // La foto se copia acá mismo: las letras las estampa la GPU y, pasado el cuadro, ese lienzo ya está en blanco
      if (shotRef.current && ++shown === SHOT_FRAME) {
        const out = document.createElement("canvas")
        out.width = text.width
        out.height = text.height
        const ctx = out.getContext("2d")!
        ctx.fillRect(0, 0, out.width, out.height)
        ctx.drawImage(text, 0, 0)
        if (fineRef.current) ctx.drawImage(fineRef.current, 0, 0, out.width, out.height)
        shotRef.current(out.toDataURL("image/jpeg", 0.85))
      }
    }
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      if (now - last < 1000 / FPS - 3) return
      // Escondida (pestaña logros del avatar): no se dibuja ni se redimensiona a cero
      if (!layer.clientWidth) return
      last = now
      draw(now)
    }
    frame = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(frame)
      layer.removeEventListener("pointerdown", onDown)
      layer.removeEventListener("pointermove", onMove)
      layer.removeEventListener("pointerup", onUp)
      layer.removeEventListener("pointercancel", onUp)
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      film.dispose()
    }
  }, [])

  return (
    <div className={`relative overflow-hidden bg-black ${className}`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <canvas ref={textRef} className="absolute inset-0 h-full w-full" />
        <canvas ref={fineRef} className="absolute inset-0 h-full w-full" />
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
        <div className="ascii-scanlines absolute inset-0" />
      </div>
      <div ref={layerRef} aria-hidden="true" className="absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing" />
    </div>
  )
}
