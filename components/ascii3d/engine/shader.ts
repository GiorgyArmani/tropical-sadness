// Motor · shader: arma el programa de cada escena, lo compila sin trabar la página y le pasa uniforms.
//
// Un shader de escena se arma así:
//   GLSL_HEADER (uniforms del motor) + bloques de los otros módulos (cámara, luces, mundo)
//   + GLSL_LIB (ruido y formas) + el GLSL de la escena (map, sky, shade) + GLSL_RAYMARCH (main)
// La escena define:
//   vec2 map(vec3 p)  -> distancia a la superficie más cercana y material
//   vec3 sky(vec3 rd) -> color del fondo y de la niebla en esa dirección
//   vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) -> color de la superficie
// y las constantes FOG (densidad de la niebla) y MAXD (hasta dónde mira).

export const GLSL_HEADER = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uAspect;
uniform float uStart; // desde dónde empieza a mirar el rayo (corte tipo maqueta)
uniform float uFogRef; // la niebla cuenta desde acá
uniform float uFogW; // niebla extra del clima (0 nada)
uniform int uLoops; // siempre 99: el tope de los bucles que consultan el mundo (ver GLSL_RAYMARCH)
uniform float uCrease; // 1 busca esquinas (la calidad automática la prende si sobra tiempo y la apaga si no alcanza: AsciiFilm.adapt)
uniform float uAvMark; // 1: los avatares llevan marca en el bit bajo de la profundidad (la capa fina, ascii.ts)
uniform float uAvOnly; // 1: solo importan los avatares (la capa fina redibujada): el resto se corta temprano
uniform sampler2D uPrev; // la sala ya dibujada, sin avatares (la cámara quieta: ver Camera.shoot)
uniform float uHold; // 1: lo que no es avatar se copia de uPrev en vez de calcularse
uniform float uCell; // píxeles de esta imagen por celda de texto (por lado)
// La escena la declara más abajo; los módulos de antes (luces) ya la pueden usar
vec2 map(vec3 p);
`

export const GLSL_LIB = /* glsl */ `
float hash1(float n) { return fract(sin(n) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm2(vec2 p) { return noise2(p) * 0.55 + noise2(p * 2.03) * 0.28 + noise2(p * 4.01) * 0.17; }
float sdBox(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}
float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
float sdEllipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / k1;
}
vec2 opU(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
// Para el detalle pintado en shade(). cellAt: cuántos metros de la superficie tapa una celda de texto en
// p (mirando al ras tapa más). seen: cuánto se ve un dibujo que se repite cada size metros: entero si
// ocupa 3 celdas o más, nada si no llega a 1,5 (de lejos se apaga en vez de hacer ruido). A pleno sol
// solo cambia de letra lo marcado y angosto (surcos, juntas, piedras): lo ancho y suave lo aplana la película
float cellAt(vec3 p, vec3 n, vec3 rd) {
  return max(length(p - uRo) * 2.0 * uTan * uCell / (uRes.y * max(abs(dot(rd, n)), 0.2)), 1e-4);
}
float seen(float size, float cell) { return smoothstep(1.5, 3.0, size / cell); }
// Una raya por cada vuelta de ph (una cada size metros), siempre de una celda y media de ancho: de lejos
// engorda en vez de perderse, y se apaga cuando ya no entran dos rayas separadas. 1 en la raya
float stroke(float ph, float size, float cell) {
  return (1.0 - smoothstep(0.5, 1.0, abs(fract(ph) - 0.5) * size / cell)) * seen(size, cell);
}
// Motas sueltas (piedras, matas): una por casilla de size metros en las casillas que tocan (chance, de 0
// a 1), siempre de al menos una celda. 1 en la mota
float speck(vec2 q, float size, float cell, float chance) {
  vec2 g = q / size;
  vec2 id = floor(g);
  float d = length(fract(g) - 0.5 - (vec2(hash2(id), hash2(id + 7.3)) - 0.5) * 0.5) * size;
  return step(1.0 - chance, hash2(id + 3.1)) * (1.0 - smoothstep(0.5, 1.0, d / max(cell, size * 0.12))) * seen(size, cell);
}
`

// El rayo por píxel. Necesita la cámara (uRo, uFw, uRt, uUp, uTan: ver camera.ts)
export const GLSL_RAYMARCH = /* glsl */ `
// Las consultas al mundo van en bucles con un tope que viene de afuera (uLoops, siempre 99): el
// compilador no puede desenrollarlos, así que el mundo entero (map) se copia una vez por bucle y no
// una vez por consulta. Con eso las escenas grandes compilan en la mitad de tiempo (medido: la cresta
// pasó de 9.6 s a 4.7 s, la orilla de 8 s a 3.9 s) y dibujan igual de rápido.
// Normal con 4 muestras (tetraedro). Con cell > 0, el mismo bucle busca además la esquina (idea de
// AcerolaFX: bordes por normales). Donde dos paredes se juntan la profundidad casi no salta, así que el
// borde de profundidad no la ve. Se da un paso de una celda de costado, a los cuatro lados, pegado a la
// superficie: en una pared lisa el paso sigue sobre ella (distancia ~0); si hay una esquina cerca, se
// mete en la otra pared o sale al aire. Va en el bucle de la normal para no copiar el mundo otra vez en
// el shader: así también entra en el del celular (con su propio bucle hacía caer la página)
vec3 calcNormal(vec3 p, float h, float cell, out float crease) {
  vec3 n = vec3(0.0);
  vec3 ta = vec3(0.0);
  vec3 tb = vec3(0.0);
  float off = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uLoops || (i > 3 && cell <= 0.0)) break;
    vec3 e = i == 0 ? vec3(1.0, -1.0, -1.0) : (i == 1 ? vec3(-1.0, -1.0, 1.0) : (i == 2 ? vec3(-1.0, 1.0, -1.0) : vec3(1.0)));
    if (i == 4) {
      n = normalize(n);
      ta = normalize(uRt - n * dot(uRt, n) + 1e-4) * cell;
      tb = normalize(uUp - n * dot(uUp, n) + 1e-4) * cell;
    }
    float d = map(p + (i < 4 ? e * h : (i == 4 ? ta : (i == 5 ? -ta : (i == 6 ? tb : -tb))))).x;
    if (i < 4) n += e * d;
    else off = max(off, abs(d));
  }
  crease = off > 0.45 * cell ? 1.0 : 0.0;
  return normalize(n);
}
float calcAO(vec3 p, vec3 n) {
  float o = 0.0;
  float s = 1.0;
  for (int i = 1; i <= 3; i++) {
    if (i > uLoops) break;
    float h = 0.08 * float(i * i);
    o += (h - map(p + n * h).x) * s;
    s *= 0.6;
  }
  return clamp(1.0 - o * 1.6, 0.0, 1.0);
}
void main() {
  vec2 uv = vec2((gl_FragCoord.x - 0.5 * uRes.x) * uAspect, gl_FragCoord.y - 0.5 * uRes.y) / uRes.y;
  vec3 rd = normalize(uFw + (uv.x * uRt + uv.y * uUp) * 2.0 * uTan);
  // Cuánto ángulo cubre un píxel: a la distancia t, un píxel mide t * pxA. Más cerca que eso de una
  // superficie, el rayo ya llegó (en la celda no se nota la diferencia), así que de lejos se frena
  // mucho antes en vez de gastar pasos acercándose
  float pxA = 2.0 * uTan / uRes.y;
  float t = uStart;
  float m = -1.0;
  // Si el corte de maqueta cae adentro de algo sólido, primero sale de ahí (lo mira el primer paso)
  bool outside = true;
  float avK = -1.0;
  float nrgOn = 0.0; // este píxel es energía que sube de un avatar (ver abajo)
#ifdef AVATARS
  // Los avatares los dibuja su propio pase (engine/avatars.ts, un programa para todas las salas) a la
  // imagen uAvTex: acá solo se lee qué hay en este píxel (avK, ver GLSL_AVATAR_PASS) y a qué distancia.
  // Con uAvOnly (la capa fina redibujada) el píxel sin avatar se descarta con la marca 253 sin calcular el mundo
  vec4 avc = vec4(0.0);
  float tav = -1.0;
  float avQ = 0.0;
  // La energía que sube de un avatar: su color, si este píxel queda justo encima de su silueta, y desde
  // qué distancia el mundo ya la taparía (0: no se sabe)
  vec3 nrg = vec3(0.0);
  float nrgT = 0.0;
  if (uAvOn > 0.5) {
    vec2 au = gl_FragCoord.xy / uRes;
    avc = texture2D(uAvTex, au);
    float a = floor(avc.a * 255.0 + 0.5);
    if (a > 0.5) {
      avK = floor(a / 64.0);
      avQ = (a - avK * 64.0 - 1.0) / 62.0;
      vec2 rg = avRange(rd);
      tav = mix(rg.x, rg.y, avK > 1.5 ? avQ : 0.0); // el contorno no trae distancia: va al frente de la esfera
    }
    if (avK < 1.5) {
      // Llamas de hasta 3 celdas sobre el borde de arriba de la silueta (a los costados queda solo el
      // contorno): se baja de a media celda (el píxel más fino de uAvTex) hasta dar con algo; si es un
      // contorno, trae el color del brillo. Cada columna sube y baja con dos ondas que se cruzan y la llama
      // se deshace hacia la punta en chispas que suben. Se mide en pantalla y no con la distancia al
      // avatar: las alas la miden muy de menos y salía una nube alrededor de todo el cuerpo
      vec2 dn = vec2(0.0, -0.5 * uCell / uRes.y);
      vec4 src = vec4(0.0);
      float k = 0.0;
      for (int j = 1; j <= 6; j++) {
        src = texture2D(uAvTex, au + dn * float(j));
        if (src.a > 0.2) {
          k = float(j) * 0.5;
          break;
        }
      }
      if (k > 0.0 && src.a < 0.5) {
        float cx = floor(gl_FragCoord.x / uCell);
        float wv = 0.5 + 0.25 * sin(cx * 0.7 + uTime * 2.7) + 0.25 * sin(cx * 0.31 - uTime * 1.9 + 1.3);
        float top = 0.5 + 2.5 * wv;
        float hs = fract(sin(dot(vec2(cx, floor(gl_FragCoord.y / uCell - uTime * 3.0)), vec2(12.9898, 78.233))) * 43758.5453);
        if (k <= top && hs > 0.9 * (k - 0.5) / top) {
          nrgOn = 1.0;
          nrg = src.rgb;
          vec2 rg = avRange(rd);
          nrgT = rg.y > rg.x ? rg.x : 0.0;
        }
      }
    }
  }
  if (uAvOnly > 0.5 && avK < 0.5 && nrgOn < 0.5) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 253.0 / 255.0);
    return;
  }
