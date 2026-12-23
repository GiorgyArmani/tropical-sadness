import type { Scene3D } from "./types"
import { g } from "./types"
import { ABYSS, END, GAP, LANE, PAD, PORTAL, ROW0, ROWS, START, TIER_Y, floor } from "../parkour"

// --- El espectrograma: filas de plataformas sobre el vacío negro (parkour.ts). Cada plataforma es una
// columna cuadrada que baja hasta perderse, a una de cinco alturas. La que suena brilla del color de la
// forma con que sonó. Se entra por una puerta suelta en la losa de la entrada; al fondo, sobre la otra
// losa, un portal de luz devuelve al pasillo. Quien juega se ve en su forma en el pase de los avatares.
// uRowsA, uRowsB: las alturas de las 8 filas (un número por fila: izquierda * 25 + centro * 5 + derecha,
// el recorrido cambia con la pista); uPad: la plataforma que sonó (fila, carril, segundos, forma)

const espectrograma = /* glsl */ `
#define FOG 0.035
#define MAXD 45.0

uniform vec4 uRowsA;
uniform vec4 uRowsB;
uniform vec4 uPad;

// El escalón de cada carril de la fila r (0..4)
vec3 rowTiers(float r) {
  float c = r < 3.5 ? (r < 1.5 ? (r < 0.5 ? uRowsA.x : uRowsA.y) : (r < 2.5 ? uRowsA.z : uRowsA.w))
    : (r < 5.5 ? (r < 4.5 ? uRowsB.x : uRowsB.y) : (r < 6.5 ? uRowsB.z : uRowsB.w));
  return vec3(floor(c / 25.0 + 0.01), mod(floor(c / 5.0 + 0.01), 5.0), mod(c + 0.01, 5.0) - 0.01);
}
vec3 shapeCol(float s) { return s < 0.5 ? vec3(0.35, 0.9, 1.0) : (s < 1.5 ? vec3(1.0, 0.44, 0.77) : vec3(1.0, 0.75, 0.3)); }

const vec3 DOOR = vec3(0.0, 0.0, 2.45);

vec2 map(vec3 p) {
  vec2 r = vec2(1e3, 0.0);
  // Las losas de la entrada y del final, también columnas que se pierden abajo
  r = opU(r, vec2(sdBox(p - vec3(0.0, ${g(ABYSS / 2)}, ${g((START.z0 + START.z1) / 2)}), vec3(${g(START.x)}, ${g(-ABYSS / 2)}, ${g((START.z1 - START.z0) / 2)})), 3.0));
  r = opU(r, vec2(sdBox(p - vec3(0.0, ${g((END.y + ABYSS) / 2)}, ${g((END.z0 + END.z1) / 2)}), vec3(${g(END.x)}, ${g((END.y - ABYSS) / 2)}, ${g((END.z1 - END.z0) / 2)})), 3.0));
  // La plataforma de esta celda (fila y carril más cercanos). Las de al lado están por lo menos a la
  // distancia al borde de la celda más el espacio libre entre plataformas: el paso nunca se las salta. Ese
  // tope no puede ser casi cero (era el borde + 0.02): de lejos el rayo lo tomaba por un choque y dibujaba
  // los bordes invisibles de las celdas (rayas y arcos en el vacío)
  float row = clamp(floor((${g(ROW0)} - p.z) / ${g(GAP)} + 0.5), 0.0, ${g(ROWS - 1)});
  float lane = clamp(floor(p.x / ${g(LANE)} + 0.5), -1.0, 1.0);
  vec3 q = vec3(p.x - lane * ${g(LANE)}, p.y, p.z - (${g(ROW0)} - ${g(GAP)} * row));
  vec3 T = rowTiers(row);
  float tier = floor((lane < -0.5 ? T.x : (lane < 0.5 ? T.y : T.z)) + 0.5);
  float h = ${g(TIER_Y[0])} + tier * ${g(TIER_Y[1] - TIER_Y[0])};
  // Una columna cuadrada con la tapa en h, hasta el fondo (los cantos apenas redondeados)
  float d = sdBox(q - vec3(0.0, (h + ${g(ABYSS)}) * 0.5, 0.0), vec3(${g(PAD - 0.03)}, (h - ${g(ABYSS)}) * 0.5 - 0.03, ${g(PAD - 0.03)})) - 0.03;
  float bx = min(lane > -0.5 ? q.x + ${g(LANE / 2)} : 1e3, lane < 0.5 ? ${g(LANE / 2)} - q.x : 1e3);
  float bz = min(row > 0.5 ? ${g(GAP / 2)} - q.z : 1e3, row < ${g(ROWS - 1.5)} ? q.z + ${g(GAP / 2)} : 1e3);
  r = opU(r, vec2(min(d, min(max(bx, 0.0) + ${g(LANE / 2 - PAD)}, max(bz, 0.0) + ${g(GAP / 2 - PAD)})), 2.0));
  // La puerta suelta de la entrada (vuelve al pasillo) y el portal del final: un aro de luz parado
  if (p.z > 1.8) {
    vec3 dq = p - DOOR;
    float jambs = min(sdBox(vec3(abs(dq.x) - 0.55, dq.y - 0.8, dq.z), vec3(0.07, 0.8, 0.07)), sdBox(dq - vec3(0.0, 1.62, 0.0), vec3(0.62, 0.07, 0.07)));
    r = opU(r, vec2(jambs, 4.0));
    r = opU(r, vec2(sdBox(dq - vec3(0.0, 0.8, -0.04), vec3(0.48, 0.78, 0.015)), 5.0));
  }
  vec3 pq = p - vec3(${g(PORTAL[0])}, ${g(END.y + 1.2)}, ${g(PORTAL[1])});
  r = opU(r, vec2(length(vec2(length(pq.xy) - 1.0, pq.z)) - 0.06, 7.0));
  return r;
}

vec3 sky(vec3 rd) {
  // El vacío: negro azulado, con un leve resplandor abajo, donde se pierden las columnas
  return mix(vec3(0.03, 0.035, 0.06), vec3(0.01, 0.01, 0.02), smoothstep(-0.3, 0.4, rd.y));
}

vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  // Oscuro pero legible: la tapa de cada plataforma, casi blanca; los costados se hunden en la oscuridad.
  // Una luz casi blanca desde arriba de la cámara, para que se vea dónde se cae
  vec3 me = uRo + vec3(0.0, 1.5, 0.0) - p;
  float near = 1.6 / (1.0 + dot(me, me) * 0.06) * clamp(dot(n, normalize(me)) * 0.7 + 0.3, 0.0, 1.0);
  float top = smoothstep(0.5, 0.9, n.y);
  float deep = exp(min(p.y, 0.0) * 0.5); // los costados se apagan hacia el fondo
  vec3 lit = vec3(0.95, 0.96, 1.0) * (0.22 + 0.55 * top + near) * deep * (0.6 + 0.4 * ao);
  if (m < 2.5) {
    // La plataforma: más clara cuanto más alta (se lee el tono de lejos) y encendida un momento al sonar,
    // del color de la forma
    float row = clamp(floor((${g(ROW0)} - p.z) / ${g(GAP)} + 0.5), 0.0, ${g(ROWS - 1)});
    float lane = clamp(floor(p.x / ${g(LANE)} + 0.5), -1.0, 1.0);
    vec3 T = rowTiers(row);
    float tier = floor((lane < -0.5 ? T.x : (lane < 0.5 ? T.y : T.z)) + 0.5);
    float hit = step(abs(row - uPad.x), 0.1) * step(abs(lane + 1.0 - uPad.y), 0.1) * exp(-uPad.z * 2.5);
    vec3 base = vec3(0.42, 0.44, 0.52) * (0.75 + 0.12 * tier * top);
    return base * lit + shapeCol(uPad.w) * hit * (0.6 + 1.2 * top);
  }
  if (m < 3.5) return vec3(0.42, 0.43, 0.48) * lit; // las losas
  if (m < 4.5) return vec3(0.85, 0.8, 0.62) * lit; // el marco de la puerta
  if (m < 5.5) return vec3(0.4, 0.38, 0.45) * lit; // la puerta
  return vec3(1.4, 1.45, 1.5); // el portal
}
`

