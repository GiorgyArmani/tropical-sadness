// Motor · revelado en la GPU: la escena se dibuja a una imagen aparte y una pasada chica la resume
// en un píxel por celda, que es lo que lee la película ASCII (ascii.ts).
//
// Con sub = 2 la escena se dibuja a 2x2 píxeles por celda (idea de AcerolaFX: mirar los bordes a más
// resolución que los caracteres y después decidir por celda). El color de la celda es el promedio de
// sus píxeles (menos parpadeo al moverse) y el borde se vota entre ellos. Con sub = 1 es un píxel por
// celda, como antes. La calidad automática de la película elige cuál (AsciiFilm.adapt).
//
// La pasada sale en una imagen de un píxel por celda, que se lee una sola vez por cuadro (leer de la
// GPU es lo caro, sobre todo en el celular: cada lectura espera a que la GPU termine):
//   RGB -> color de la celda (si hay un brillo marcado por la escena, el color puro del brillo)
//   A   -> el trazo en los bits 0-2 (0 "-", 1 "/", 2 "|", 3 "\", 4 esquina sin dirección, 5 nada)
//          sin trazo y con 2x2, hacia dónde carga la luz adentro de la celda: 6 arriba, 7 abajo; con el
//          bit 7 (SIDE_BIT), 5 a la izquierda y 6 a la derecha. La película elige una letra con esa forma
//          y en el bit 3 (GLOW_BIT) si la celda tiene un brillo marcado (los ojos)
//          y en el bit 4 (AV_BIT) si toca un avatar (solo con la marca prendida: ver la capa fina en ascii.ts)
//          y en el bit 5 (EMPTY_BIT) si el píxel se descartó por no tener avatar cerca (marca 253, uAvOnly)
//          y en el bit 6 (RIM_BIT) si es el contorno de un avatar o su halo: va con su color puro (el aura)
//
// Con WebGL2 la lectura no espera: se pide a un búfer de la GPU apenas se dibuja y se recoge en el cuadro
// siguiente (queue / fetch). Medido en una RTX 4060: la GPU tardaba 2-5 ms por cuadro y readPixels esperaba
// de 4 a 30 ms igual, y con esa espera la calidad automática agrandaba la letra sin necesidad.
//
// La capa fina de los avatares usa una segunda pasada (finePass) que resume solo el recuadro donde
// están, a celdas de la mitad de tamaño, en una imagen aparte que se lee por pedazos.

type GL = WebGLRenderingContext

export const EDGE_NONE = 5
export const EDGE_MASK = 7
export const GLOW_BIT = 8
export const AV_BIT = 16
export const EMPTY_BIT = 32
export const RIM_BIT = 64
export const SIDE_BIT = 128

// Un recuadro de celdas: columnas c0..c1 y filas r0..r1 (sin incluir c1 ni r1), las filas desde arriba
export type CellRect = { c0: number; r0: number; c1: number; r1: number }

const VERT = "attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }"

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uScene;
uniform vec2 uSrc; // tamaño de la imagen de la escena (celdas * sub)
uniform float uSub;
uniform float uMark; // 1: el bit bajo de la profundidad marca avatar (no esquina); 2: igual, y los brillos sueltos (lámparas) no cuentan como avatar

vec4 px(vec2 q) {
  q = clamp(q, vec2(0.0), uSrc - 1.0);
  return texture2D(uScene, (q + 0.5) / uSrc);
}
float byteA(vec4 c) { return floor(c.a * 255.0 + 0.5); }
// Profundidad sin la marca de esquina (bit más bajo). 254 es brillo y 255 cielo. 248..251 es el contorno
// de un avatar, que ya trae su trazo: para sus vecinos está a su misma profundidad d (no les marca borde)
float dep(vec2 q, float d) {
  float a = byteA(px(q));
  return a > 252.5 ? a : (a >= 248.0 ? d : a - mod(a, 2.0));
}
float lightOf(vec3 c) { return max(dot(c, vec3(0.299, 0.587, 0.114)), 0.6 * max(c.r, max(c.g, c.b))); }

