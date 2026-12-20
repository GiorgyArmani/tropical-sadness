// Motor · película ASCII: lo que la cámara ve, revelado en caracteres.
//
// La GPU dibuja la escena y la resume en un píxel por celda de texto, con el trazo de cada celda ya
// decidido (edges.ts). Acá cada celda se vuelve un carácter: la luz elige qué tan lleno es, los
// bordes eligen la dirección del trazo (- / | \) y el color se insinúa con la paleta de la isla.
// Las letras las estampa la GPU (glyphs.ts); si no puede, se escriben con fillText como antes.
// La cámara la usa en Camera.shoot().
//
// Dos niveles de detalle:
//   "classic" -> 12 escalones de luz y trazos en siluetas y esquinas (donde la superficie dobla)
//   "fine"    -> 19 escalones y trazos también donde la luz cambia de golpe (el borde de un charco
//                de luz, el marco de una ventana encendida, el tubo contra el techo)
//
// La capa fina de los avatares: una película hija, con celdas de la mitad de tamaño, revela solo el
// recuadro donde están (finePass en edges.ts) y se dibuja en su propio lienzo, encima. Donde toca un
// avatar, la celda gruesa queda vacía y la cubren sus cuatro celdas finas: el avatar sale con cuatro
// veces más letras que el resto de la escena. Es un extra de calidad: en el celular arranca apagado.

import { clamp, dirChar, hash, ramp, rgb } from "../../ascii/math"
import { AV_BIT, EDGE_MASK, EDGE_NONE, EMPTY_BIT, GLOW_BIT, RIM_BIT, SIDE_BIT, type CellRect } from "./edges"
import { GlyphGL } from "./glyphs"

export type AsciiDetail = "classic" | "fine"

export type AsciiLook = {
  exposure: number // cuánta luz recibe el ASCII (1 normal)
  saturation?: number // cuánto color pasa (0 gris, 1 todo; 0.5 por defecto)
  grade?: number // cuánto se tiñe con la paleta de la isla (0.45 por defecto)
  detail?: AsciiDetail // "fine" por defecto
}

const RAMPS: Record<AsciiDetail, string> = {
  classic: " .,:;-=+*#%@",
  fine: " .`',:;-~=+*ox%#&8@",
}
// Qué tanto tiene que cambiar la luz entre vecinos para que se trace un borde (modo fino)
const LIGHT_EDGE = 0.32

// Los trazos, en el orden de los votos. La dirección sale de dirChar (math.ts)
const STROKES = "-/|\\"
// Letras con la tinta cargada hacia un lado, para las celdas donde la luz cae en una mitad (ver measureInk).
// Sin los trazos: esos quedan para los bordes
const SHAPES = "\"^_TYVPFLJ7()[]!<>bdqpuvn"
// Cuánta de la luz de la celda queda del lado oscuro al buscar la letra con forma
const SHAPE_LOW = 0.25
const strokeOf = (dx: number, dy: number) => STROKES.indexOf(dirChar(dx, dy))
const NONE = -1
const CREASE = 4 // esquina sin dirección todavía: la decide la votación
const HOLD = 0.85 // cuánto (en escalones de la rampa) tiene que moverse la luz para cambiar de letra
const KNEE = 0.6 // desde qué luz lo claro se comprime en vez de recortarse (ver reveal)

const FONT_PX = 8 // letra chica: más celdas, más detalle
const CRYPTIC_PX = 6 // la letra del escenario en el look críptico en la compu (ver cryptic); los avatares van al doble
const AVATAR_PX = 12 // la letra de los avatares en el look críptico (en el celular, 11): bloques de celdas, ver blocks
const FONT_PX_SMALL = 7 // en pantallas angostas
const FONT_PX_PHONE = 4 // en el celular, lo más chica que llega (arranca un punto más grande: ver coarse). Era 5: costaba distinguir cosas (15/12)
const MAX_CELLS = 70000
const MAX_COARSE = 4