#endif
  // Con la cámara quieta la sala ya está dibujada: solo se calcula donde hay un avatar (tapa, contorno, ojos, energía)
  if (uHold > 0.5 && avK < -0.5 && nrgOn < 0.5) {
    gl_FragColor = texture2D(uPrev, gl_FragCoord.xy / uRes);
    return;
  }
  for (int i = 0; i < 96; i++) {
    vec2 h = map(uRo + rd * t);
    if (i == 0) outside = h.x > 0.0;
    if (!outside) {
      if (h.x > 0.0) outside = true;
      t += max(-h.x, 0.02) + 0.01;
    } else {
      if (h.x < max(0.002 * (1.0 + t - uStart), t * pxA * 0.35)) { m = h.y; break; }
      t += h.x * 0.9;
    }
    if (t > uStart + MAXD) break;
  }
#ifdef AVATARS
  // El mundo tapa al avatar que quedó detrás
  if (avK > -0.5 && m >= 0.0 && t < tav) avK = -1.0;
  if (m >= 0.0 && t < nrgT) nrgOn = 0.0;
  bool av = avK > 1.5;
  if (av) {
    t = tav;
    m = AV_MAT;
  }
#else
  bool av = false;
#endif
  // El cielo se calcula una sola vez (sirve de fondo y de color de la niebla): en algunas escenas es lo
  // más caro del shader
  vec3 sk = sky(rd);
  vec3 col = sk;
  float depth = 1.0;
  if (m >= 0.0) {
    vec3 p = uRo + rd * t;
    float fd = max(t - uFogRef, 0.0);
    // La niebla del clima espesa la de la escena, pero por sí sola nunca tapa más de la mitad: antes un
    // día de niebla dejaba la sala entera del color del cielo
    float fogK = 1.0 - exp(-FOG * fd) * max(exp(-FOG * 2.5 * uFogW * fd), 1.0 - 0.5 * uFogW);
    vec3 n = vec3(0.0, 1.0, 0.0);
    float crease = 0.0;
    // Si la niebla ya lo tapa todo, ni se calcula la superficie
    if (fogK < 0.985) {
#ifdef AVATARS
      if (av) col = mix(avc.rgb, sk, fogK * 0.7); // la niebla los tapa menos que al resto
      else
#endif
      {
        // De lejos, una normal más suave (menos ruido). La esquina, solo de cerca y fuera de la niebla
        float cell = t * pxA;
        n = calcNormal(p, max(0.002, cell * 0.25), uCrease > 0.5 && cell < 0.5 && fogK < 0.9 ? cell : 0.0, crease);
        // La sombra de los rincones mide menos de un metro: si una celda cubre más de 25 cm no se ve
        float ao = cell < 0.25 ? calcAO(p, n) : 1.0;
        gAO = ao;
        vec3 sc = shade(p, n, rd, m, ao);
#ifdef AVATARS
        vec4 ground = avatarGround(p, n); // la sombra de contacto y el aura en el piso
        sc = sc * ground.w + ground.rgb;
        // La luz que lleva cada avatar, casi blanca: solo se nota donde está oscuro (de día no cambia nada)
        sc += (sc * 3.0 + vec3(0.15, 0.15, 0.165)) * min(gAvLamp, 1.0) * (1.0 - smoothstep(0.1, 0.45, max(sc.r, max(sc.g, sc.b))));
#endif
        col = mix(sc, sk, fogK);
      }
    }
    // La esquina no se traza donde no hay luz
    if (max(dot(col, vec3(0.299, 0.587, 0.114)), 0.6 * max(col.r, max(col.g, col.b))) <= 0.06) crease = 0.0;
    // La profundidad va en los bits altos (0..244, par) y la esquina en el bit más bajo.
    // 248..251 son el contorno de un avatar (con su trazo), 252 su halo, 254 queda para el brillo y 255 para el cielo.
    depth = (floor(clamp(fd / MAXD, 0.0, 0.98) * 125.0) * 2.0 + crease) / 255.0;
    // En un avatar nunca hay esquina: ese bit queda libre para marcarlo
    if (av && uAvMark > 0.5) depth += 1.0 / 255.0;
  }
  // Los rayos de luz de los focos (solo en la compu)
  col += shafts(uRo, rd, m >= 0.0 ? t : 14.0, fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5));
  // Lo muy claro se comprime hacia el blanco en vez de recortarse en 1: una pared a pleno sol conserva su
  // textura y sus sombras. Por debajo de 0.7 no cambia nada. Lo que brilla (más abajo) queda puro
  col = min(col, 0.7) + 0.3 * (1.0 - exp(-max(col - 0.7, 0.0) / 0.3));