void main() {
  vec2 o = floor(gl_FragCoord.xy) * uSub;
  vec3 sum = vec3(0.0);
  vec3 glow = vec3(0.0);
  float glowAny = 0.0;
  vec4 votes = vec4(0.0);
  float crease = 0.0;
  float avAny = 0.0;
  vec3 rim = vec3(0.0);
  float rimAny = 0.0;
  float n = 0.0;
  float top = 0.0;
  float bot = 0.0;
  float lft = 0.0;
  float rgt = 0.0;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      if (float(i) >= uSub || float(j) >= uSub) continue;
      vec2 q = o + vec2(float(i), float(j));
      vec4 c = px(q);
      float a = byteA(c);
      // Descartado (solo pasa en la capa fina, un píxel por celda): la película pone el color de la celda gruesa
      if (a == 253.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, (${EDGE_NONE}.0 + ${EMPTY_BIT}.0) / 255.0);
        return;
      }
      sum += c.rgb;
      n += 1.0;
      float l = lightOf(c.rgb);
      if (j == 1) top += l; else bot += l; // la imagen de WebGL va de abajo hacia arriba
      if (i == 1) rgt += l; else lft += l;
      if (a == 254.0) {
        glowAny = 1.0;
        if (dot(c.rgb, vec3(1.0)) > dot(glow, vec3(1.0))) glow = c.rgb;
      }
      // Con la marca, el avatar (y lo que brilla, como su contorno y sus ojos) va a la capa fina
      if (uMark > 0.5 && ((a == 254.0 && uMark < 1.5) || (a < 252.0 && (a >= 248.0 || mod(a, 2.0) == 1.0)))) avAny = 1.0;
      if (l <= 0.06) continue;
      // El contorno de un avatar: el trazo ya viene decidido (shader.ts) y pesa doble
      // (252 es su halo: el mismo color, sin trazo)
      if (a >= 248.0 && a < 252.5) {
        if (a < 252.0) votes += 2.0 * vec4(equal(vec4(a - 248.0), vec4(0.0, 1.0, 2.0, 3.0)));
        rimAny = 1.0;
        if (dot(c.rgb, vec3(1.0)) > dot(rim, vec3(1.0))) rim = c.rgb;
        continue;
      }
      float d = a >= 252.0 ? a : a - mod(a, 2.0);
      float e = dep(q + vec2(1.0, 0.0), d);
      float w = dep(q - vec2(1.0, 0.0), d);
      float up = dep(q + vec2(0.0, 1.0), d); // la imagen de WebGL va de abajo hacia arriba
      float dn = dep(q - vec2(0.0, 1.0), d);
      // Salto de profundidad, solo del lado cercano (la línea queda sobre el contorno de la cosa)
      if (abs(e - w) + abs(dn - up) > 6.0 + d * 0.12 && d - min(min(e, w), min(up, dn)) <= 2.0) {
        // Sobel 3x3, en coordenadas de pantalla (y hacia abajo)
        float ne = dep(q + vec2(1.0, 1.0), d);
        float se = dep(q + vec2(1.0, -1.0), d);
        float nw = dep(q + vec2(-1.0, 1.0), d);
        float sw = dep(q + vec2(-1.0, -1.0), d);
        float gx = ne + 2.0 * e + se - nw - 2.0 * w - sw;
        float gy = sw + 2.0 * dn + se - nw - 2.0 * up - ne;
        // El trazo va perpendicular al salto: (dx, dy) = (-gy, gx), como dirChar en math.ts
        float ang = mod(degrees(atan(-gx, -gy)) + 360.0, 180.0);
        float b = ang < 22.5 || ang >= 157.5 ? 0.0 : ang < 67.5 ? 1.0 : ang < 112.5 ? 2.0 : 3.0;
        votes += vec4(equal(vec4(b), vec4(0.0, 1.0, 2.0, 3.0)));
      } else if (uMark < 0.5 && a < 252.0 && mod(a, 2.0) == 1.0) crease += 1.0;
    }
  }
  // El trazo que más se repite entre los píxeles de la celda
  float code = ${EDGE_NONE}.0;
  float best = 0.0;
  if (votes.x > best) { best = votes.x; code = 0.0; }
  if (votes.y > best) { best = votes.y; code = 1.0; }
  if (votes.z > best) { best = votes.z; code = 2.0; }
  if (votes.w > best) { best = votes.w; code = 3.0; }
  if (best == 0.0 && crease > 0.0) code = 4.0;
  // Sin trazo: si una mitad de la celda tiene bastante más luz que la otra (casi el doble), se avisa cuál.
  // En lo oscuro no (el piso de 0.08 lo apaga): ahí la diferencia es ruido
  float side = 0.0;
  if (uSub > 1.5 && code == ${EDGE_NONE}.0 && glowAny + rimAny < 0.5) {
    float dv = (top - bot) / max(top + bot, 0.08);
    float dh = (rgt - lft) / max(rgt + lft, 0.08);
    if (abs(dv) > 0.3 && abs(dv) >= abs(dh)) code = dv > 0.0 ? 6.0 : 7.0;
    else if (abs(dh) > 0.3) {
      side = 1.0;
      code = dh < 0.0 ? 5.0 : 6.0;
    }
  }
  gl_FragColor = vec4(glowAny > 0.0 ? glow : (rimAny > 0.0 ? rim : sum / n), (code + glowAny * ${GLOW_BIT}.0 + avAny * ${AV_BIT}.0 + rimAny * ${RIM_BIT}.0 + side * ${SIDE_BIT}.0) / 255.0);
}
`

const texture = (gl: GL) => {
  const tex = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return tex
}

class EdgePass {
  private prog: WebGLProgram
  private loc: Record<string, WebGLUniformLocation | null>
  readonly sceneTex: WebGLTexture
  private sceneFb: WebGLFramebuffer
  private sw = 0
  private sh = 0
  // Fuera de pantalla (la capa fina): las celdas van a una imagen propia en vez de al lienzo
  private outTex: WebGLTexture | null = null
  private outFb: WebGLFramebuffer | null = null
  private ow = 0
  private oh = 0
  private rect: CellRect | null = null // el recuadro que dejó el último render() fuera de pantalla
  private tmp = new Uint8Array(0)
  private gl2: WebGL2RenderingContext | null
  private pbo: WebGLBuffer | null = null
  private sync: WebGLSync | null = null

  constructor(
    readonly gl: GL,
    offscreen = false,
  ) {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    this.gl2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext ? gl : null
    const prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG))
    gl.bindAttribLocation(prog, 0, "a")
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.error("[ascii3d] edges:", gl.getProgramInfoLog(prog))
    this.prog = prog
    this.loc = Object.fromEntries(["uScene", "uSrc", "uSub", "uMark"].map((n) => [n, gl.getUniformLocation(prog, n)]))
    this.sceneTex = texture(gl)
    this.sceneFb = gl.createFramebuffer()!
    if (offscreen) {
      this.outTex = texture(gl)
      this.outFb = gl.createFramebuffer()!
    }
  }

  // Solo se dibuja adentro del recuadro (en píxeles de una imagen de h de alto; las filas van desde arriba)
  private scissor(r: CellRect | null, k: number, h: number) {
    const gl = this.gl
    if (!r) return gl.disable(gl.SCISSOR_TEST)
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(r.c0 * k, h - r.r1 * k, (r.c1 - r.c0) * k, (r.r1 - r.r0) * k)
  }

  // WebGL2: pide la lectura de ese recuadro de la imagen en uso; no espera a la GPU
  private queue(x: number, y: number, w: number, h: number) {
    const gl = this.gl2
    if (!gl) return
    const n = w * h * 4
    this.pbo ??= gl.createBuffer()
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo)
    // Memoria nueva en cada cuadro: reusando la anterior, Chrome descarta su copia y avisa por consola en cada cuadro
    gl.bufferData(gl.PIXEL_PACK_BUFFER, n, gl.STREAM_READ)
    gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    // Con la marca, Chrome deja la copia del lado de la página cuando la GPU termina: recogerla no hace esperar
    if (this.sync) gl.deleteSync(this.sync)
    this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
  }

  // WebGL2: recoge lo pedido con queue() (n bytes). Si la GPU todavía no terminó, espera como readPixels
  private fetch(out: Uint8Array, n: number) {
    const gl = this.gl2!
    if (this.sync) gl.clientWaitSync(this.sync, 0, 0) // le hace notar a Chrome que la copia ya llegó
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo)
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out, 0, n)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
  }

  // Deja todo listo para que la escena se dibuje a su imagen (cols * sub por rows * sub). Con rect,
  // solo adentro de ese recuadro de celdas
  begin(cols: number, rows: number, sub: number, rect: CellRect | null = null) {
    const gl = this.gl
    const w = cols * sub
    const h = rows * sub
    if (w !== this.sw || h !== this.sh) {
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneTex, 0)
      this.sw = w
      this.sh = h
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFb)
    gl.viewport(0, 0, w, h)
    this.scissor(rect, sub, h)
  }

  // Resume la escena en celdas sobre el lienzo (cols x rows). No la lee todavía: ver read().
  // mark: los píxeles de avatar vienen marcados. Fuera de pantalla resume solo rect, y src es la
  // imagen de la escena si no es la propia (la del revelado grueso, cuando ya está a esta resolución)
  render(cols: number, rows: number, sub: number, mark: boolean | 2, rect: CellRect | null = null, src: WebGLTexture | null = null) {
    const { gl, loc } = this
    if (this.outFb) {
      if (cols !== this.ow || rows !== this.oh) {
        gl.bindTexture(gl.TEXTURE_2D, this.outTex)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFb)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.outTex, 0)
        this.ow = cols
        this.oh = rows
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFb)
      this.rect = rect
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      if (gl.canvas.width !== cols || gl.canvas.height !== rows) {
        gl.canvas.width = cols
        gl.canvas.height = rows
      }
      this.pending = cols * 65536 + rows
    }
    gl.viewport(0, 0, cols, rows)
    this.scissor(this.outFb ? rect : null, 1, rows)
    gl.useProgram(this.prog)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, src ?? this.sceneTex)
    gl.uniform1i(loc.uScene, 0)
    gl.uniform2f(loc.uSrc, cols * sub, rows * sub)
    gl.uniform1f(loc.uSub, sub)
    gl.uniform1f(loc.uMark, Number(mark))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.disable(gl.SCISSOR_TEST)
    if (!this.outFb) this.queue(0, 0, cols, rows)
    else if (rect) this.queue(rect.c0, rows - rect.r1, rect.c1 - rect.c0, rect.r1 - rect.r0)
  }

  // Fuera de pantalla: lee el recuadro del render() anterior y lo copia en su lugar de out (la imagen
  // entera, de abajo hacia arriba como la de WebGL). Devuelve el recuadro, o null si no había
  readRect(cols: number, rows: number, out: Uint8Array) {
    const r = this.rect
    this.rect = null
    if (!r || !this.outFb || cols !== this.ow || rows !== this.oh) return null
    const gl = this.gl
    const w = r.c1 - r.c0
    const h = r.r1 - r.r0
    if (this.tmp.length < w * h * 4) this.tmp = new Uint8Array(w * h * 4)
    if (this.gl2) this.fetch(this.tmp, w * h * 4)
    else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFb)
      gl.readPixels(r.c0, rows - r.r1, w, h, gl.RGBA, gl.UNSIGNED_BYTE, this.tmp)
    }
    for (let j = 0; j < h; j++) out.set(this.tmp.subarray(j * w * 4, (j + 1) * w * 4), ((rows - r.r1 + j) * cols + r.c0) * 4)
    return r
  }

  // Lee lo que dejó el render() del cuadro anterior. Leer de la GPU obliga a esperar a que termine
  // todo lo que tiene en cola; un cuadro después ya terminó y la lectura es casi inmediata (leerlo
  // enseguida esperaba ~13 ms, mucho en el celular). Devuelve false si no hay nada de ese tamaño
  read(cols: number, rows: number, out: Uint8Array) {
    if (this.pending !== cols * 65536 + rows) return false
    this.pending = -1
    const gl = this.gl
    if (this.gl2) this.fetch(out, cols * rows * 4)
    else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, out)
    }
    return true
  }
  private pending = -1
}

const passes = new WeakMap<GL, EdgePass>()
export const edgePass = (gl: GL) => {
  let p = passes.get(gl)
  if (!p) {
    p = new EdgePass(gl)
    passes.set(gl, p)
  }
  return p
}
// La sala guardada para los cuadros con la cámara quieta (camera.ts): solo se usa su begin() y su sceneTex
const holdTargets = new WeakMap<GL, EdgePass>()
export const holdTarget = (gl: GL) => {
  let p = holdTargets.get(gl)
  if (!p) {
    p = new EdgePass(gl)
    holdTargets.set(gl, p)
  }
  return p
}
// La imagen donde dibuja el pase de los avatares (camera.ts): solo se usa su begin() y su sceneTex
const avTargets = new WeakMap<GL, EdgePass>()
export const avatarTarget = (gl: GL) => {
  let p = avTargets.get(gl)
  if (!p) {
    p = new EdgePass(gl)
    avTargets.set(gl, p)
  }
  return p
}
const finePasses = new WeakMap<GL, EdgePass>()
export const finePass = (gl: GL) => {
  let p = finePasses.get(gl)
  if (!p) {
    p = new EdgePass(gl, true)
    finePasses.set(gl, p)
  }
  return p
}
