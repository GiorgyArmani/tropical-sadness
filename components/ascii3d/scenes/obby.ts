import type { Scene3D } from "./types"
import { g } from "./types"
import { CEMETERY } from "./cemetery"
import { CREST_SCENE } from "./crest"
import { DESERT } from "./desert"
import { ISLAND } from "./island"
import { SHORE } from "./shore"
import { TORRE } from "./torre"
import { VALLEY } from "./valley"
import { XMAS } from "./xmas"
import { CHECK, DROP, FALLS, GAP, LAST, LEVELS, OBBY_ROOMS, PORTAL, ROWS, obbyFloor } from "../obby"

// --- El obby: losas que flotan en el vacío, una por fila, en seis niveles (obby.ts). Su color va con el fondo; los
// puntos de control que ya se pisaron se prenden en verde. La puerta de vuelta al pasillo está a la izquierda de la
// primera losa (de frente taparía a quien juega) y en la última hay un aro de luz.
// Los niveles cambian cada día: sus medidas llegan en uLv (x, rise, w, d; con d negativo, se mueven).
// uObby: hasta qué punto de control llegó uno, por dónde van las que se mueven (0 a 1, una ida y vuelta), la altura de la
// última losa y la más baja. uFall: las plataformas pisadas, que tiemblan y se caen (obbyFalls)
// uBg: el fondo. Cada nivel tiene el de una sala: el cielo es el mismo código de esa sala (skyOf) y, muy abajo, un suelo
// que la recuerda (below)

const TH = 0.4 // el grosor de las losas
// El color de las losas con cada fondo (en el orden de OBBY_ROOMS), para que siempre se recorten
const TINTS = ["vec3(1.0, 0.45, 0.75)", "vec3(1.0, 0.9, 0.45)", "vec3(0.35, 0.85, 1.0)", "vec3(0.3, 0.95, 1.0)", "vec3(0.45, 0.55, 1.0)", "vec3(1.0, 0.5, 0.9)", "vec3(0.35, 0.85, 1.0)", "vec3(1.0, 0.5, 0.7)"]

// Las salas de OBBY_ROOMS y lo que usa el cielo de cada una (constantes y funciones suyas)
const ROOMS: Record<string, [Scene3D, string[]]> = {
  isla: [ISLAND, []],
  cementerio: [CEMETERY, []],
  orilla: [SHORE, ["MOON"]],
  cresta: [CREST_SCENE, ["SUN", "pal"]],
  desierto: [DESERT, ["dayK"]],
  valle: [VALLEY, []],
  torre: [TORRE, ["dayK"]],
  navidad: [XMAS, []],
}
// El cielo de la sala i, sacado de su GLSL y con un número en sus nombres para que no choquen: sky pasa a ser sky0, sky1...
const skyOf = (id: string, i: number) => {
  const [scene, uses] = ROOMS[id]
  const names = [...uses, "sky"]
  const code = names.map((n) => {
    const def = scene.glsl.match(new RegExp(`^(?:const vec3 ${n} =.*|\\w+ ${n}\\(.*\\}|\\w+ ${n}\\([^]*?^\\})$`, "m"))
    if (!def) throw new Error(`obby: el cielo de ${id} no tiene ${n}`)
    return def[0]
  })
  return names.reduce((c, n) => c.replace(new RegExp(`\\b${n}\\b`, "g"), `${n}${i}`), code.join("\n"))
}