#ifdef AVATARS
  // El contorno de los avatares, del color de su brillo: así se despegan del fondo aun en lo más oscuro.
  // Pegado al cuerpo es una línea fina: se mira de qué lado está el cuerpo y el trazo va a lo largo del
  // borde (profundidad 248 + trazo, ver edges.ts). Antes era una celda llena, y como las alas miden su
  // distancia de menos, salía una costra de varias celdas que tapaba alas, cuernos y cara. Lo que es más
  // fino que un píxel (la aureola de lejos) no tiene cuerpo al lado: sigue como un punto de color puro.
  // Encima de la silueta, la energía (ver arriba), con la marca 252: la película la pinta con su color
  // sin pasarla por la paleta de la sala y no le pone trazo
  bool lined = false;
  if (avK > 0.5 && avK < 1.5) {
    vec2 au = gl_FragCoord.xy / uRes;
    float be = step(0.5, texture2D(uAvTex, au + vec2(1.0 / uRes.x, 0.0)).a);
    float bw = step(0.5, texture2D(uAvTex, au - vec2(1.0 / uRes.x, 0.0)).a);
    float bn = step(0.5, texture2D(uAvTex, au + vec2(0.0, 1.0 / uRes.y)).a);
    float bs = step(0.5, texture2D(uAvTex, au - vec2(0.0, 1.0 / uRes.y)).a);
    float dg = (be - bw) * (bn - bs);
    if (be + bw + bn + bs > 0.5) {
      col = mix(col, avc.rgb, 0.7);
      depth = (248.0 + (bn + bs < 0.5 ? 2.0 : (be + bw < 0.5 ? 0.0 : (dg > 0.5 ? 3.0 : (dg < -0.5 ? 1.0 : 2.0))))) / 255.0;
      lined = true;
    } else if (avQ < 0.5) {
      col = mix(col, avc.rgb, 0.7);
      depth = 254.0 / 255.0; // como lo que brilla: el ASCII lo pinta con su color, sin la paleta
      lined = true;
    }
  }
  if (nrgOn > 0.5 && avK < 1.5 && !lined) {
    col = mix(col, nrg, 0.7);
    depth = 252.0 / 255.0;
  }
