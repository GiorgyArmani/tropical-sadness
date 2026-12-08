import type { Scene3D } from "./types"

// --- El anfiteatro: gradas griegas en media luna, la orquesta abajo y el escenario con su muro de
// columnas. En el muro, la pantalla grande donde se ven los streams de los eventos (el video llega como
// textura: uVideo, ver stream.ts); sin evento muestra el logo (y estática mientras carga). Se llega por una puerta arriba, detrás
// de la última fila, mirando la pantalla. Al aire libre, con el cielo y el clima reales y dos antorchas.
// Medidas (las mismas en el GLSL y en amphFloor): la orquesta es un círculo de 5 m; 10 filas de 0.8 m de
// fondo y 0.4 m de alto hasta r = 13; un pasillo arriba hasta 14.5 y el muro del fondo. Todo de z > -0.5

const amphitheater = /* glsl */ `
#define FOG 0.018
#define MAXD 120.0

uniform sampler2D uVideo; // el cuadro del stream (unidad 2)
uniform float uVideoOn; // 1: hay video; 0: estática

float sdBox2(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

// Las gradas, el pasillo de arriba y el muro del fondo: un perfil en (radio, altura) que gira, cortado en z = -0.5
float cavea(vec3 p) {
  vec2 q = vec2(length(p.xz) - 5.0, p.y);
  float k = clamp(floor(q.x / 0.8), 0.0, 9.0);
  float d = 1e3;
  for (int j = -1; j <= 1; j++) {
    float kk = clamp(k + float(j), 0.0, 9.0);
    d = min(d, sdBox2(q - vec2((kk + 0.5) * 0.8, (kk + 1.0) * 0.2), vec2(0.4, (kk + 1.0) * 0.2)));
  }
  d = min(d, sdBox2(q - vec2(8.75, 2.0), vec2(0.75, 2.0))); // el pasillo
  d = min(d, sdBox2(q - vec2(9.75, 2.6), vec2(0.25, 2.6))); // el muro
  return max(d, -(p.z + 0.5));
}

const vec3 SCREEN = vec3(0.0, 5.0, -7.38); // el centro de la pantalla (12 x 6.75 m)
const vec3 DOOR = vec3(0.0, 4.0, 14.42);

vec2 map(vec3 p) {
  vec2 r = vec2(p.y, 1.0);
  r = opU(r, vec2(cavea(p), 2.0));
  // Lejos del escenario no hace falta calcularlo
  if (p.z < -3.0) {
    r = opU(r, vec2(sdBox(p - vec3(0.0, 0.5, -6.0), vec3(9.5, 0.5, 1.5)), 3.0)); // el escenario
    r = opU(r, vec2(sdBox(p - vec3(0.0, 4.9, -8.0), vec3(11.5, 4.9, 0.5)), 4.0)); // el muro de atrás
    // Columnas a los lados de la pantalla (x = ±7.5, ±9, ±10.5) y la viga de arriba
    float cx = clamp(floor(abs(p.x) / 1.5 + 0.5), 5.0, 7.0) * 1.5;
    float col = sdCapsule(vec3(abs(p.x) - cx, p.y, p.z + 7.1), vec3(0.0, 1.0, 0.0), vec3(0.0, 9.0, 0.0), 0.28);
    r = opU(r, vec2(min(col, sdBox(p - vec3(0.0, 9.25, -7.1), vec3(11.0, 0.25, 0.4))), 5.0));
    // La pantalla: marco y vidrio
    r = opU(r, vec2(sdBox(p - SCREEN + vec3(0.0, 0.0, 0.07), vec3(6.3, 3.6, 0.06)), 6.0));
    r = opU(r, vec2(sdBox(p - SCREEN, vec3(6.0, 3.375, 0.02)), 7.0));
    // Antorchas en las puntas del escenario: palo y llama
    vec3 tq = vec3(abs(p.x) - 9.0, p.y, p.z + 4.8);
    r = opU(r, vec2(sdCapsule(tq, vec3(0.0, 1.0, 0.0), vec3(0.0, 2.3, 0.0), 0.06), 6.0));
    r = opU(r, vec2(sdEllipsoid(tq - vec3(0.0, 2.48, 0.0), vec3(0.12, 0.22, 0.12)), 10.0));
    // Fuera de la zona: nunca más lejos que el escenario (todo está en z <= -4.5). Sin este tope el rayo saltaba por
    // encima del muro y la viga; con el margen hasta -4.5 cruza z = -3 en pasos finitos (con -3 se acercaba sin llegar)
  } else r.x = min(r.x, p.z + 4.5);
  // La puerta de vuelta al pasillo, contra el muro del fondo
  if (p.z > 12.0) {
    vec3 dq = p - DOOR;
    float jambs = min(sdBox(vec3(abs(dq.x) - 0.55, dq.y - 0.8, dq.z), vec3(0.07, 0.8, 0.07)), sdBox(dq - vec3(0.0, 1.62, 0.0), vec3(0.62, 0.07, 0.07)));
    r = opU(r, vec2(jambs, 8.0));
    r = opU(r, vec2(sdBox(dq - vec3(0.0, 0.8, 0.04), vec3(0.48, 0.78, 0.015)), 9.0));
  } else r.x = min(r.x, 14.3 - p.z); // igual que el escenario: la puerta está toda en z >= 14.3
  return r;
}

// Lo que muestra la pantalla en uv (0..1, y hacia arriba): el stream o estática
vec3 screenAt(vec2 uv) {
  if (uVideoOn > 0.5) {
    vec3 c = texture2D(uVideo, vec2(uv.x, 1.0 - uv.y)).rgb;
    // Contraste en curva S y algo más de color: en ASCII los medios tonos se pierden entre glifos parecidos
    c = smoothstep(0.08, 0.92, c);
    return max(mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.35), 0.0);
  }
  float s = hash2(floor(uv * vec2(64.0, 36.0)) + floor(uTime * 12.0) * 7.0);
  return vec3(0.4, 0.45, 0.5) * (0.25 + s * 0.75);
}

vec3 sky(vec3 rd) {
  float y = clamp(rd.y, 0.0, 1.0);
  vec3 c = mix(uSkyHor, uSkyTop, pow(y, 0.45));
  vec2 cp = rd.xz / max(rd.y, 0.05) * 1.2 + vec2(uTime * 0.02, 0.0);
  float cl = smoothstep(0.62 - uClouds * 0.4, 0.95, fbm2(cp)) * step(0.0, rd.y);
  c = mix(c, uSkyCloud, cl * 0.8);
  float mo = dot(rd, uSunDir);
  c += uLightCol * (smoothstep(0.9975, 0.999, mo) * 1.3 * (1.0 - cl) + pow(max(mo, 0.0), 30.0) * 0.3);
  vec2 sp = floor(rd.xy * 160.0) + floor(rd.zx * 160.0);
  c += step(0.9965, hash2(sp)) * step(0.08, rd.y) * uStars * (1.0 - cl) * vec3(0.9, 0.85, 1.0);
  c = max(c, vec3(0.2, 0.22, 0.3) * uRain);
  return c + uFlash * 0.4;
}

vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  vec3 L = uSunDir;
  float dif = max(dot(n, L), 0.0);
  // Oscuro pero legible: siempre queda un piso de luz fría
  vec3 lit = uLightCol * dif * (0.5 + 0.6 * uLight) + mix(uSkyTop, uSkyHor, 0.5) * 0.45 + vec3(0.3, 0.3, 0.36) * (1.0 - uLight * 0.6);
  // La pantalla alumbra las gradas con lo que pasa (su centro), casi sin color y sin tapar la luz del lugar:
  // a pleno color, el verde del logo teñía todas las gradas y se comía la piedra
  vec3 sd = SCREEN + vec3(0.0, 0.0, 1.0) - p;
  vec3 sl = screenAt(vec2(0.5));
  lit += mix(vec3(dot(sl, vec3(0.299, 0.587, 0.114))), sl, 0.35) * 1.2 * max(dot(n, normalize(sd)), 0.0) / (1.0 + dot(sd, sd) * 0.015);
  // Las antorchas: luz casi blanca, que tiembla
  for (int i = 0; i < 2; i++) {
    vec3 td = vec3(float(i) * 18.0 - 9.0, 2.5, -4.8) - p;
    float fl = 0.85 + 0.1 * sin(uTime * 11.0 + float(i) * 2.0) + 0.05 * sin(uTime * 23.0 + float(i));
    lit += vec3(1.0, 0.95, 0.85) * fl * 2.5 * max(dot(n, normalize(td)), 0.0) / (1.0 + dot(td, td) * 0.08);
  }
  lit *= 0.5 + 0.5 * ao;
  if (m < 1.5) {
    vec3 c = mix(vec3(0.42, 0.37, 0.28), vec3(0.28, 0.4, 0.2), smoothstep(0.4, 0.7, fbm2(p.xz * 0.7)));
    // Matas de pasto, chicas cerca y manchones más lejos
    float cell = cellAt(p, n, rd);
    c *= 1.0 - 0.35 * max(speck(p.xz, 0.5, cell, 0.4), speck(p.xz + 5.3, 1.7, cell, 0.35));
    return mix(c, vec3(0.62, 0.58, 0.5), step(length(p.xz), 5.0) * step(-0.5, p.z) * 0.7) * lit; // la orquesta, de tierra apisonada
  }
  if (m < 2.5) {
    // Piedra de las gradas, gastada; el borde de cada fila más claro
    float edge = smoothstep(0.7, 0.78, fract((length(p.xz) - 5.0) / 0.8));
    // Las juntas entre los bloques de cada fila, trabadas de una fila a la otra
    float r = length(p.xz);
    float joint = stroke(atan(p.x, p.z) * 3.82 + floor((r - 5.0) / 0.8) * 0.5, r * 0.262, cellAt(p, n, rd));
    return vec3(0.78, 0.74, 0.66) * (0.85 + 0.15 * noise2(p.xz * 3.0) + edge * 0.2) * (1.0 - 0.35 * joint) * lit;
  }
  if (m < 3.5) return vec3(0.6, 0.52, 0.42) * lit;
  if (m < 4.5) return vec3(0.7, 0.66, 0.6) * lit;
  if (m < 5.5) return vec3(0.86, 0.83, 0.78) * lit; // mármol
  if (m < 6.5) return vec3(0.12, 0.12, 0.14) * lit;
  if (m < 7.5) {
    vec2 uv = vec2((p.x - SCREEN.x) / 12.0 + 0.5, (p.y - SCREEN.y) / 6.75 + 0.5);
    return screenAt(uv) * 1.5;
  }
  if (m < 8.5) return vec3(0.85, 0.8, 0.62) * lit;
  if (m < 9.5) return vec3(1.25, 1.1, 0.6) * (0.85 + 0.15 * step(0.3, fract(sin(floor(uTime * 7.0)) * 43758.5)));
  return vec3(1.5, 1.4, 1.2); // la llama
}
`