// La paleta de la isla: de la sombra a la luz, azul profundo -> violeta -> rosa -> naranja -> arena
const GRADE: [number, number, number][] = [
  [16, 30, 92],
  [96, 40, 150],
  [235, 80, 170],
  [255, 150, 70],
  [255, 228, 120],
]
const gradeAt = (v: number): [number, number, number] => {
  const x = clamp(v, 0, 0.999) * (GRADE.length - 1)
  const i = Math.floor(x)
  const f = x - i
  const a = GRADE[i]
  const b = GRADE[i + 1]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

// Cuánta luz tiene un píxel para el ASCII. Con el brillo percibido solo, una luz roja o azul pura
// queda casi negra (el rojo vale un 30% del blanco) y la habitación se pierde: por eso cuenta
// también el canal más fuerte. Los colores parejos (amarillo, blanco, gris) quedan igual.
const lightOf = (R: number, G: number, B: number) => Math.max(0.299 * R + 0.587 * G + 0.114 * B, 0.6 * Math.max(R, G, B)) / 255

// Todas las letras que se usan, en el atlas de la GPU. La 0 es la celda vacía
const GLYPHS = [...new Set(" " + RAMPS.fine + RAMPS.classic + STROKES + "@o" + SHAPES)].join("")
const GLYPH_OF = new Map([...GLYPHS].map((ch, i) => [ch, i]))
// El número de letra de cada escalón y de cada trazo, ya resuelto: buscarlo por celda (cadena + Map) era
// una parte grande del revelado, que en un teléfono es lo que más cuesta de cada cuadro
const glyphsOf = (s: string) => [...s].map((ch) => GLYPH_OF.get(ch) ?? 0)
const STROKE_GLYPHS = glyphsOf(STROKES)
const GLOW_GLYPHS = glyphsOf("@o")
const SHAPE_GLYPHS = glyphsOf(SHAPES)
// x^0.85 (la curva de los medios tonos) en una tabla: entre dos entradas se interpola
const CURVE_N = 1024
const CURVE = Float32Array.from({ length: CURVE_N + 2 }, (_, i) => Math.pow(Math.min(i / CURVE_N, 1), 0.85))
const FONT = (px: number) => `${px}px ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace`

// La estática: letras grises en tres tonos, de una hoja fija corrida unas celdas al azar en cada cuadro
const STATIC_TONES = [0.45, 0.7, 0.95]
const STATIC_RGB = [200, 205, 215]
const STATIC_PAD = 8

// Lo que decide la calidad automática (adapt), para guardarlo por sala y volver a ello (Ascii3D.tsx).
// floor: la letra no se achica por debajo de ese agrandado; no*: ya se probó en esa sala y no alcanzó
export type Quality = { coarse: number; floor: number; sub: number; fine: boolean; creases: boolean; noSub: boolean; noFine: boolean; noCreases: boolean }

export class AsciiFilm {
  W = 0 // tamaño en px de CSS
  H = 0
  cw = 5 // ancho y alto de una celda
  lh = 8
  cols = 0
  rows = 0
  pixels = new Uint8Array(0) // de la GPU, de abajo hacia arriba: RGB color, A trazo y brillo (edges.ts)
  sub = 1 // píxeles de escena por celda, por lado (2 = bordes y color a más resolución)
  px = 8 // tamaño de la letra
  private big = 1 // celdas por lado de la letra grande de los avatares (ver blocks); 1: no hay
  readonly fine: AsciiFilm | null = null // la capa fina de los avatares (la película hija)
  private cover = new Uint8Array(0) // celdas gruesas tapadas por la capa fina en este cuadro
  fineOn: boolean // la calidad automática la apaga si no alcanza (y en el celular la prende si sobra)
  private fineFailed = false
  private lastRect: CellRect | null = null // en la hija: lo que dibujó en el cuadro anterior
  private lum = new Float32Array(0)
  private expo = new Float32Array(0) // la luz de cada celda ya expuesta y sin recortar (puede pasarse de 1)
  private raw = new Int8Array(0) // borde de cada celda antes de votar
  private edge = new Int8Array(0) // borde ya votado
  private held = new Uint8Array(0) // el escalón de la rampa que mostró cada celda en el cuadro anterior (255: ninguno)
  private coarse = 0 // calidad automática: cuántos puntos se agrandó la letra
  private floor = 0 // y lo mínimo que queda agrandada: se agrandó porque la GPU no llegaba (ver adapt)
  // Los extras. En el celular las esquinas arrancan apagadas y las prende la calidad automática si sobra
  // tiempo; el 2x2 no se usa nunca: cuadruplica el trabajo de la GPU (los celulares se caían al pasar puertas)
  creases: boolean // buscar esquinas en el shader
  private creasesFailed = false // ya se probó y fue lento: no se vuelve a intentar
  private subFailed: boolean // lo mismo para el 2x2
  private cells = new Uint8Array(0) // lo que se dibuja: por celda RGB y número de letra (filas desde arriba)
  private halo = new Uint8Array(0) // el fondo de cada celda (RGB): solo lo muy claro y lo que brilla (glyphs.ts)
  private glyphs: GlyphGL
  private octx: CanvasRenderingContext2D // el lienzo de encima (la lluvia, y las letras si no hay GPU)
  private overlaySized = false // el lienzo de encima solo ocupa memoria si alguien lo usa
  private overlayDirty = false
  private font = ""
  private gctx: CanvasRenderingContext2D | null
  private glowTick = 0
  // La tinta de cada letra (idea de living-ascii): qué fracción de la celda enciende con la letra del tamaño
  // actual. Las rampas se ordenan con ella (a ojo, con letra de 5-8 px, algunos escalones quedaban al revés)
  // y el color de cada celda la compensa, para que de lejos la luz suba pareja y no a saltos
  private ink = new Float32Array(GLYPHS.length).fill(1)
  private rampG = { fine: glyphsOf(RAMPS.fine), classic: glyphsOf(RAMPS.classic) }
  private rampInk = { fine: new Float32Array(RAMPS.fine.length).fill(1), classic: new Float32Array(RAMPS.classic.length).fill(1) }
  private strokeInk = 1 // la tinta media de los cuatro trazos
  // La letra con forma de cada escalón: cuatro tiras seguidas (luz arriba, abajo, a la izquierda, a la derecha)
  private shapeG = { fine: new Uint8Array(RAMPS.fine.length * 4), classic: new Uint8Array(RAMPS.classic.length * 4) }

  constructor(
    readonly canvas: HTMLCanvasElement, // el lienzo de encima: mide la pantalla y recibe la lluvia
    textCanvas: HTMLCanvasElement, // donde la GPU estampa las letras (debajo del anterior)
    readonly glowCanvas: HTMLCanvasElement | null = null,
    readonly phone = false, // en el celular el color sale un poco más fuerte (la pantalla muestra más oscuro)
    fineCanvas: HTMLCanvasElement | null = null, // donde se estampa la capa fina (sin él, no hay capa fina)
    private readonly parent: AsciiFilm | null = null,
    // El look críptico (pedido del equipo, 15/12: con la letra chica y la capa fina los avatares se veían "muy
    // anime"): el de antes, que era el nivel más bajo de la calidad automática. Sin 2x2, sin capa fina, sin
    // esquinas ni fondo de celda, y el rango de color de antes. Los avatares van en letra de ~12 px y el
    // escenario en letra chica, para que las salas tengan más detalle (16/12; en el celular ya era así)
    readonly cryptic = false,
  ) {
    this.octx = canvas.getContext("2d")!
    this.glyphs = new GlyphGL(textCanvas)
    if (fineCanvas && !cryptic) this.fine = new AsciiFilm(canvas, fineCanvas, null, phone, null, this)
    this.fineOn = !phone && !cryptic
    this.creases = !phone && !cryptic
    this.subFailed = phone
    this.coarse = phone ? 1 : 0 // el celular arranca en 5 px y baja a 4 si sobra tiempo
    this.gctx = glowCanvas?.getContext("2d") ?? null
  }

  // Mide la pantalla y decide cuántas celdas entran
  resize() {
    const p = this.parent
    if (p) {
      // La hija: la misma pantalla con celdas de la mitad de tamaño, alineadas con las de la madre
      this.W = p.W
      this.H = p.H
      this.px = p.px / 2
      this.cw = p.cw / 2
      this.lh = p.lh / 2
      this.cols = p.cols * 2
      this.rows = p.rows * 2
      this.font = FONT(this.px)
      this.lastRect = null
    } else {
      const { canvas, octx: ctx } = this
      const W = (this.W = canvas.clientWidth)
      const H = (this.H = canvas.clientHeight)
      // El lienzo de encima se suelta: vuelve a tomar tamaño recién cuando alguien dibuja en él
      canvas.width = canvas.height = 0
      this.overlaySized = false
      this.overlayDirty = false
      if (this.glowCanvas) {
        this.glowCanvas.width = Math.ceil(W / 4)
        this.glowCanvas.height = Math.ceil(H / 4)
      }
      let px = (this.phone ? FONT_PX_PHONE : this.cryptic ? CRYPTIC_PX : W < 640 ? FONT_PX_SMALL : FONT_PX) + this.coarse
      const measure = () => {
        ctx.font = FONT(px)
        return ctx.measureText("M").width
      }
      this.cw = measure()
      // Con pantallas enormes se agranda la letra para no pasarse de celdas
      while ((W / this.cw) * (H / (px * 1.1)) > MAX_CELLS) {
        px += 1
        this.cw = measure()
      }
      this.px = px
      // El escenario conserva la letra chica (para distinguirlo) y los avatares van en letra de ~12 px
      this.big = this.cryptic ? Math.max(1, Math.round((this.phone ? AVATAR_PX - 1 : AVATAR_PX) / px)) : 1
      this.font = FONT(px)
      this.lh = Math.round(px * 1.1)
      this.cols = Math.ceil(W / this.cw)
      this.rows = Math.ceil(H / this.lh)
    }
    const n = this.cols * this.rows
    this.pixels = new Uint8Array(n * 4)
    this.lum = new Float32Array(n)
    this.expo = new Float32Array(n)
    this.raw = new Int8Array(n)
    this.edge = new Int8Array(n)
    this.held = new Uint8Array(n).fill(255)
    this.cells = new Uint8Array(n * 4)
    this.halo = new Uint8Array(n * 4)
    this.measureInk()
    const { cols, rows, cw, lh, font, W, H } = this
    this.glyphs.resize({ cols, rows, W, H, cw, lh, font, glyphs: GLYPHS })
    // La hija olvidó lo que dibujó (lastRect): se borra también del lienzo, o el último avatar queda pegado (al
    // cambiar de calidad entrando al pasillo, donde ya no se dibuja ninguno). El mismo tamaño no lo limpia solo
    if (p) this.glyphs.clear()
    if (this.fine) {
      this.cover = new Uint8Array(n)
      this.fine.resize()
    }
  }

  // Mide la tinta de cada letra dibujándolas como el atlas (a la densidad de la pantalla) y contando lo encendido
  private measureInk() {
    const k = Math.min(window.devicePixelRatio || 1, 3)
    const w = Math.ceil(this.cw * k)
    const h = Math.ceil(this.lh * k)
    const cv = document.createElement("canvas")
    cv.width = w * GLYPHS.length
    cv.height = h
    const g = cv.getContext("2d", { willReadFrequently: true })
    if (!g || !w || !h) return
    g.setTransform(k, 0, 0, k, 0, 0)
    g.font = this.font
    g.textBaseline = "top"
    g.fillStyle = "#fff"
    for (let i = 1; i < GLYPHS.length; i++) g.fillText(GLYPHS[i], (i * w) / k, 0)
    const d = g.getImageData(0, 0, cv.width, h).data
    cv.width = cv.height = 0 // el iPhone tarda en liberar lienzos
    const ink = new Float32Array(GLYPHS.length)
    // Y por cuartos de celda (arriba izquierda, arriba derecha, abajo izquierda, abajo derecha), para las letras con forma
    const quad = new Float32Array(GLYPHS.length * 4)
    const wl = Math.ceil(w / 2)
    const ht = Math.ceil(h / 2)
    for (let y = 0, i = 3; y < h; y++) {
      for (let x = 0; x < w * GLYPHS.length; x++, i += 4) {
        const gi = (x / w) | 0
        const lx = x - gi * w
        ink[gi] += d[i]
        quad[gi * 4 + (y < ht ? 0 : 2) + (lx < wl ? 0 : 1)] += d[i] / (255 * (lx < wl ? wl : w - wl) * (y < ht ? ht : h - ht))
      }
    }
    for (let i = 0; i < ink.length; i++) ink[i] /= 255 * w * h
    this.ink = ink
    for (const key of ["fine", "classic"] as const) {
      // Solo se corre una letra que tiene claramente menos tinta que la anterior (un 20%): entre "." y "`" la
      // diferencia es de milésimas y el orden a ojo se respeta
      const sorted = glyphsOf(RAMPS[key])
      for (let moved = true; moved; ) {
        moved = false
        for (let i = 1; i < sorted.length; i++) {
          if (ink[sorted[i]] >= ink[sorted[i - 1]] * 0.8) continue
          const t = sorted[i]
          sorted[i] = sorted[i - 1]
          sorted[i - 1] = t
          moved = true
        }
      }
      this.rampG[key] = sorted
      this.rampInk[key] = Float32Array.from(sorted, (gi) => ink[gi])
      // Para cada lado y cada escalón, la letra cuya tinta por cuartos más se parece a la del escalón cargada
      // hacia ese lado. Se mide, no se elige a ojo: con otra tipografía u otro tamaño cambian
      const tab = this.shapeG[key]
      const cands = [...sorted, ...SHAPE_GLYPHS]
      const L = SHAPE_LOW
      const pats = [[1, 1, L, L], [L, L, 1, 1], [1, L, 1, L], [L, 1, L, 1]]
      pats.forEach((pat, side) => {
        sorted.forEach((gi, step) => {
          const k = (ink[gi] * 2) / (1 + L)
          let best = gi
          let bd = Infinity
          for (const c of cands) {
            let dist = 0
            for (let q = 0; q < 4; q++) dist += (quad[c * 4 + q] - pat[q] * k) ** 2
            if (dist < bd) {
              bd = dist
              best = c
            }
          }
          tab[side * sorted.length + step] = best
        })
      })
    }
    this.strokeInk = STROKE_GLYPHS.reduce((t, gi) => t + ink[gi], 0) / STROKE_GLYPHS.length
  }

  // ¿Hay fondo en las celdas claras? Va con las esquinas: en el celular arranca apagado y la calidad
  // automática lo prende si sobra tiempo (la hija sigue a la madre)
  private get lit(): boolean {
    return (this.parent ?? this).creases
  }

  // ¿Van los avatares en letra grande? (ver blocks)
  get bigAvatars() {
    return this.big > 1
  }

  // ¿Se dibuja la capa fina? (la calidad automática la apaga si no alcanza)
  get fineActive() {
    return !!this.fine && this.fineOn && this.fine.glyphs.ok
  }

  // El lienzo de encima, para dibujar con 2D (la lluvia). Toma tamaño la primera vez que se pide
  get ctx() {
    const { canvas, octx } = this
    if (!this.overlaySized) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(this.W * dpr)
      canvas.height = Math.round(this.H * dpr)
      octx.setTransform(canvas.width / this.W, 0, 0, canvas.height / this.H, 0, 0)
      octx.font = this.font
      octx.textBaseline = "top"
      this.overlaySized = true
    }
    this.overlayDirty = true
    return octx
  }

  // ¿Cambió el tamaño de la pantalla desde la última medida?
  stale() {
    return this.canvas.clientWidth !== this.W || this.canvas.clientHeight !== this.H
  }

  get quality(): Quality {
    const { coarse, floor, sub, fineOn: fine, creases, subFailed: noSub, fineFailed: noFine, creasesFailed: noCreases } = this
    return { coarse, floor, sub, fine, creases, noSub, noFine, noCreases }
  }

  // Pone una calidad (la recordada de una sala, o la de antes de una prueba que no sirvió). Viene del
  // disco: se acomoda a lo que este dispositivo puede (en el celular nunca hay 2x2)
  setQuality(q: Quality) {
    const step = (v: unknown) => clamp(Math.round(Number(v) || 0), 0, MAX_COARSE)
    const coarse = Math.max(step(q.coarse), step(q.floor))
    const size = coarse !== this.coarse
    this.coarse = coarse
    this.floor = step(q.floor)
    this.sub = !this.phone && !this.cryptic && q.sub === 2 ? 2 : 1
    this.fineOn = !this.cryptic && !!q.fine
    this.creases = !this.cryptic && !!q.creases
    this.subFailed = this.phone || !!q.noSub
    this.fineFailed = !!q.noFine
    this.creasesFailed = !!q.noCreases
    if (size && this.cols) this.resize()
  }

  // Calidad automática según cuánto tardan los cuadros (ms promedio de CPU):
  //   - si tarda: se apaga el 2x2, después las esquinas (cada uno no se vuelve a probar) y recién
  //     después la letra crece un punto (menos celdas)
  //   - si sobra mucho tiempo: la letra se achica (más celdas)
  //   - si sobra algo: se prenden el 2x2 (en el celular nunca: ver arriba), la capa fina y las esquinas
  // late: los cuadros llegan tarde aunque la CPU vaya sobrada (la que no da es la GPU, que ms no mide):
  // se baja igual, y la letra que crezca por eso no vuelve a achicarse en esta sala.
  // Devuelve true si cambió.
  adapt(ms: number, late = false) {
    const room = !this.cryptic && !late && ms < (this.phone ? 14 : 20) // (el look críptico no prende extras)
    if (ms > 24 || late) {
      if (this.sub > 1) {
        this.sub = 1
        this.subFailed = true
        return true
      }
      if (this.fineOn && this.fine) {
        this.fineOn = false
        this.fineFailed = true
        return true
      }
      if (this.creases) {
        this.creases = false
        this.creasesFailed = true
        return true
      }
      if (this.coarse >= MAX_COARSE) return false
      this.coarse++
      if (late) this.floor = this.coarse
    } else if (ms < (this.phone ? 12 : 9) && this.coarse > this.floor) this.coarse--
    else if (room && this.sub === 1 && !this.subFailed) {
      this.sub = 2
      return true
    } else if (room && this.fine && !this.fineOn && !this.fineFailed) {
      this.fineOn = true
      return true
    } else if (room && !this.creases && !this.creasesFailed) {
      // Al final: en el celular, lo que sobre va primero a la capa fina de los avatares
      this.creases = true
      return true
    } else return false
    this.resize()
    return true
  }

  // Un punto que la cámara proyectó (unidades de alto de pantalla desde el centro) en px de pantalla
  toScreen(q: { x: number; y: number }) {
    const span = this.rows * this.lh
    return { x: (this.cols * this.cw) / 2 + q.x * span, y: span / 2 - q.y * span }
  }

  // Borra lo que se dibujó encima en el cuadro anterior (la lluvia)
  clear() {
    if (this.overlayDirty) this.octx.clearRect(0, 0, this.W, this.H)
    this.overlayDirty = false
  }

  // Los bordes, en dos pasos (la idea de AcerolaFX llevada a celdas):
  //   1. cada celda dice si es borde y hacia dónde va el trazo. Los saltos de profundidad y las
  //      esquinas ya los votó la GPU (edges.ts); acá se suman los saltos de luz
  //   2. votación con las 8 vecinas: el trazo sigue la dirección que más se repite alrededor, y una
  //      celda de borde sola, sin ninguna vecina que también lo sea, vuelve a ser relleno (sin puntitos)
  private findEdges(fine: boolean, { c0, r0, c1, r1 }: CellRect, near: ((c: number, r: number) => boolean) | null) {
    const { pixels, lum, raw, edge, cols, rows } = this
    const at = (c: number, r: number) => ((rows - 1 - r) * cols + c) * 4
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        const k = r * cols + c
        if (near && !near(c, r)) {
          raw[k] = NONE
          continue
        }
        const i = at(c, r)
        const gpu = pixels[i + 3] & EDGE_MASK
        raw[k] = gpu >= EDGE_NONE ? NONE : gpu // 6 y 7 no son trazos: dicen hacia dónde carga la luz (edges.ts)
        if (raw[k] !== NONE || !fine) continue
        if (lightOf(pixels[i], pixels[i + 1], pixels[i + 2]) <= 0.06) continue
        // Borde de luz: donde la luz salta de un vecino al otro, el trazo lo dibuja del lado claro
        // (así queda de una celda de ancho, no doble)
        const v = lum[k]
        // Las cuatro vecinas (en el borde de la película, la propia celda)
        const le = lum[c < cols - 1 ? k + 1 : k]
        const lw = lum[c > 0 ? k - 1 : k]
        const ls = lum[r < rows - 1 ? k + cols : k]
        const ln = lum[r > 0 ? k - cols : k]
        const lx = le - lw
        const ly = ls - ln
        const lo = Math.min(le, lw, ls, ln)
        if (Math.abs(lx) + Math.abs(ly) > LIGHT_EDGE && v > 0.3 && v - lo > LIGHT_EDGE * 0.6) raw[k] = strokeOf(-ly, lx)
      }
    }
    const R = (c: number, r: number) => (c < c0 || r < r0 || c >= c1 || r >= r1 ? NONE : raw[r * cols + c])
    const on = (c: number, r: number) => (R(c, r) !== NONE ? 1 : 0)
    const votes = [0, 0, 0, 0]
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        const k = r * cols + c
        const own = raw[k]
        edge[k] = NONE
        if (own === NONE) continue
        votes[0] = votes[1] = votes[2] = votes[3] = 0
        let near = 0
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue
            const o = R(c + dc, r + dr)
            if (o === NONE) continue
            near++
            if (o !== CREASE) votes[o]++
          }
        }
        if (!near) continue // sola: no es una línea, es ruido
        if (own === CREASE) {
          // La esquina sigue la fila de vecinas que también son borde
          votes[0] += 2 * (on(c + 1, r) + on(c - 1, r))
          votes[1] += 2 * (on(c + 1, r - 1) + on(c - 1, r + 1))
          votes[2] += 2 * (on(c, r + 1) + on(c, r - 1))
          votes[3] += 2 * (on(c - 1, r - 1) + on(c + 1, r + 1))
        } else votes[own] += 1.5 // la propia pesa más: hacen falta dos vecinas que coincidan para corregirla
        let best = own === CREASE ? 0 : own
        for (let j = 0; j < 4; j++) if (votes[j] > votes[best]) best = j
        edge[k] = best
      }
    }
  }

  // Revela los píxeles en caracteres. staticAmt: cuánta estática tapa la imagen (0..1). fineRect: el
  // recuadro (en celdas de la hija) que la capa fina leyó para este cuadro, o null si no hay
  develop(look: AsciiLook, staticAmt: number, tick: number, fineRect: CellRect | null = null) {
    const f = this.fine
    let skip: ((c: number, r: number) => boolean) | null = null
    if (f) {
      const cover = this.cover
      const cols = this.cols
      cover.fill(0)
      if (fineRect) {
        f.revealFine(look, staticAmt, tick, fineRect, cover, cols)
        skip = (c, r) => cover[r * cols + c] === 1
      } else f.blank()
    }
    this.reveal(look, staticAmt, tick, { c0: 0, r0: 0, c1: this.cols, r1: this.rows }, skip)
    this.present()
  }

  // La hija: marca qué celdas de la madre tapa un avatar y revela solo las suyas que caen en ellas
  private revealFine(look: AsciiLook, staticAmt: number, tick: number, rect: CellRect, cover: Uint8Array, pcols: number) {
    const { pixels, cols, rows } = this
    const pp = this.parent!.pixels
    const prows = this.parent!.rows
    for (let r = rect.r0; r < rect.r1; r++) {
      for (let c = rect.c0; c < rect.c1; c++) if (pixels[((rows - 1 - r) * cols + c) * 4 + 3] & AV_BIT) cover[(r >> 1) * pcols + (c >> 1)] = 1
    }
    // El recuadro abarca a todos los avatares: con la sala llena es casi toda la pantalla, y revelarlo
    // entero costaba el triple que la sala. Solo se revela junto a un avatar: sus celdas (1) y las que
    // quedan a dos gruesas o menos (2), que es hasta donde miran la luz de base y los bordes
    for (let r = rect.r0 >> 1; r < (rect.r1 + 1) >> 1; r++) {
      for (let c = rect.c0 >> 1; c < (rect.c1 + 1) >> 1; c++) {
        if (cover[r * pcols + c] !== 1) continue
        for (let y = Math.max(r - 2, 0); y <= Math.min(r + 2, prows - 1); y++) {
          for (let x = Math.max(c - 2, 0); x <= Math.min(c + 2, pcols - 1); x++) if (!cover[y * pcols + x]) cover[y * pcols + x] = 2
        }
      }
    }
    const near = (c: number, r: number) => cover[(r >> 1) * pcols + (c >> 1)] !== 0
    for (let r = rect.r0; r < rect.r1; r++) {
      for (let c = rect.c0; c < rect.c1; c++) {
        if (!near(c, r)) continue
        const i = ((rows - 1 - r) * cols + c) * 4
        if (pixels[i + 3] & AV_BIT) continue
        if (pixels[i + 3] & EMPTY_BIT) {
          // Sin dibujar (lejos de los avatares): el color de su celda gruesa, sin trazo
          const j = ((prows - 1 - (r >> 1)) * pcols + (c >> 1)) * 4
          pixels[i] = pp[j]
          pixels[i + 1] = pp[j + 1]
          pixels[i + 2] = pp[j + 2]
          pixels[i + 3] = EDGE_NONE
        }
      }
    }
    this.wipe()
    this.reveal(look, staticAmt, tick, rect, (c, r) => cover[(r >> 1) * pcols + (c >> 1)] !== 1, near)
    this.lastRect = rect
    this.present()
  }

  // La hija: borra lo que dibujó en el cuadro anterior
  private wipe() {
    const r = this.lastRect
    if (!r) return
    for (let y = r.r0; y < r.r1; y++) {
      for (let x = r.c0; x < r.c1; x++) {
        const o = (y * this.cols + x) * 4
        this.cells[o + 3] = this.halo[o] = this.halo[o + 1] = this.halo[o + 2] = 0
      }
    }
  }

  // La hija, sin avatares a la vista: queda vacía
  private blank() {
    if (!this.lastRect) return
    this.wipe()
    this.lastRect = null
    this.glyphs.clear()
  }

  // Revela el recuadro rect. skip: celdas que quedan vacías (las tapa la otra capa). near: si viene, lo
  // único que hace falta calcular (las celdas que se revelan y sus vecinas); el resto ni se mira
  private reveal(look: AsciiLook, staticAmt: number, tick: number, rect: CellRect, skip: ((c: number, r: number) => boolean) | null, near: ((c: number, r: number) => boolean) | null = null) {
    const { pixels, lum, expo, edge, cols, rows } = this
    const { c0, r0, c1, r1 } = rect
    const exposure = look.exposure
    const sat = look.saturation ?? 0.5
    const gr = look.grade ?? 0.45
    const fine = (look.detail ?? "fine") === "fine"
    const RAMP = RAMPS[fine ? "fine" : "classic"]
    const colorK = this.phone ? 1.15 : 1
    // La imagen de WebGL viene de abajo hacia arriba
    const at = (c: number, r: number) => ((rows - 1 - r) * cols + c) * 4
    // Primero la luz de cada celda ya expuesta (los bordes de luz miran a los vecinos)
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        if (near && !near(c, r)) continue
        const i = at(c, r)
        expo[r * cols + c] = lightOf(pixels[i], pixels[i + 1], pixels[i + 2]) * exposure
      }
    }
    // Lo que se pasa de claro no se recorta en 1 (una pared a pleno sol, o con la exposición del celular,
    // quedaba como una mancha de un solo carácter): la base (el promedio con las vecinas a dos celdas) se
    // comprime hacia el blanco y el detalle de la celda se le suma entero. Por debajo de KNEE no cambia nada
    for (let r = r0; r < r1; r++) {
      const up = Math.max(r - 2, r0) * cols
      const dn = Math.min(r + 2, r1 - 1) * cols
      for (let c = c0; c < c1; c++) {
        if (near && !near(c, r)) continue
        const k = r * cols + c
        const x = expo[k]
        const m = (x + expo[r * cols + Math.max(c - 2, c0)] + expo[r * cols + Math.min(c + 2, c1 - 1)] + expo[up + c] + expo[dn + c]) / 5
        const v = m > KNEE ? KNEE + (1 - KNEE) * (1 - Math.exp((KNEE - m) / (1 - KNEE))) + x - m : x
        // La curva levanta los medios tonos: lo iluminado llega a los caracteres llenos y la
        // penumbra se sigue leyendo
        const t = clamp(v, 0, 1) * CURVE_N
        const j = t | 0
        lum[k] = CURVE[j] + (CURVE[j + 1] - CURVE[j]) * (t - j)
      }
    }
    this.findEdges(fine, rect, near)
    const cells = this.cells
    const held = this.held
    const RAMP_G = this.rampG[fine ? "fine" : "classic"]
    const RAMP_INK = this.rampInk[fine ? "fine" : "classic"]
    const SHAPE_G = this.shapeG[fine ? "fine" : "classic"]
    const halo = this.halo
    const lit = this.lit
    const flat = this.cryptic
    const last = RAMP_INK.length - 1
    const ink = this.ink
    const strokeInk = this.strokeInk
    const st = this.staticAt(staticAmt, tick)
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        const k = r * cols + c
        const o = k * 4
        halo[o] = halo[o + 1] = halo[o + 2] = 0
        if (skip && skip(c, r)) {
          cells[o + 3] = 0
          held[k] = 255
          continue
        }
        // Celda tapada por la estática
        if (st && hash(c + tick * 13, r + tick * 7) < staticAmt * 0.95) {
          st(c, r, o)
          continue
        }
        const i = at(c, r)
        const R = pixels[i]
        const G = pixels[i + 1]
        const B = pixels[i + 2]
        const v = clamp(lum[k], 0, 0.999)
        const isEdge = edge[k] !== NONE
        // Nunca vacío: hasta la sombra tiene una textura tenue
        // Letras estables: la celda sigue con su escalón mientras la luz no se aleje de él un buen
        // trecho. Así lo que apenas cambia (el ruido de la textura al mover la cámara) no parpadea
        const lv = Math.max(v, 0.09) * RAMP.length
        let step = Math.min(Math.floor(lv), RAMP.length - 1)
        const was = held[k]
        if (was !== 255 && Math.abs(lv - (was + 0.5)) < HOLD) step = was
        held[k] = isEdge ? 255 : step
        // Sin trazo y con la luz cargada hacia una mitad de la celda (lo avisa la GPU con el 2x2): la letra de ese
        // escalón con la tinta de ese lado. Los bordes suaves y lo chico ganan media celda de precisión
        const mark = pixels[i + 3]
        const eg = mark & EDGE_MASK
        const side = isEdge || eg < EDGE_NONE ? 0 : mark & SIDE_BIT ? (eg === EDGE_NONE ? 3 : 4) : eg - EDGE_NONE
        let ch = isEdge ? STROKE_GLYPHS[edge[k]] : side ? SHAPE_G[(side - 1) * RAMP.length + step] : RAMP_G[step]
        // Casi monocromo: el color se insinúa, la luz manda. El tono sale a brillo pleno dividiendo
        // por el canal más fuerte (sin pasar por HSB) y después se oscurece según la luz de la celda:
        // así un azul o un rojo puro no se pasan de 255 en un canal y no cambian de tono al recortarse
        const m = Math.max(R, G, B, 1)
        // La sombra baja casi a negro (antes nunca menos de 0.3: todo quedaba parejo) y la luz llega entera a 0.75:
        // el brillo lo lleva el color, y un charco de luz se despega de lo oscuro. Los avatares (marcados en la
        // capa fina) siguen con el piso de antes: con ropa oscura se perdía el cuerpo y quedaba solo el contorno
        let kc = (flat || mark & AV_BIT ? 0.3 + 0.95 * v : 0.16 + 1.12 * v) * colorK
        // Compensa la tinta de la letra: la celda pesa lo que pediría una rampa continua en lv (entre los dos
        // escalones vecinos), no lo que enciende la letra que tocó. Un trazo flaco ("-") sale más claro que uno gordo
        if (isEdge) kc *= 1.25 * clamp(strokeInk / Math.max(ink[ch], 1e-3), 0.75, 1.35)
        else {
          const x = clamp(lv - 0.5, 0, last)
          const j = Math.min(x | 0, last - 1)
          const want = RAMP_INK[j] + (RAMP_INK[j + 1] - RAMP_INK[j]) * (x - j)
          kc *= clamp(want / Math.max(ink[ch], 1e-3), 0.8, 1.35)
        }
        kc = Math.min(kc, 1) // más allá de 1 se recortaría el canal fuerte y el tono se correría
        // Mezcla el color de la escena con la paleta de la isla según la luz
        let cR = (255 + ((R * 255) / m - 255) * sat) * kc
        let cG = (255 + ((G * 255) / m - 255) * sat) * kc
        let cB = (255 + ((B * 255) / m - 255) * sat) * kc
        // (las salas con grade 0 se la saltan)
        if (gr > 0) {
          const g = gradeAt(v)
          const gk = 0.55 + 0.75 * v
          cR += (g[0] * gk - cR) * gr
          cG += (g[1] * gk - cG) * gr
          cB += (g[2] * gk - cB) * gr
        }
        if (mark & GLOW_BIT) {
          // Brillo marcado por la escena (ojos): color puro y carácter lleno
          ch = GLOW_GLYPHS[R + G + B > 330 ? 0 : 1]
          // (sin teñir: con el verde y el azul al 70 % los ojos grises o azules de un avatar salían rosados)
          cR = R
          cG = G
          cB = B
        } else if (mark & RIM_BIT) {
          // El aura de un avatar (el trazo del contorno y las chispas del halo): el color de su brillo a
          // pleno, sin la paleta de la sala (por ella salía casi gris)
          cR = (R * 255) / m
          cG = (G * 255) / m
          cB = (B * 255) / m
        }
        // Si un canal se pasa de 255 se divide por el más fuerte en vez de recortar (no cambia el tono)
        const mx = Math.max(cR, cG, cB)
        const f = mx > 255 ? 255 / mx : 1
        cells[o] = cR * f
        cells[o + 1] = cG * f
        cells[o + 2] = cB * f
        cells[o + 3] = ch
        // El fondo: lo que brilla (ojos, lámparas, el aura) y lo claro encienden también el hueco de la celda.
        // Sube con el cubo de la luz: en la penumbra no se ve (el fondo negro sigue siendo el look) y no hay escalón
        const hk = !lit ? 0 : mark & GLOW_BIT ? 0.55 : mark & RIM_BIT ? 0.4 : 0.3 * v * v * v
        if (hk > 0.01) {
          halo[o] = cR * f * hk
          halo[o + 1] = cG * f * hk
          halo[o + 2] = cB * f * hk
        }
      }
    }
  }

  // La estática en una celda: letra y tono de una hoja fija corrida unas celdas al azar en cada cuadro
  // (parece nueva sin calcular otra). Devuelve null si no hay estática
  private staticAt(amount: number, tick: number) {
    if (amount <= 0) return null
    const cells = this.cells
    const ox = Math.floor(hash(tick, 3) * STATIC_PAD)
    const oy = Math.floor(hash(tick, 9) * STATIC_PAD)
    const a = Math.min(1, amount * 1.1)
    return (c: number, r: number, o: number) => {
      const sc = c + ox
      const sr = r + oy
      const tone = STATIC_TONES[Math.floor(hash(sc * 7, sr * 3) * STATIC_TONES.length)] * a
      cells[o] = STATIC_RGB[0] * tone
      cells[o + 1] = STATIC_RGB[1] * tone
      cells[o + 2] = STATIC_RGB[2] * tone
      cells[o + 3] = GLYPH_OF.get(ramp(RAMPS.classic, hash(sc, sr * 11))) ?? 0
    }
  }

  // Pantalla de estática sola (mientras la escena se prepara)
  drawStatic(amount: number, tick: number) {
    const { cols, rows, cells } = this
    const st = this.staticAt(amount, tick)
    if (this.W <= 0 || !st) return
    this.fine?.blank()
    this.halo.fill(0)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const o = (r * cols + c) * 4
        if (hash(c + tick * 13, r + tick * 7) < amount * 0.95) st(c, r, o)
        else cells[o + 3] = 0
      }
    }
    this.present()
  }

  // El look críptico: los avatares en letra grande. Cada bloque de big x big celdas que toca un
  // avatar repite la letra de una de sus celdas (la primera que tenga), marcada con 128 para que la GPU estire esa
  // letra sobre el bloque entero (glyphs.ts). Las letras del atlas son menos de 128. El color va por celda
  private blocks() {
    const { cells, pixels, cols, rows, big } = this
    for (let r0 = 0; r0 < rows; r0 += big) {
      const r1 = Math.min(r0 + big, rows)
      for (let c0 = 0; c0 < cols; c0 += big) {
        const c1 = Math.min(c0 + big, cols)
        let pick = -1
        for (let r = r0; r < r1; r++) {
          for (let c = c0; c < c1; c++) {
            if (!(pixels[((rows - 1 - r) * cols + c) * 4 + 3] & (AV_BIT | RIM_BIT))) continue
            const o = (r * cols + c) * 4
            if (pick < 0 || (!(cells[pick + 3] & 127) && cells[o + 3] & 127)) pick = o
          }
        }
        if (pick < 0) continue
        const R = cells[pick]
        const G = cells[pick + 1]
        const B = cells[pick + 2]
        const ch = (cells[pick + 3] & 127) | 128
        for (let r = r0; r < r1; r++) {
          for (let c = c0; c < c1; c++) {
            const o = (r * cols + c) * 4
            cells[o + 3] = ch
            // Las celdas del avatar conservan su color: la letra sigue grande, pero de cerca se leen los ojos, el
            // estampado y el borde del pelo (antes el bloque entero tomaba un solo color y esos detalles se perdían)
            if (pixels[((rows - 1 - r) * cols + c) * 4 + 3] & (AV_BIT | RIM_BIT)) continue
            cells[o] = R
            cells[o + 1] = G
            cells[o + 2] = B
          }
        }
      }
    }
  }

  // Muestra las celdas: las estampa la GPU; si no puede, se escriben con fillText en el lienzo de
  // encima, juntando en una tira las celdas seguidas del mismo color
  private present() {
    this.clear()
    if (this.big > 1) this.blocks()
    if (this.glyphs.draw(this.cells, this.lit ? this.halo : null, this.big)) return
    const { cells, cols, rows, cw, lh } = this
    const ctx = this.ctx
    for (let r = 0; r < rows; r++) {
      let run = ""
      let runColor = ""
      let runStart = 0
      for (let c = 0; c <= cols; c++) {
        const o = (r * cols + c) * 4
        const g = c < cols ? cells[o + 3] & 127 : 0 // (sin la marca de letra grande: escritas a mano van todas chicas)
        const color = g ? rgb([cells[o], cells[o + 1], cells[o + 2]]) : ""
        if (!g || color !== runColor) {
          if (run.trim()) {
            ctx.fillStyle = runColor
            ctx.fillText(run, runStart * cw, r * lh)
          }
          run = g ? GLYPHS[g] : ""
          runColor = color
          runStart = c
        } else run += GLYPHS[g]
      }
    }
  }

  // El halo: una copia borrosa encima. Alcanza con actualizarlo un cuadro sí y otro no.
  // (Se copia en el mismo cuadro en que se dibujaron las letras: después la GPU puede borrarlas)
  glow() {
    const g = this.gctx
    if (!g || !this.glowCanvas || this.glowTick++ % 2) return
    g.clearRect(0, 0, this.glowCanvas.width, this.glowCanvas.height)
    const src = this.glyphs.ok ? this.glyphs.canvas : this.canvas
    if (src.width) g.drawImage(src, 0, 0, this.glowCanvas.width, this.glowCanvas.height)
    const f = this.fine
    if (f?.lastRect && f.glyphs.canvas.width) g.drawImage(f.glyphs.canvas, 0, 0, this.glowCanvas.width, this.glowCanvas.height)
  }

  // Antes había que preparar una hoja de estática en un rato libre; ahora la estática sale sola
  warm() {
    return false
  }

  dispose() {
    this.glyphs.dispose()
    this.fine?.dispose()
  }
}
