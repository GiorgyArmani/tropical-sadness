import type { Scene3D } from "./types"
import { g } from "./types"

// --- El valle: la laguna Santo Cristo, en el páramo de Mérida (Venezuela). Una laguna larga y quieta entre dos
// laderas empinadas que se cierran en V al fondo, por donde entran las nubes. La de la izquierda es redonda y
// oscura, con farallones; la de la derecha, una cresta de roca dentada con el pedregal lleno de frailejones.
// Se llega a la playa de piedras de este lado, con el agua bajita y clara donde se ven las piedras del fondo.
// Hora real (de día el sol, de noche la luna). La orilla y el piso se definen una vez acá: de ellos salen el
// GLSL y valleyFloor(), así nunca se desfasan. Las laderas (con ruido) solo están en el GLSL: no se caminan.

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
// La laguna corre valle arriba (hacia -z), con el centro un poco curvo
const cX = (z: number) => 4 * Math.sin(z * 0.012)
// Medio ancho del agua: ancha junto a la playa y angosta al fondo, donde el valle se cierra
const lakeW = (z: number) => 8 + 22 * smoothstep(-190, -10, z)
const Z_SHORE = -2 // donde empieza el agua (la playa queda de este lado)
const Z_FAR = -200 // donde termina, al pie del cierre del valle
const SIDE = 4 // la orilla de piedras a los costados, antes de que suban las laderas
const BACK = 16 // detrás de la playa suben lomas
// Distancia con signo al borde del agua en el plano (negativa adentro)
const shoreS = (x: number, z: number) => {
  const dx = Math.abs(x - cX(z)) - lakeW(z)
  const dz = Math.max(z - Z_SHORE, Z_FAR - z)
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0)
}
// El piso sin las laderas: la playa sube suave y el fondo de la laguna baja en repisa
const floorH = (x: number, z: number) => {
  const s = shoreS(x, z)
  return s < 0 ? Math.max(s * 0.12, -4) : s * 0.06
}
const DOOR_X = cX(14) - 6
const DOOR_Z = 14
const START_Z = 8

// El piso, o null donde no se pasa: lo hondo de la laguna, las laderas y la puerta. En la orilla el agua llega a los tobillos
const valleyFloor = (x: number, z: number): number | null => {
  if (z > BACK || z < -70) return null
  if (Math.abs(x - cX(z)) > lakeW(z) + SIDE) return null
  if (shoreS(x, z) < -1.2) return null
  if (Math.abs(x - DOOR_X) < 0.75 && Math.abs(z - DOOR_Z) < 0.3) return null
  return floorH(x, z)
}

