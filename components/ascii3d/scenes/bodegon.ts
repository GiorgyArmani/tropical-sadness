import type { Scene3D } from "./types"

// --- El bodegón: un local de esquina con su barra a la izquierda (repisas de botellas detrás), la cava
// encendida al fondo, cajas de cerveza apiladas y tres mesas de dominó con sus sillas plásticas a la
// derecha, cada una bajo su tubo de luz. Un ventilador de techo da vueltas y la tele pasa el juego.
// Medidas (las mismas en el GLSL y en bodegonFloor): el local va de x = -5 a 5 y de z = -13 a 2.5, techo
// a 3 m; la barra en x = -4.35..-3.4, z = -10..-2; las mesas en x = 2.4, z = -2.5, -6.5 y -10.5.
// Se usan: la cava da una cerveza para la mano del avatar y cada mesa abre una partida de dominó

const bodegon = /* glsl */ `
#define FOG 0.03
#define MAXD 40.0

const vec3 DOOR = vec3(0.0, 0.0, 2.45);

// La mesa más cercana en z (0..2, en z = -2.5 - 4k)
float tableZ(float z) { return -2.5 - 4.0 * clamp(floor((-z - 2.5) / 4.0 + 0.5), 0.0, 2.0); }

vec2 map(vec3 p) {
  vec2 r = vec2(p.y, 1.0); // el piso de granito
  r = opU(r, vec2(3.0 - p.y, 2.0)); // el techo
  r = opU(r, vec2(min(5.0 - abs(p.x), min(p.z + 13.0, 2.5 - p.z)), 3.0)); // las paredes
  // La barra contra la pared izquierda, con su tope de madera
  r = opU(r, vec2(sdBox(p - vec3(-3.95, 0.5, -6.0), vec3(0.4, 0.5, 4.0)), 4.0));
  r = opU(r, vec2(sdBox(p - vec3(-3.9, 1.03, -6.0), vec3(0.5, 0.03, 4.05)), 5.0));
  // Detrás, tres repisas con botellas: una sola botella repetida cada 0.3 m
  if (p.x < -4.3) {
    float sy = 1.4 + 0.45 * clamp(floor((p.y - 1.4) / 0.45 + 0.5), 0.0, 2.0);
    r = opU(r, vec2(sdBox(vec3(p.x + 4.8, p.y - sy + 0.02, p.z + 6.0), vec3(0.2, 0.02, 4.0)), 5.0));
    vec3 b = vec3(p.x + 4.8, p.y - sy, mod(p.z + 0.15, 0.3) - 0.15);
    float bottle = min(sdCapsule(b, vec3(0.0, 0.07, 0.0), vec3(0.0, 0.2, 0.0), 0.05), sdCapsule(b, vec3(0.0, 0.2, 0.0), vec3(0.0, 0.32, 0.0), 0.018));
    r = opU(r, vec2(max(bottle, abs(p.z + 6.0) - 3.9), 6.0));
  }
  // La cava al fondo, con la puerta de vidrio encendida
  r = opU(r, vec2(sdBox(p - vec3(-1.5, 1.0, -12.6), vec3(0.85, 1.0, 0.4)), 7.0));
  r = opU(r, vec2(sdBox(p - vec3(-1.5, 1.05, -12.19), vec3(0.72, 0.82, 0.01)), 8.0));
  // Dos pilas de cajas de cerveza en la esquina del fondo
  float cy = clamp(floor(p.y / 0.3), 0.0, 3.0);
  float crate = sdBox(vec3(abs(p.x - 4.05) - 0.35, p.y - 0.15 - 0.3 * cy, p.z + 12.55), vec3(0.32, 0.14, 0.22));
  r = opU(r, vec2(max(crate, p.y - 1.2), 17.0));
  // Las mesas de dominó: una sola, repetida en z, con cuatro patas, dos botellas y sus sillas
  if (p.x > 0.5) {
    vec3 q = vec3(p.x - 2.4, p.y, p.z - tableZ(p.z));
    r = opU(r, vec2(sdBox(q - vec3(0.0, 0.74, 0.0), vec3(0.45, 0.03, 0.45)), 9.0));
    r = opU(r, vec2(sdBox(vec3(abs(q.x) - 0.38, q.y - 0.36, abs(q.z) - 0.38), vec3(0.03, 0.36, 0.03)), 10.0));
    vec3 b = vec3(q.x - 0.3, q.y - 0.77, abs(q.z) - 0.3);
    r = opU(r, vec2(min(sdCapsule(b, vec3(0.0, 0.05, 0.0), vec3(0.0, 0.17, 0.0), 0.035), sdCapsule(b, vec3(0.0, 0.17, 0.0), vec3(0.0, 0.26, 0.0), 0.014)), 6.0));
    // Las sillas plásticas: una sola, doblada hacia los cuatro lados de la mesa
    vec2 a = abs(q.xz);
    vec3 h = vec3(max(a.x, a.y) - 0.72, q.y, min(a.x, a.y));
    float chair = sdBox(h - vec3(0.0, 0.44, 0.0), vec3(0.21, 0.025, 0.21));
    chair = min(chair, sdBox(h - vec3(0.2, 0.72, 0.0), vec3(0.025, 0.27, 0.2)));
    chair = min(chair, sdBox(vec3(abs(h.x) - 0.17, h.y - 0.22, h.z - 0.17), vec3(0.02, 0.22, 0.02)));
    r = opU(r, vec2(chair, 16.0));
  }
  // Los tubos de luz: uno sobre cada mesa y uno sobre la barra
  r = opU(r, vec2(sdBox(vec3(p.x - 2.4, p.y - 2.97, p.z - tableZ(p.z)), vec3(0.6, 0.03, 0.05)), 18.0));
  r = opU(r, vec2(sdBox(p - vec3(-3.0, 2.97, -6.0), vec3(0.05, 0.03, 0.6)), 18.0));
  // La tele en la pared derecha, alta, entre dos mesas
  r = opU(r, vec2(sdBox(p - vec3(4.72, 2.3, -4.5), vec3(0.25, 0.3, 0.4)), 12.0));
  r = opU(r, vec2(sdBox(p - vec3(4.46, 2.3, -4.5), vec3(0.01, 0.24, 0.33)), 13.0));
  // El ventilador de techo: tres aspas que giran (solo se mira de cerca)
  vec3 f = p - vec3(0.0, 2.7, -6.5);
  if (dot(f, f) < 1.2) {
    float sec = 2.0943951;
    float ang = mod(atan(f.z, f.x) + uTime * 4.0 + sec * 0.5, sec) - sec * 0.5;
    vec2 fr = length(f.xz) * vec2(cos(ang), sin(ang));
    float fan = sdBox(vec3(fr.x - 0.4, f.y, fr.y), vec3(0.35, 0.008, 0.07));
    fan = min(fan, sdBox(f - vec3(0.0, 0.15, 0.0), vec3(0.03, 0.15, 0.03)));
    fan = min(fan, sdEllipsoid(f, vec3(0.1, 0.06, 0.1)));
    r = opU(r, vec2(fan, 11.0));
  } else r.x = min(r.x, length(f) - 0.9);
  // La puerta de vuelta al pasillo
  if (p.z > 1.8) {
    vec3 dq = p - DOOR;
    float jambs = min(sdBox(vec3(abs(dq.x) - 0.55, dq.y - 0.8, dq.z), vec3(0.07, 0.8, 0.07)), sdBox(dq - vec3(0.0, 1.62, 0.0), vec3(0.62, 0.07, 0.07)));
    r = opU(r, vec2(jambs, 14.0));
    r = opU(r, vec2(sdBox(dq - vec3(0.0, 0.8, -0.04), vec3(0.48, 0.78, 0.015)), 15.0));
  } else r.x = min(r.x, 2.38 - p.z);
  return r;
}

// Las fichas sobre el tablero (q: desde el centro de la mesa): la línea jugada en el medio y las manos
// de los cuatro jugadores en los bordes
vec3 dominoTop(vec2 q, float seed) {
  vec3 c = vec3(0.12, 0.3, 0.2); // fórmica verde
  vec3 ivory = vec3(0.92, 0.9, 0.82);
  vec2 a = abs(q);
  if (a.x < 0.36 && a.y < 0.026) {
    float u = (q.x + 0.36) / 0.08;
    float f = fract(u);
    if (f < 0.06 || f > 0.94) return c;
    vec2 g = vec2(fract(u * 2.0) * 3.0, (q.y + 0.026) / 0.052 * 3.0);
    float pip = step(length(fract(g) - 0.5), 0.28) * step(0.45, hash2(floor(g) + floor(u * 2.0) * 7.0 + seed));
    return mix(ivory, vec3(0.05), max(pip, step(abs(f - 0.5), 0.03)));
  }
  float e = max(a.x, a.y), s = min(a.x, a.y);
  if (e > 0.33 && e < 0.4 && s < 0.2 && fract(s / 0.06) > 0.18) return ivory * 0.85;
  return c;
}

vec3 sky(vec3 rd) { return vec3(0.02, 0.02, 0.025); }

vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  // Oscuro pero legible: los cuatro tubos casi blancos (el de la mesa del medio parpadea de vez en
  // cuando), el frío de la cava y un poco del verde de la tele
  vec3 lit = vec3(0.06, 0.06, 0.065);
  for (int i = 0; i < 4; i++) {
    vec3 d = (i < 3 ? vec3(2.4, 2.9, -2.5 - 4.0 * float(i)) : vec3(-3.0, 2.9, -6.0)) - p;
    float flick = i == 1 ? mix(1.0, step(0.5, hash1(floor(uTime * 15.0))), step(0.93, hash1(floor(uTime * 0.25)))) : 1.0;
    lit += vec3(1.0, 0.98, 0.94) * 2.2 * flick * max(dot(n, normalize(d)), 0.0) / (1.0 + dot(d, d) * 0.15);
  }
  vec3 dc = vec3(-1.5, 1.0, -12.0) - p;
  lit += vec3(0.7, 0.88, 1.0) * 0.9 * max(dot(n, normalize(dc)), 0.0) / (1.0 + dot(dc, dc) * 0.5);
  vec3 dt = vec3(4.3, 2.3, -4.5) - p;
  lit += vec3(0.4, 0.8, 0.5) * 0.35 * max(dot(n, normalize(dt)), 0.0) / (1.0 + dot(dt, dt) * 0.8);
  lit *= 0.5 + 0.5 * ao;
  if (m < 1.5) {
    // Granito en damero, rojo ladrillo y crema (de lejos se apaga en el promedio)
    float ch = mod(floor(p.x * 2.0) + floor(p.z * 2.0), 2.0);
    vec3 col = mix(vec3(0.45, 0.2, 0.15), vec3(0.75, 0.72, 0.66), ch) * (0.9 + 0.1 * noise2(p.xz * 9.0));
    float far = 1.0 - seen(0.5, cellAt(p, n, rd)); // la baldosa (0.5 m) se apaga recién cuando ya no ocupa unas 2 letras
    return mix(col, vec3(0.6, 0.46, 0.4), far) * lit;
  }
  if (m < 2.5) return vec3(0.5, 0.5, 0.48) * (0.85 + 0.15 * noise2(p.xz * 1.5)) * lit;
  if (m < 3.5) {
    // Pared a dos tonos: verde abajo, una franja oscura y crema arriba, con manchas de humedad
    vec3 col = p.y < 1.1 ? vec3(0.15, 0.4, 0.3) : vec3(0.7, 0.66, 0.55);
    col *= 1.0 - 0.6 * step(abs(p.y - 1.1), 0.04);
    return col * (0.82 + 0.18 * noise2(vec2(p.x + p.z, p.y) * 2.5)) * lit;
  }
  if (m < 4.5) {
    // El frente de la barra, de baldosas blancas
    vec2 t = fract(vec2(p.z, p.y) * 5.0);
    float grout = step(0.92, max(t.x, t.y));
    return mix(vec3(0.7, 0.72, 0.7), vec3(0.3), grout) * lit;
  }
  if (m < 5.5) return vec3(0.35, 0.2, 0.1) * (0.85 + 0.15 * noise2(vec2(p.z * 1.5, p.y * 30.0))) * lit; // madera
  if (m < 6.5) {
    // Vidrio ámbar de las botellas, con un brillo de los tubos
    float spec = pow(max(dot(reflect(rd, n), vec3(0.0, 1.0, 0.0)), 0.0), 8.0);
    return vec3(0.55, 0.3, 0.06) * lit + vec3(0.3) * spec;
  }
  if (m < 7.5) return (p.y > 1.75 ? vec3(0.65, 0.12, 0.1) : vec3(0.8, 0.8, 0.78)) * lit; // la cava, blanca con el copete rojo
  if (m < 8.5) {
    // Adentro de la cava: hileras de botellas contra la luz fría
    float x = (p.x + 1.5) / 0.12, y = (p.y - 0.23) / 0.4;
    float bottle = step(abs(fract(x) - 0.5), 0.22) * step(fract(y), 0.55);
    return mix(vec3(0.75, 0.9, 1.0) * 1.1, vec3(0.6, 0.35, 0.08), bottle);
  }
  if (m < 9.5) return dominoTop(vec2(p.x - 2.4, p.z - tableZ(p.z)), tableZ(p.z)) * lit;
  if (m < 10.5) return vec3(0.3) * lit; // las patas
  if (m < 11.5) return vec3(0.2, 0.18, 0.16) * lit; // el ventilador
  if (m < 12.5) return vec3(0.06) * lit; // la tele
  if (m < 13.5) {
    // El juego de pelota: grama, el diamante de tierra y la línea de scan que baja
    vec2 uv = vec2((p.z + 4.5) / 0.66, (p.y - 2.06) / 0.48);
    vec2 d = abs(uv - vec2(0.0, 0.35));
    vec3 col = mix(vec3(0.15, 0.45, 0.2), vec3(0.55, 0.38, 0.22), step(d.x + d.y, 0.22) * step(0.12, d.x + d.y));
    return col * (0.85 + 0.15 * step(0.5, fract(uv.y * 40.0 - uTime * 3.0))) * 1.2;
  }
  if (m < 14.5) return vec3(0.85, 0.8, 0.62) * lit;
  if (m < 15.5) return vec3(0.25, 0.22, 0.28) * lit; // la puerta
  if (m < 16.5) return vec3(0.85, 0.85, 0.82) * lit; // las sillas plásticas
  if (m < 17.5) return vec3(0.6, 0.1, 0.08) * (0.7 + 0.3 * step(0.3, fract(p.y * 10.0))) * lit; // las cajas
  return vec3(1.5, 1.48, 1.42); // los tubos
}
`