const obby = /* glsl */ `
#define FOG 0.015
#define MAXD 45.0

uniform vec4 uObby;
uniform vec4 uLv[${LEVELS}];
uniform vec3 uBg;
uniform vec4 uFall[${FALLS}];
float gWarn; // de la última losa pedida a padOf: cuánto le falta para caerse (0 nada, 1 ya)

// La losa de la fila r: x, y (la tapa), medio ancho y medio fondo. La misma cuenta que padOf() en obby.ts
vec4 padOf(float r) {
  gWarn = 0.0;
  float lv = min(floor(r / ${g(ROWS)} + 0.01), ${g(LEVELS - 1)});
  float k = r - lv * ${g(ROWS)};
  vec4 L = vec4(0.0);
  float y = 0.0;
  for (int i = 0; i < ${LEVELS}; i++) {
    if (float(i) > lv + 0.5) break;
    L = uLv[i];
    y += L.y * (float(i) < lv - 0.5 ? ${g(ROWS)} : k);
  }
  if (mod(r + 0.01, ${g(ROWS)}) < 0.5) return vec4(0.0, y, ${g(CHECK.w)}, ${g(CHECK.d)});
  float s = mod(k + 0.01, 4.0);
  float side = s < 0.5 ? 0.0 : (s < 1.5 ? 1.0 : (s < 2.5 ? 0.0 : -1.0));
  if (L.w < 0.0) side = sin((uObby.y + k * 0.25) * 6.2831853);
  float x = L.x * side;
  for (int i = 0; i < ${FALLS}; i++) {
    if (abs(uFall[i].x - r) > 0.5) continue;
    y -= uFall[i].y;
    x += uFall[i].z;
    gWarn = uFall[i].w;
    if (uFall[i].y > ${g(DROP)}) y = -1e3; // ya no se ve
  }
  return vec4(x, y, L.z, abs(L.w));
}
float rowOf(float z) { return clamp(floor(-z / ${g(GAP)} + 0.5), 0.0, ${g(LAST)}); }
float padDist(vec3 p, float r) {
  if (r < -0.5 || r > ${g(LAST + 0.5)}) return 1e3;
  vec4 b = padOf(r);
  return sdBox(p - vec3(b.x, b.y - ${g(TH / 2)}, -r * ${g(GAP)}), vec3(b.z, ${g(TH / 2)}, b.w) - 0.03) - 0.03;
}

vec2 map(vec3 p) {
  // La losa de esta fila y la de la fila vecina más cercana. Las demás están por lo menos a media fila más el hueco
  // entre losas, o fuera de la caja que las encierra a todas: el rayo nunca se las salta
  float row = rowOf(p.z);
  float d = min(padDist(p, row), padDist(p, row + (p.z < -row * ${g(GAP)} ? 1.0 : -1.0)));
  float rest = max(${g(GAP - CHECK.d)}, max(abs(p.x) - ${g(CHECK.w)}, max(p.y - max(uObby.z, 0.0), uObby.w - ${g(TH + DROP)} - p.y)));
  vec2 r = vec2(min(d, rest), 2.0);
  vec3 q = p - vec3(${g(-CHECK.w)}, 0.0, 0.0);
  float jambs = min(sdBox(vec3(q.x, q.y - 0.8, abs(q.z) - 0.55), vec3(0.07, 0.8, 0.07)), sdBox(q - vec3(0.0, 1.62, 0.0), vec3(0.07, 0.07, 0.62)));
  r = opU(r, vec2(jambs, 4.0));
  r = opU(r, vec2(sdBox(q - vec3(-0.04, 0.8, 0.0), vec3(0.015, 0.78, 0.48)), 5.0));
  vec3 pq = p - vec3(${g(PORTAL[0])}, uObby.z + 1.2, ${g(PORTAL[1])});
  return opU(r, vec2(length(vec2(length(pq.xy) - 1.0, pq.z)) - 0.06, 7.0));
}

${OBBY_ROOMS.map(skyOf).join("\n")}

// El suelo de la sala k, muy abajo, en el punto q. c: el color de su horizonte
vec3 below(float k, vec2 q, vec3 c) {
  float lit = 0.25 + 0.75 * uLight; // las que siguen la hora real
  float n = fbm2(q * 0.06);
  if (k < 0.5) {
    // La isla: el mar, y la isla más adelante, con su playa y su verde
    float d = length(q - vec2(-26.0, -70.0)) + 8.0 * n;
    vec3 sea = mix(vec3(0.02, 0.16, 0.24), vec3(0.1, 0.5, 0.55), noise2(q * vec2(0.12, 0.4) + vec2(0.0, uTime * 0.5))) * lit;
    return mix(mix(vec3(0.1, 0.38, 0.14), vec3(0.85, 0.75, 0.5), smoothstep(15.0, 17.0, d)) * lit, sea, smoothstep(21.0, 22.0, d));
  }
  if (k < 1.5) {
    // El cementerio: tierra violeta con velas prendidas entre las tumbas
    vec2 id = floor(q / 5.0);
    float v = step(0.6, hash2(id)) * (1.0 - smoothstep(0.3, 1.0, length(fract(q / 5.0) - 0.5) * 5.0)) * (0.7 + 0.3 * sin(uTime * 6.0 + hash2(id) * 40.0));
    return vec3(0.16, 0.08, 0.2) * (0.5 + n) + vec3(1.0, 0.6, 0.25) * v;
  }
  if (k < 2.5) {
    // La orilla: agua negra y las olas que rompen
    float w = sin(q.y * 0.22 + n * 6.0 - uTime * 0.6);
    return vec3(0.03, 0.045, 0.07) + vec3(0.5, 0.55, 0.62) * smoothstep(0.86, 1.0, w) * (0.4 + n);
  }
  if (k < 3.5) return mix(vec3(0.55, 0.16, 0.5), vec3(1.0, 0.72, 0.66), smoothstep(0.3, 0.7, fbm2(q * 0.04 + uTime * 0.02))); // la cresta: un mar de nubes
  if (k < 4.5) {
    // El desierto: dunas, con el lomo claro de un lado
    float dn = fract(q.y * 0.035 + n * 1.4);
    return mix(vec3(0.5, 0.3, 0.14), vec3(1.0, 0.75, 0.42), dn) * lit;
  }
  if (k < 5.5) {
    // El valle: la laguna al medio y las laderas de frailejones
    float s = abs(q.x + 14.0) - 16.0 - 14.0 * n;
    vec3 land = mix(vec3(0.16, 0.3, 0.13), vec3(0.45, 0.5, 0.25), noise2(q * 0.25)) * lit;
    return mix(mix(vec3(0.03, 0.12, 0.18), c, 0.45), land, smoothstep(0.0, 1.5, s));
  }
  if (k < 6.5) {
    // La torre: caracas, las cuadras y sus luces
    vec2 id = floor(q / 3.0);
    vec2 f = abs(fract(q / 3.0) - 0.5);
    float h = hash2(id);
    vec3 blk = mix(vec3(0.42, 0.24, 0.17), vec3(0.6, 0.58, 0.53), h) * step(max(f.x, f.y), 0.4) * lit * 0.8;
    return blk + mix(vec3(1.0, 0.7, 0.35), vec3(0.8, 0.9, 1.0), step(0.8, h)) * step(0.45, h) * (1.0 - smoothstep(0.1, 0.25, length(f))) * (1.0 - uLight);
  }
  // La navidad: nieve, y los pinos vistos desde arriba
  vec2 id = floor(q / 6.0);
  float pine = step(0.45, hash2(id)) * (1.0 - smoothstep(1.4, 1.8, length(fract(q / 6.0) - 0.5) * 6.0));
  return mix(vec3(0.3, 0.36, 0.46) * (0.6 + 0.6 * n), vec3(0.03, 0.12, 0.08), pine);
}

vec3 room(float k, vec3 rd) {
  vec3 c = ${OBBY_ROOMS.map((_, i) => (i < OBBY_ROOMS.length - 1 ? `k < ${i}.5 ? sky${i}(rd) : ` : `sky${i}(rd)`)).join("")};
  if (rd.y < -0.01) {
    float t = (uRo.y - uObby.w + 25.0) / -rd.y;
    // Lejos, una celda tapa varias cuadras (u olas, velas o pinos) y el dibujo se vuelve ruido: ahí queda el color del horizonte
    float cell = (k > 0.5 && k < 2.5) || k > 5.5 ? t * 2.0 * uTan / (uRes.y * -rd.y) : 0.0;
    c = mix(c, below(k, uRo.xz + rd.xz * t, c), exp(-t * 0.006) * (1.0 - smoothstep(1.0, 8.0, cell)));
  }
  // De día, más apagado que en su sala: adelante tienen que leerse las plataformas. La orilla, más clara: era casi negra
  c *= k > 2.5 && k < 3.5 ? 0.4 : k > 1.5 && k < 2.5 ? 2.0 : k > 6.5 ? 1.1 : mix(1.2, 0.5, uLight);
  // Lo claro se comprime sin cambiar de tono, nunca más de 0.55: con la exposición de esta sala, el sol bajo del desierto
  // dejaba medio fondo en blanco
  float m = max(c.r, max(c.g, c.b));
  return m > 0.35 ? c * (0.35 + 0.2 * (1.0 - exp((0.35 - m) / 0.4))) / m : c;
}
vec3 sky(vec3 rd) {
  // Al cambiar de nivel un fondo se deshace en el otro, punto por punto: así room() va una sola vez (dos, o un bucle, tardan
  // de 2 a 8 veces más en compilar)
  return room(hash2(floor(rd.xy * 90.0) + floor(rd.zx * 90.0)) < uBg.z ? uBg.y : uBg.x, rd);
}

vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  // Una luz casi blanca desde arriba de la cámara, y las tapas siempre claras: se ve dónde se cae
  vec3 me = uRo + vec3(0.0, 1.5, 0.0) - p;
  float near = 0.7 / (1.0 + dot(me, me) * 0.06) * clamp(dot(n, normalize(me)) * 0.7 + 0.3, 0.0, 1.0);
  float top = smoothstep(0.5, 0.9, n.y);
  vec3 lit = vec3(0.95, 0.96, 1.0) * (0.2 + 0.5 * top + near) * (0.6 + 0.4 * ao);
  if (m < 2.5) {
    float r = rowOf(p.z);
    vec4 b = padOf(r);
    vec3 tint = ${TINTS.map((c, i) => (i < TINTS.length - 1 ? `uBg.y < ${i}.5 ? ${c} : ` : c)).join("")};
    if (mod(r + 0.01, ${g(ROWS)}) < 0.5) tint = r / ${g(ROWS)} < uObby.x + 0.1 ? vec3(0.35, 1.0, 0.5) : vec3(0.75, 0.77, 0.85);
    tint = mix(tint, vec3(1.0, 0.12, 0.08), gWarn); // se pone roja mientras aguanta
    // El borde de la tapa, prendido del color del nivel: marca hasta dónde se puede pisar
    float edge = min(b.z - abs(p.x - b.x), b.w - abs(p.z + r * ${g(GAP)}));
    float rim = top * (1.0 - smoothstep(0.06, 0.14, edge));
    return mix(vec3(0.45, 0.47, 0.54), tint * 0.6, 0.7) * lit + tint * (0.7 * rim + 0.25 * (1.0 - top));
  }
  if (m < 4.5) return vec3(0.85, 0.82, 0.72) * lit; // el marco de la puerta
  if (m < 5.5) return vec3(0.4, 0.38, 0.45) * lit; // la puerta
  return vec3(1.4, 1.45, 1.5); // el portal
}
`

export const OBBY: Scene3D = {
  id: "obby",
  name: "obby",
  label: "el obby",
  blurb: "espacio 18 · seis niveles de parkour contra reloj, nuevos cada día, con quien esté en la sala",
  en: { name: "obby", blurb: "space 18 · six timed parkour levels, new every day, with whoever is in the room" },
  glsl: obby,
  exposure: 1.9,
  saturation: 0.9,
  grade: 0.15,
  avatars: true,
  camera: {
    target: [0, 1.6, 0],
    yaw: 0,
    pitch: 0,
    frame: 1.4,
    clip: 1e4,
    pitchRange: [-1.2, 1.2],
    walk: {
      drift: 0,
      speed: 1.4, // como en el espectrograma: con esta velocidad están medidos los saltos (obby.test.mjs)
      loop: 30,
      fov: 72,
      flash: 0.6,
      roam: { center: [0, (-LAST * GAP) / 2], radius: (LAST * GAP) / 2 + 8, floor: obbyFloor, open: true, parkour: "obby", exitAt: PORTAL, exitR: 0.5 },
    },
    exitDoor: { at: [-CHECK.w, 0.8, 0], facing: [1, 0, 0] },
  },
}