const valley = /* glsl */ `
#define FOG 0.0016
#define MAXD 420.0

// Misma cuenta que cX, lakeW, shoreS y floorH en JS
float cX(float z) { return 4.0 * sin(z * 0.012); }
float lakeW(float z) { return 8.0 + 22.0 * smoothstep(${g(Z_FAR + 10)}, -10.0, z); }
float shoreS(vec2 q) {
  vec2 d = vec2(abs(q.x - cX(q.y)) - lakeW(q.y), max(q.y - ${g(Z_SHORE)}, ${g(Z_FAR)} - q.y));
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float floorH(vec2 q) {
  float s = shoreS(q);
  return s < 0.0 ? max(s * 0.12, -4.0) : s * 0.06;
}
const vec3 DOOR = vec3(${g(DOOR_X)}, ${g(floorH(DOOR_X, DOOR_Z))}, ${g(DOOR_Z)});

// Lo que suben las laderas sobre el piso: d metros hacia adentro de la ladera. La izquierda, redonda; la
// derecha, más parada y con la cresta dentada. Hacia el fondo bajan: el valle se cierra en V
float mount(vec2 q) {
  float dx = q.x - cX(q.y);
  float side = step(0.0, dx);
  float d = max(abs(dx) - lakeW(q.y) - ${g(SIDE)}, 0.0);
  float m = d * mix(0.95, 1.25, side) + max(q.y - ${g(BACK)}, 0.0) * 0.5 + max(${g(Z_FAR)} - q.y, 0.0) * 0.3;
  float crest = mix(115.0, 140.0, side) * (0.4 + 0.6 * smoothstep(-330.0, -40.0, q.y));
  m = crest * (1.0 - exp(-m / crest)); // la cima se redondea en vez de subir para siempre
  // Farallones y lomos de roca, y la cresta dentada a la derecha
  float rough = smoothstep(2.0, 40.0, m);
  m += (noise2(q * 0.035 + side * 13.0) - 0.5) * 30.0 * rough;
  m += abs(noise2(q * 0.09) - 0.5) * 16.0 * side * smoothstep(30.0, 90.0, m);
  return m;
}

vec2 map(vec3 p) {
  float h = floorH(p.xz) + mount(p.xz);
  vec2 r = vec2((p.y - h) * 0.5, 1.0);
  // Sobre el llano (la laguna y la playa, que no pasan de 1.2 m) el aire libre llega hasta las laderas: sin esto los
  // rayos que pasan rasantes sobre el agua avanzan a pasitos y se acaban antes de llegar al cielo
  float gap = min(min(lakeW(p.z) + ${g(SIDE)} - abs(p.x - cX(p.z)), ${g(BACK)} - p.z), p.z - ${g(Z_FAR)}) * 0.85;
  if (gap > 0.0 && p.y > 1.2) r.x = max(r.x, min(p.y - 1.2, gap));
  // El agua, quieta a nivel 0 (el piso de arriba la tapa donde hay tierra)
  r = opU(r, vec2(p.y, 2.0));
  // Cerca de la cámara y a ras del piso: piedras sueltas en la playa y el agua bajita, y frailejones en el pajonal
  if (p.y < 3.5 && length(p.xz - uRo.xz) < 45.0) {
    vec2 cell = floor(p.xz / 5.0);
    float hv = hash2(cell + 3.1);
    vec2 cc = (cell + 0.5 + (vec2(hv, fract(hv * 5.7)) - 0.5) * 0.5) * 5.0;
    float sc = shoreS(cc);
    vec2 e = abs(fract(p.xz / 5.0) - 0.5) * 5.0;
    float edge = 2.5 - max(e.x, e.y) + 0.2; // que no se salte la celda de al lado
    bool onLand = abs(cc.x - cX(cc.y)) < lakeW(cc.y) + ${g(SIDE)} && cc.y < ${g(BACK)} && length(cc - DOOR.xz) > 3.0;
    if (onLand && hv > 0.6 && sc > -3.0) {
      float rad = 0.4 + fract(hv * 11.0) * 1.0;
      vec3 c = vec3(cc.x, floorH(cc) - rad * 0.35, cc.y);
      float b = sdEllipsoid(p - c, vec3(rad * 1.3, rad * 0.8, rad)) + (noise2(p.xz * 3.0) - 0.5) * 0.12;
      r = opU(r, vec2(min(b, edge), 3.0));
    } else if (onLand && hv < 0.45 && sc > 2.0) {
      vec3 base = vec3(cc.x, floorH(cc), cc.y);
      float th = 0.5 + fract(hv * 13.0) * 1.0;
      float stalk = sdCapsule(p, base, base + vec3(0.0, th, 0.0), 0.08);
      // La roseta de hojas peludas, más ancha que alta, con las hojas en abanico
      vec3 rq = p - base - vec3(0.0, th + 0.12, 0.0);
      float ros = sdEllipsoid(rq, vec3(0.34, 0.2, 0.34)) + sin(atan(rq.z, rq.x) * 9.0) * 0.025;
      r = opU(r, vec2(min(stalk, edge), 4.0));
      r = opU(r, vec2(min(ros * 0.8, edge), 5.0));
      // Algunos están en flor: una vara con la flor amarilla
      if (fract(hv * 29.0) > 0.5) r = opU(r, vec2(min(length(rq - vec3(0.0, 0.42, 0.0)) - 0.09, edge), 6.0));
    }
  }
  // La puerta de vuelta, en la playa detrás de quien llega
  vec3 dq = p - DOOR;
  if (length(dq) < 3.0) {
    float jambs = min(sdBox(vec3(abs(dq.x) - 0.5, dq.y - 0.8, dq.z), vec3(0.07, 0.8, 0.07)), sdBox(dq - vec3(0.0, 1.62, 0.0), vec3(0.57, 0.07, 0.07)));
    r = opU(r, vec2(jambs, 7.0));
    r = opU(r, vec2(sdBox(dq - vec3(0.0, 0.8, 0.0), vec3(0.43, 0.78, 0.015)), 8.0));
  }
  return r;
}

vec3 sky(vec3 rd) {
  float y = clamp(rd.y, 0.0, 1.0);
  vec3 c = mix(uSkyHor, uSkyTop, pow(y, 0.45));
  // Nubes sueltas en lo alto, y el banco de nubes que entra por el cierre del valle, al fondo
  vec2 cp = rd.xz / max(rd.y, 0.05) * 1.2 + vec2(uTime * 0.015, 0.0);
  float cl = smoothstep(0.6, 0.95, fbm2(cp)) * step(0.0, rd.y);
  float a = atan(rd.x, -rd.z);
  float bank = (1.0 - smoothstep(0.0, 0.14, rd.y)) * (1.0 - smoothstep(0.1, 0.45, abs(a))) * smoothstep(0.35, 0.75, fbm2(vec2(a * 9.0 + uTime * 0.02, rd.y * 25.0)));
  c = mix(c, uSkyCloud, max(cl * 0.75, bank * 0.85));
  float mo = dot(rd, uSunDir);
  c += uLightCol * (smoothstep(0.9975, 0.999, mo) * 1.3 * (1.0 - cl) + pow(max(mo, 0.0), 30.0) * 0.3);
  vec2 sp = floor(rd.xy * 160.0) + floor(rd.zx * 160.0);
  c += step(0.996, hash2(sp)) * step(0.08, rd.y) * uStars * (1.0 - cl) * vec3(0.9, 0.9, 1.0);
  return c;
}

vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  vec3 L = uSunDir;
  float dif = max(dot(n, L), 0.0);
  vec3 lit = uLightCol * dif * (0.6 + 0.6 * uLight) + mix(uSkyTop, uSkyHor, 0.5) * 0.5 + vec3(0.16, 0.19, 0.3) * (1.0 - uLight * 0.6);
  if (m < 1.5) {
    float v = noise2(p.xz * 0.4);
    float s = shoreS(p.xz);
    float up = p.y - floorH(p.xz);
    // La playa: piedritas claras, más oscuras y mojadas junto al agua
    vec3 beach = mix(vec3(0.62, 0.6, 0.55), vec3(0.78, 0.75, 0.68), noise2(p.xz * 6.0));
    beach = mix(vec3(0.42, 0.4, 0.36), beach, smoothstep(0.0, 1.5, s));
    // El pajonal: ocre y verde oliva, a manchas
    vec3 grass = mix(vec3(0.5, 0.45, 0.24), vec3(0.36, 0.38, 0.2), smoothstep(0.35, 0.65, fbm2(p.xz * 0.15)));
    vec3 c = mix(beach, grass, smoothstep(6.0, 10.0, s + v * 6.0) * step(0.0, s));
    // El fondo de la laguna (se ve por el agua bajita): piedras más oscuras
    c = mix(c, vec3(0.38, 0.36, 0.32) * (0.8 + 0.4 * noise2(p.xz * 5.0)), step(s, 0.0));
    // Las laderas: monte bajo pardo abajo, roca gris parda arriba y farallones oscuros donde es parado
    vec3 scrub = mix(vec3(0.32, 0.3, 0.19), vec3(0.42, 0.38, 0.24), v);
    vec3 rock = mix(vec3(0.34, 0.31, 0.28), vec3(0.48, 0.45, 0.4), v);
    vec3 slope = mix(scrub, rock, smoothstep(25.0, 60.0, up + v * 25.0));
    slope = mix(vec3(0.17, 0.16, 0.15), slope, smoothstep(0.35, 0.7, n.y));
    // El pedregal de la derecha, salpicado de frailejones plateados
    slope = mix(slope, vec3(0.72, 0.72, 0.62), step(0.93, hash2(floor(p.xz * 1.5))) * step(0.0, p.x - cX(p.z)) * (1.0 - smoothstep(20.0, 45.0, up)));
    c = mix(c, slope, smoothstep(0.5, 3.0, up));
    // Piedras sueltas en la playa y matas en el pajonal; en las laderas, las vetas de la roca
    float cell = cellAt(p, n, rd);
    float peb = max(speck(p.xz, 0.4, cell, 0.45), speck(p.xz + 3.7, 1.3, cell, 0.3));
    float vein = max(stroke(p.y / 3.0 + v * 1.5, 3.0, cell), stroke(p.y / 13.0 + v * 0.8, 13.0, cell));
    c *= 1.0 - 0.4 * mix(peb, vein, smoothstep(0.5, 3.0, up));
    return c * lit * (0.55 + 0.45 * ao);
  }
  if (m < 2.5) {
    // El agua: quieta, con ondas suaves que corren con el viento
    vec2 w = vec2(noise2(p.xz * 0.8 + vec2(uTime * 0.3, 0.0)), noise2(p.xz * 0.8 + vec2(7.0, uTime * 0.25))) - 0.5;
    vec3 nn = normalize(vec3(w.x * 0.1, 1.0, w.y * 0.1));
    vec3 rf = reflect(rd, nn);
    // Las montañas se reflejan: a los costados tapan mucho cielo, al fondo (el cierre en V) poco
    float a = abs(atan(rf.x, -rf.z));
    float ridge = mix(0.05, 0.5, smoothstep(0.06, 0.9, a)) + (noise2(vec2(a * 12.0, 0.0)) - 0.5) * 0.06;
    vec3 mtn = mix(vec3(0.2, 0.19, 0.14), vec3(0.3, 0.28, 0.22), step(0.0, rf.x)) * lit;
    vec3 refl = mix(sky(rf), mtn, step(rf.y, ridge));
    // Bajita y clara junto a la orilla (se ven las piedras); honda y azul oscura más adentro
    float depth = max(-floorH(p.xz), 0.0);
    vec3 bottom = mix(vec3(0.5, 0.47, 0.4), vec3(0.32, 0.3, 0.27), noise2(p.xz * 5.0)) * lit;
    vec3 c = mix(vec3(0.03, 0.1, 0.2) * lit, bottom, exp(-depth * 1.4) * 0.85);
    float fres = 0.12 + 0.75 * pow(1.0 - max(dot(-rd, nn), 0.0), 4.0);
    c = mix(c, refl, fres);
    // El brillo del sol sobre el agua
    return c + uLightCol * pow(max(dot(rf, uSunDir), 0.0), 180.0) * 1.5 * uLight;
  }
  if (m < 3.5) {
    // Las piedras sueltas: gris claro, con líquenes
    float v = noise2(p.xz * 4.0 + p.y * 3.0);
    return mix(vec3(0.5, 0.49, 0.46), vec3(0.66, 0.64, 0.58), v) * lit * (0.6 + 0.4 * ao);
  }
  if (m < 4.5) return vec3(0.3, 0.22, 0.14) * lit * (0.6 + 0.4 * ao); // tronco del frailejón
  if (m < 5.5) {
    // Las hojas del frailejón: verde plateado y peludas, con el borde que se enciende con la luz
    float rim = pow(1.0 - max(dot(-rd, n), 0.0), 2.0);
    return vec3(0.62, 0.68, 0.52) * lit + vec3(0.9, 0.92, 0.8) * rim * 0.35 * (0.4 + 0.6 * uLight);
  }
  if (m < 6.5) return vec3(0.95, 0.78, 0.15) * lit; // la flor amarilla
  if (m < 7.5) return vec3(0.85, 0.8, 0.62) * lit; // marco de la puerta
  // Adentro de la puerta: el pasillo, que titila un poco
  return vec3(1.25, 1.1, 0.6) * (0.85 + 0.15 * step(0.3, fract(sin(floor(uTime * 7.0)) * 43758.5)));
}
`

export const VALLEY: Scene3D = {
  id: "valle",
  name: "valle",
  label: "la laguna",
  blurb: "espacio 11 · la laguna Santo Cristo, en el páramo de Mérida: el agua quieta entre montañas, la playa de piedras y los frailejones",
  en: { name: "valley", blurb: "space 11 · laguna Santo Cristo, high in Mérida's páramo: still water between mountains, a pebble beach and frailejones" },
  glsl: valley,
  avatars: true,
  exposure: 1.15,
  nightBoost: 0.9,
  saturation: 1,
  grade: 0.05,
  outdoor: true,
  // Se llega a la playa, mirando la laguna valle arriba hacia el cierre en V
  camera: {
    target: [cX(START_Z), floorH(cX(START_Z), START_Z) + 1.6, START_Z],
    yaw: 0,
    pitch: -0.05,
    frame: 1.4,
    clip: 1e4,
    pitchRange: [-1.2, 1.2],
    walk: { drift: 0, loop: 90, fov: 72, flash: 2, start: 0, roam: { center: [0, -20], radius: 45, floor: valleyFloor } },
    exitDoor: { at: [DOOR_X, floorH(DOOR_X, DOOR_Z) + 0.8, DOOR_Z], facing: [0, 0, -1] },
  },
}