#endif
#ifdef HAS_GLOW
  // Cosas que brillan a través de la niebla. Donde el brillo es fuerte, la profundidad vale 254
  // como marca: el ASCII pinta ese píxel con su color puro, sin mezclarlo con la paleta.
  vec3 gw = glow(rd, m >= 0.0 ? t : 1e4);
  col += gw;
  if (max(gw.r, max(gw.g, gw.b)) > 0.5) depth = 254.0 / 255.0;
#endif
#ifdef AVATARS
  // Los ojos de los avatares y lo que brilla en ellos (aureola, alas de luz), con la misma marca
  if (avK > -0.5 && avK < 0.5) col += avc.rgb;
  if ((avK > -0.5 && avK < 0.5 && max(avc.r, max(avc.g, avc.b)) > 0.5) || avK > 2.5) depth = 254.0 / 255.0;
#endif
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), depth);
}
`

const VERT = "attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }"

type GL = WebGLRenderingContext

// Un programa ya listo. Los uniforms se buscan por nombre la primera vez y quedan guardados,
// así cada módulo sube los suyos sin que haya una lista central que mantener.
export class Program {
  private loc = new Map<string, WebGLUniformLocation | null>()
  constructor(
    readonly gl: GL,
    readonly prog: WebGLProgram,
  ) {}
  private at(name: string) {
    let l = this.loc.get(name)
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.prog, name)
      this.loc.set(name, l)
    }
    return l
  }
  use() {
    this.gl.useProgram(this.prog)
  }
  f1(name: string, x: number) {
    this.gl.uniform1f(this.at(name), x)
  }
  f2(name: string, x: number, y: number) {
    this.gl.uniform2f(this.at(name), x, y)
  }
  f3(name: string, v: readonly [number, number, number]) {
    this.gl.uniform3f(this.at(name), v[0], v[1], v[2])
  }
  f4(name: string, x: number, y: number, z: number, w: number) {
    this.gl.uniform4f(this.at(name), x, y, z, w)
  }
  i1(name: string, x: number) {
    this.gl.uniform1i(this.at(name), x)
  }
  v1(name: string, data: Float32Array) {
    this.gl.uniform1fv(this.at(name), data)
  }
  // Arreglos de vec4: el nombre es el del arreglo (ej. "uLPos"), sin [0]
  v4(name: string, data: Float32Array) {
    this.gl.uniform4fv(this.at(name), data)
  }
}

export type ShaderSource = { id: string; glsl: string }

// Compilar un shader de raymarching tarda bastante. Se hace en dos partes: arrancar (no espera)
// y terminar (pide el resultado). Con KHR_parallel_shader_compile el navegador compila en otro
// hilo y se puede preguntar si ya terminó sin trabar la página.
export const createShaderCache = <S extends ShaderSource>(gl: GL, build: (s: S) => string, onCompiled?: () => void) => {
  const programs = new Map<string, Program | null>()
  const pending = new Map<string, WebGLProgram>()
  const times = new Map<string, number>() // cuándo se pidió cada uno y, ya listo, cuántos ms tardó (took)
  const parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null

  const start = (s: S) => {
    const shader = (type: number, src: string) => {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      return sh
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, build(s)))
    gl.bindAttribLocation(prog, 0, "a")
    gl.linkProgram(prog)
    return prog
  }

  const finish = (s: S, prog: WebGLProgram): Program | null => {
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      for (const sh of gl.getAttachedShaders(prog) ?? []) {
        const log = gl.getShaderInfoLog(sh)
        if (log) console.error(`[ascii3d] ${s.id}:`, log)
      }
      console.error(`[ascii3d] ${s.id}:`, gl.getProgramInfoLog(prog))
      return null
    }
    return new Program(gl, prog)
  }

  const request = (s: S) => {
    if (programs.has(s.id) || pending.has(s.id)) return
    pending.set(s.id, start(s))
    times.set(s.id, performance.now())
  }

  // ¿Está lista? Sin esperar solo responde que sí si el navegador ya terminó en segundo plano
  const ready = (s: S, wait: boolean) => {
    if (programs.has(s.id)) return true
    request(s)
    const p = pending.get(s.id)!
    if (!wait && !(parallel && gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) return false
    pending.delete(s.id)
    const prog = finish(s, p)
    if (prog) {
      // Un dibujo de 1 píxel obliga al driver a terminar ahora, tapado por la estática
      gl.viewport(0, 0, 1, 1)
      prog.use()
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    programs.set(s.id, prog)
    times.set(s.id, performance.now() - times.get(s.id)!)
    onCompiled?.()
    return true
  }

  return {
    parallel: !!parallel,
    request,
    ready,
    // ¿Hay algo compilándose en segundo plano? Mientras, la GPU contesta tarde: no es momento de medir la calidad
    busy: () => !!parallel && [...pending.values()].some((p) => !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR)),
    has: (id: string) => programs.has(id),
    took: (id: string) => (programs.has(id) ? times.get(id) : undefined), // ms desde que se pidió hasta que estuvo listo
    get: (id: string) => programs.get(id) ?? null,
  }
}

// El triángulo que tapa toda la pantalla (el shader hace el resto)
export const fullscreenTriangle = (gl: GL) => {
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
}