export const ESPECTROGRAMA: Scene3D = {
  id: "espectrograma",
  name: "espectrograma",
  label: "el espectrograma",
  blurb: "espacio 17 · salta de plataforma en plataforma: cada forma suena distinto, más arriba más agudo",
  en: { name: "spectrogram", blurb: "space 17 · jump from platform to platform: each shape sounds different, higher is higher-pitched", action: "hear the clue" },
  glsl: espectrograma,
  exposure: 1.9,
  saturation: 0.8,
  grade: 0.15,
  avatars: true,
  camera: {
    target: [0, 1.6, 1.2],
    yaw: 0,
    pitch: 0,
    frame: 1.4,
    clip: 1e4,
    pitchRange: [-1.2, 1.2],
    walk: {
      drift: 0,
      // Más rápido que caminar en otras salas (1.8 → 2.5 m/s): un salto desde el centro de una plataforma cae
      // en el centro de la siguiente, y a la más alta se llega sin tener que despegar en el lugar justo
      speed: 1.4,
      loop: 30,
      fov: 72,
      flash: 1.2,
      // Afuera de las plataformas hay aire, no paredes: la cámara puede quedar sobre el vacío
      roam: { center: [0, -10.7], radius: 15, floor, open: true, parkour: "notas", exitAt: PORTAL, exitR: 0.8 },
    },
    exitDoor: { at: [0, 0.8, 2.45], facing: [0, 0, -1] },
    action: { at: [0, 1.0, -1.2], near: 3, label: "escuchar la pista" },
  },
}
