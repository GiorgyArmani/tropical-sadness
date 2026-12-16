// Motor · cámara: dónde está, hacia dónde mira, cuánto abre el lente y qué ve, en ASCII.
//
// Dos maneras de ubicarla:
//   orbit()       -> gira alrededor de un punto (las escenas tipo maqueta), con dolly zoom
//   firstPerson() -> parada en un lugar mirando hacia un lado (las escenas para caminar)
// Lo que pide el visitante (want) se persigue suave en smooth(). project() pasa un punto del mundo
// a la pantalla con la misma cuenta que el shader, para poner botones encima de las cosas.
// shoot() saca la foto: la GPU dibuja la escena y la película (ascii.ts) la revela en caracteres.

import type { AsciiFilm, AsciiLook } from "./ascii"
import { avatarTarget, edgePass, finePass, holdTarget, type CellRect } from "./edges"
import { bindAvatarHead } from "./avatars"
import type { Program } from "./shader"

export type V3 = [number, number, number]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

export const GLSL_CAMERA = /* glsl */ `
uniform vec3 uRo; // posición
uniform vec3 uFw; // adelante
uniform vec3 uRt; // derecha
uniform vec3 uUp; // arriba
uniform float uTan; // tan(fov / 2)
`

// El lente del dolly zoom: alejado es casi plano (todo se ve 2D); al acercarse se abre y aparece la
// profundidad; pasado 1, la cámara ya no abre más: avanza hacia adentro.
export type Lens = { fovFlat: number; fovWide: number; zoomMax: number }
export const dolly = (zoom: number, frame: number, lens: Lens) => {
  const zz = Math.min(zoom, lens.zoomMax)
  const z1 = Math.min(zz, 1)
  const fov = ((lens.fovFlat + (lens.fovWide - lens.fovFlat) * z1 * z1) * Math.PI) / 180
  const tan = Math.tan(fov / 2)
  const inside = Math.max(0, zz - 1) / (lens.zoomMax - 1)
  return { tan, dist: (frame / tan) * (1 - inside * 0.85) }
}

export type LookLimits = { yaw: number; yawRange?: [number, number]; pitchRange: [number, number] }

export class Camera {
  // Lo que pide el visitante
  want = { yaw: 0, pitch: 0, zoom: 0 }
  // Lo que se muestra, que lo persigue
  yaw = 0
  pitch = 0
  zoom = 0
  pos: V3 = [0, 0, 0]
  fw: V3 = [0, 0, -1]
  rt: V3 = [1, 0, 0]
  up: V3 = [0, 1, 0]
  tan = 1
  // La sala guardada para cuando la cámara está quieta: con qué programa, tamaño y cámara se dibujó, y cuándo
  private kept: { p: Program; w: number; h: number; pos: V3; fw: V3; up: V3; tan: number; at: number } | null = null
  held = false // el último shoot() copió la sala guardada en vez de calcularla
  readMs = 0 // cuánto esperó el último shoot() leyendo de la GPU y cuánto tardó en revelar (el panel de ?perf=1)
  filmMs = 0

  // Salta a una vista sin transición (al llegar a una escena)
  reset(yaw: number, pitch: number, zoom = 0, wantZoom = zoom) {
    this.want = { yaw, pitch, zoom: wantZoom }
    this.yaw = yaw
    this.pitch = pitch
    this.zoom = zoom
  }

  smooth(zoomK = 0.1, viewK = 0.12) {
    this.zoom += (this.want.zoom - this.zoom) * zoomK
    this.yaw += (this.want.yaw - this.yaw) * viewK
    this.pitch += (this.want.pitch - this.pitch) * viewK
  }

  // Arrastrar para mirar: dx, dy en píxeles
  look(dx: number, dy: number, lim: LookLimits) {
    const w = this.want
    w.yaw -= dx * 0.005
    if (lim.yawRange) w.yaw = Math.min(Math.max(w.yaw, lim.yaw + lim.yawRange[0]), lim.yaw + lim.yawRange[1])
    w.pitch = Math.min(Math.max(w.pitch + dy * 0.004, lim.pitchRange[0]), lim.pitchRange[1])
  }