// El piso donde se camina (la misma cuenta que cavea()): null en el escenario, fuera del muro y en la puerta
const amphFloor = (x: number, z: number) => {
  if (z < -0.5) return Math.abs(x) <= 11 && z > -4.4 ? 0 : null // delante del escenario
  const r = Math.hypot(x, z)
  if (r > 14.3 || (Math.abs(x) < 0.75 && z > 13.7)) return null
  return r < 5 ? 0 : r < 13 ? 0.4 * (Math.floor((r - 5) / 0.8) + 1) : 4
}

export const AMPHITHEATER: Scene3D = {
  id: "anfiteatro",
  particles: "fireflies",
  name: "anfiteatro",
  label: "el anfiteatro",
  blurb: "espacio 14 · gradas de piedra y una pantalla grande: aquí se ven los eventos en vivo",
  en: { name: "amphitheater", blurb: "space 14 · stone seats and a big screen: live events play here", action: "watch the stream" },
  glsl: amphitheater,
  exposure: 1.2,
  nightBoost: 0.8,
  saturation: 0.9,
  grade: 0.2,
  outdoor: true,
  weather: true,
  avatars: true,
  // Se llega por la puerta de arriba, mirando la pantalla por encima de las gradas
  camera: {
    target: [0, 1.6, 12.6],
    yaw: 0,
    pitch: 0.12,
    frame: 1.4,
    clip: 1e4,
    pitchRange: [-1.2, 1.2],
    walk: {
      drift: 0,
      loop: 30,
      fov: 72,
      roam: { center: [0, 4], radius: 15, floor: amphFloor, cam: (x, z) => z > -7.3 && Math.hypot(x, z) < 14.4 },
    },
    exitDoor: { at: [0, 4.8, 14.42], facing: [0, 0, -1] },
    // Desde las gradas aparece el botón para ver el stream en grande, con sonido
    action: { at: [0, 1.6, 0], near: 14, label: "ver el stream" },
  },
}
