import type { Scene3D } from "./types"
import { g } from "./types"
import { BASE, CHECK, DROP, FALLS, GAP, LAST, LEVELS, PORTAL, ROWS, obbyFloor } from "../obby"

// --- El obby: losas que flotan en el vacío, una por fila, en seis niveles (obby.ts). Cada nivel tiene su color; los
// puntos de control que ya se pisaron se prenden en verde. La puerta de vuelta al pasillo está a la izquierda de la
// primera losa (de frente taparía a quien juega) y en la última hay un aro de luz.
// uObby: hasta qué punto de control llegó uno, y por dónde van las que se mueven (0 a 1, una ida y vuelta). uFall: las
// plataformas pisadas, que tiemblan y se caen (obbyFalls)

const END_Y = BASE[LEVELS.length]
const TH = 0.4 // el grosor de las losas
// Un número por nivel, elegido con lv
const byLevel = (vals: string[]) => vals.map((v, i) => (i < vals.length - 1 ? `lv < ${i}.5 ? ${v} : ` : v)).join("")

const obby = /* glsl */ `
#define FOG 0.03
#define MAXD 45.0

uniform vec2 uObby;
uniform vec4 uFall[${FALLS}];
float gWarn; // de la última losa pedida a padOf: cuánto le falta para caerse (0 nada, 1 ya)

// La losa de la fila r: x, y (la tapa), medio ancho y medio fondo. La misma cuenta que padOf() en obby.ts
vec4 padOf(float r) {
  gWarn = 0.0;
  float lv = min(floor(r / ${g(ROWS)} + 0.01), ${g(LEVELS.length - 1)});
  float k = r - lv * ${g(ROWS)};
  vec4 L = ${byLevel(LEVELS.map((l) => `vec4(${g(l.x)}, ${g(l.rise)}, ${g(l.w)}, ${g(l.d)})`))};
  float y = (${byLevel(BASE.slice(0, -1).map(g))}) + L.y * k;
  if (mod(r + 0.01, ${g(ROWS)}) < 0.5) return vec4(0.0, y, ${g(CHECK.w)}, ${g(CHECK.d)});
  float s = mod(k + 0.01, 4.0);
  float side = s < 0.5 ? 0.0 : (s < 1.5 ? 1.0 : (s < 2.5 ? 0.0 : -1.0));
  if (${LEVELS.flatMap((l, i) => (l.move ? [`abs(lv - ${g(i)}) < 0.5`] : [])).join(" || ")}) side = sin((uObby.y + k * 0.25) * 6.2831853);
  float x = L.x * side;
  for (int i = 0; i < ${FALLS}; i++) {
    if (abs(uFall[i].x - r) > 0.5) continue;
    y -= uFall[i].y;
    x += uFall[i].z;
    gWarn = uFall[i].w;
    if (uFall[i].y > ${g(DROP)}) y = -1e3; // ya no se ve
  }
  return vec4(x, y, L.zw);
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
  float rest = max(${g(GAP - CHECK.d)}, max(abs(p.x) - ${g(CHECK.w)}, max(p.y - ${g(END_Y)}, ${g(-TH - DROP)} - p.y)));
  vec2 r = vec2(min(d, rest), 2.0);
  vec3 q = p - vec3(${g(-CHECK.w)}, 0.0, 0.0);
  float jambs = min(sdBox(vec3(q.x, q.y - 0.8, abs(q.z) - 0.55), vec3(0.07, 0.8, 0.07)), sdBox(q - vec3(0.0, 1.62, 0.0), vec3(0.07, 0.07, 0.62)));
  r = opU(r, vec2(jambs, 4.0));
  r = opU(r, vec2(sdBox(q - vec3(-0.04, 0.8, 0.0), vec3(0.015, 0.78, 0.48)), 5.0));
  vec3 pq = p - vec3(${g(PORTAL[0])}, ${g(END_Y + 1.2)}, ${g(PORTAL[1])});
  return opU(r, vec2(length(vec2(length(pq.xy) - 1.0, pq.z)) - 0.06, 7.0));
}

vec3 sky(vec3 rd) {
  // Noche azul, con un resplandor parejo en el horizonte para que las losas de lejos se recorten
  return mix(vec3(0.015, 0.02, 0.05), vec3(0.08, 0.1, 0.17), exp(-abs(rd.y) * 5.0));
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
    float lv = min(floor(r / ${g(ROWS)} + 0.01), ${g(LEVELS.length - 1)});
    vec3 tint = ${byLevel(["vec3(0.35, 0.85, 1.0)", "vec3(1.0, 0.45, 0.75)", "vec3(0.7, 0.5, 1.0)", "vec3(1.0, 0.55, 0.25)", "vec3(0.4, 0.55, 1.0)", "vec3(1.0, 0.9, 0.45)"])};
    if (mod(r + 0.01, ${g(ROWS)}) < 0.5) tint = r / ${g(ROWS)} < uObby.x + 0.1 ? vec3(0.35, 1.0, 0.5) : vec3(0.75, 0.77, 0.85);
    tint = mix(tint, vec3(1.0, 0.12, 0.08), gWarn); // se pone roja mientras aguanta
    // El borde de la tapa, prendido del color del nivel: marca hasta dónde se puede pisar
    float edge = min(b.z - abs(p.x - b.x), b.w - abs(p.z + r * ${g(GAP)}));
    float rim = top * (1.0 - smoothstep(0.06, 0.14, edge));
    return mix(vec3(0.45, 0.47, 0.54), tint * 0.6, 0.7) * lit + tint * (0.7 * rim + 0.12 * (1.0 - top));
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
  blurb: "espacio 18 · seis niveles de parkour contra reloj sobre el vacío, con quien esté en la sala",
  en: { name: "obby", blurb: "space 18 · six timed parkour levels over the void, with whoever is in the room" },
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