  // Gira alrededor de target a dist metros (yaw 0 = mirando hacia -z)
  orbit(target: V3, yaw: number, pitch: number, dist: number, tan: number) {
    this.pos = [
      target[0] + dist * Math.cos(pitch) * Math.sin(yaw),
      target[1] + dist * Math.sin(pitch),
      target[2] + dist * Math.cos(pitch) * Math.cos(yaw),
    ]
    this.fw = norm(sub(target, this.pos))
    this.tan = tan
    this.basis()
  }

  // Parada en pos, mirando hacia yaw (0 = -z) con la inclinación pitch. roll: ladeo de la cabeza
  // en radianes (positivo = hacia la derecha), para golpes y tropiezos
  firstPerson(pos: V3, yaw: number, pitch: number, fovDeg: number, roll = 0) {
    this.pos = pos
    this.fw = norm([-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)])
    this.tan = Math.tan((fovDeg * Math.PI) / 360)
    this.basis()
    if (roll) {
      const c = Math.cos(roll)
      const s = Math.sin(roll)
      const [rt, up] = [this.rt, this.up]
      this.rt = [rt[0] * c - up[0] * s, rt[1] * c - up[1] * s, rt[2] * c - up[2] * s]
      this.up = [up[0] * c + rt[0] * s, up[1] * c + rt[1] * s, up[2] * c + rt[2] * s]
    }
  }

  // Derecha y arriba a partir de adelante (llamar si se toca pos o fw a mano)
  basis() {
    this.rt = norm(cross(this.fw, [0, 1, 0]))
    this.up = cross(this.rt, this.fw)
  }

  // Un punto del mundo en la pantalla: x, y en unidades de alto de pantalla desde el centro
  // (y hacia arriba). null si queda detrás de la cámara.
  project(p: V3): { x: number; y: number } | null {
    const d = sub(p, this.pos)
    const z = dot(d, this.fw)
    if (z <= 0.2) return null
    const k = 1 / (z * 2 * this.tan)
    return { x: dot(d, this.rt) * k, y: dot(d, this.up) * k }
  }

  // Saca la foto con el programa de la escena (ya en uso y con sus uniforms puestos) y la revela en
  // ASCII sobre la película. staticAmt: cuánta estática la tapa; tick: el reloj de la estática.
  // avatars: el recuadro de celdas donde están los avatares, para la capa fina (null si no hay).
  // avp: el programa de los avatares (con sus uniforms puestos), o null si no hay nadie que mostrar.
  // holdMs: con la cámara quieta, cada cuántos ms se vuelve a calcular la sala (0: en todos los cuadros)
  shoot(p: Program, film: AsciiFilm, look: AsciiLook, staticAmt = 0, tick = 0, avatars: CellRect | null = null, avp: Program | null = null, holdMs = 0) {
    const gl = p.gl
    const { cols, rows, sub } = film
    const pass = edgePass(gl)
    const fine = film.fine
    const fp = fine ? finePass(gl) : null
    // Se revela la foto del cuadro anterior: la GPU ya la terminó y leerla no hace esperar (la
    // película va un cuadro atrás, 33 ms, que no se nota). Recién después se saca la de ahora
    const t0 = performance.now()
    const got = pass.read(cols, rows, film.pixels)
    const rect = got && fp && fine ? fp.readRect(cols * 2, rows * 2, fine.pixels) : null
    const t1 = performance.now()
    if (got) film.develop(look, staticAmt, tick, rect)
    else film.clear()
    this.readMs = t1 - t0
    this.filmMs = performance.now() - t1
    const mark = !!avp && !!avatars && film.fineActive
    const big = !!avp && film.bigAvatars // los avatares en letra grande (el look críptico): solo hace falta la marca
    if (avp) {
      // Primero los avatares, a su imagen: con la capa fina, a su resolución (dos píxeles por celda) y
      // solo en el recuadro; si no, a la de la escena. Lo demás queda en cero (nada)
      const s = mark ? 2 : sub
      const at = avatarTarget(gl)
      at.begin(cols, rows, s)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (mark) at.begin(cols, rows, s, avatars)
      avp.use()
      avp.f2("uRes", cols * s, rows * s)
      avp.f1("uAspect", film.cw / film.lh)

      avp.i1("uLoops", 99)
      bindAvatarHead(avp)
      this.upload(avp)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.disable(gl.SCISSOR_TEST)
      p.use()
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, at.sceneTex)
      gl.activeTexture(gl.TEXTURE0)
    }
    // Siempre en la unidad 1 (y la sala guardada en la 3): sin asignar apuntarían a la 0, la imagen donde
    // se dibuja la escena (WebGL no dibuja)
    p.i1("uAvTex", 1)
    p.i1("uPrev", 3)
    p.f2("uRes", cols * sub, rows * sub)
    p.f1("uAspect", film.cw / film.lh) // las celdas no son cuadradas
    p.f1("uCrease", film.creases ? 1 : 0)
    p.f1("uAvMark", mark || big ? 1 : 0)
    p.f1("uAvOnly", 0)
    p.f1("uCell", sub)
    p.i1("uLoops", 99)
    this.upload(p)
    // Con la cámara quieta la sala no se calcula en cada cuadro: cada holdMs se dibuja sin avatares a una
    // imagen guardada y, en todos, el shader la copia y solo calcula los píxeles donde hay un avatar
    // (uHold). Los avatares siguen a todo ritmo; lo que se mueve en la sala (el agua, el fuego), a ese paso
    const w = cols * sub
    const h = rows * sub
    const k = this.kept
    const near = (a: V3, b: V3) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-3
    const still = holdMs > 0 && !!k && k.p === p && k.w === w && k.h === h && Math.abs(k.tan - this.tan) < 1e-3 && near(k.pos, this.pos) && near(k.fw, this.fw) && near(k.up, this.up)
    const now = performance.now()
    if (!still || now - k.at >= holdMs) {
      // Se mide contra la cámara de la última sala guardada (no la del cuadro anterior): lo que se corre
      // despacio también termina contando como movimiento
      this.kept = { p, w, h, pos: [...this.pos], fw: [...this.fw], up: [...this.up], tan: this.tan, at: still ? now : -Infinity }
      if (still) {
        const ht = holdTarget(gl)
        ht.begin(cols, rows, sub)
        gl.activeTexture(gl.TEXTURE3)
        gl.bindTexture(gl.TEXTURE_2D, pass.sceneTex) // cualquiera menos la propia: WebGL no dibuja en una imagen que el programa puede leer
        p.f1("uAvOn", 0)
        p.f1("uHold", 0)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.bindTexture(gl.TEXTURE_2D, ht.sceneTex)
        gl.activeTexture(gl.TEXTURE0)
      }
    }
    this.held = still
    p.f1("uAvOn", avp ? 1 : 0)
    p.f1("uHold", still ? 1 : 0)
    // La escena va a una imagen aparte de sub x sub píxeles por celda; edges.ts la resume en celdas
    pass.begin(cols, rows, sub)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    pass.render(cols, rows, sub, mark || (big ? 2 : false))
    if (mark && fp && avatars) {
      // La capa fina: el recuadro de los avatares a dos píxeles por celda gruesa, por lado. Con el 2x2
      // la escena ya está a esa resolución y se reusa; si no, se vuelve a dibujar solo ese recuadro
      // (con un píxel de más alrededor: los bordes miran a los vecinos), y solo donde hay avatares cerca
      const C = cols * 2
      const R = rows * 2
      const r = { c0: avatars.c0 * 2, r0: avatars.r0 * 2, c1: avatars.c1 * 2, r1: avatars.r1 * 2 }
      if (sub === 2) fp.render(C, R, 1, true, r, pass.sceneTex)
      else {
        fp.begin(C, R, 1, { c0: Math.max(r.c0 - 1, 0), r0: Math.max(r.r0 - 1, 0), c1: Math.min(r.c1 + 1, C), r1: Math.min(r.r1 + 1, R) })
        p.use()
        p.f2("uRes", C, R)
        p.f1("uAvOnly", 1)
        p.f1("uCell", 2)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        fp.render(C, R, 1, true, r)
      }
    }
    p.use() // el programa de la escena sigue en uso para el cuadro que viene
  }

  upload(p: Program) {
    p.f3("uRo", this.pos)
    p.f3("uFw", this.fw)
    p.f3("uRt", this.rt)
    p.f3("uUp", this.up)
    p.f1("uTan", this.tan)
  }
}