// El piso donde se camina: todo el local menos la barra, la cava, las cajas y las mesas con sus sillas
const bodegonFloor = (x: number, z: number) => {
  if (Math.abs(x) > 4.6 || z < -12.6 || z > 2) return null
  if (x < -3.2 && z > -10.3 && z < -1.7) return null // la barra
  if (x > -2.6 && x < -0.4 && z < -11.9) return null // la cava
  if (x > 3.2 && z < -12) return null // las cajas
  const tz = -2.5 - 4 * Math.min(2, Math.max(0, Math.round((-z - 2.5) / 4)))
  if (Math.abs(x - 2.4) < 1.15 && Math.abs(z - tz) < 1.15) return null // una mesa
  return 0
}

export const BODEGON: Scene3D = {
  id: "bodegon",
  name: "bodegón",
  label: "el bodegón",
  blurb: "espacio 16 · agarra una fría de la cava y siéntate a jugar dominó",
  en: { name: "bodegón", blurb: "space 16 · grab a cold one from the fridge and sit down for dominoes" },
  glsl: bodegon,
  exposure: 1.1,
  saturation: 0.75,
  grade: 0.25,
  avatars: true,
  // Se entra por la puerta mirando hacia la cava
  camera: {
    target: [0, 1.6, 1.2],
    yaw: 0,
    pitch: 0,
    frame: 1.4,
    clip: 1e4,
    pitchRange: [-1.2, 1.2],
    walk: {
      drift: 0,
      loop: 30,
      fov: 72,
      roam: { center: [0, -5.25], radius: 9, floor: bodegonFloor, cam: (x, z) => Math.abs(x) < 4.8 && z > -12.8 && z < 2.3 },
    },
    exitDoor: { at: [0, 0.8, 2.45], facing: [0, 0, -1] },
    // La cava da una fría para la mano; cada mesa, una partida de dominó (components/domino). domino0..2 es la
    // mesa: la misma que en el servidor de salas, donde se juega con quien se siente ahí
    machines: [
      { id: "cerveza", at: [-1.5, 1.2, -12.1], near: 2, label: "agarrar una fría", en: "grab a cold one" },
      ...[-2.5, -6.5, -10.5].map((z, k) => ({ id: `domino${k}`, at: [2.4, 1.0, z] as [number, number, number], near: 1.9, label: "jugar dominó", en: "play dominoes" })),
      // En la barra se anota el torneo de dominó: la inscripción y las llaves (components/domino/Torneo)
      { id: "torneo", at: [-3.4, 1.1, -6], near: 1.9, label: "ver el torneo de dominó", en: "see the domino tournament" },
    ],
  },
}
