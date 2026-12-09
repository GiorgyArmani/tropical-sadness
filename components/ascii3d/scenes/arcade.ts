import type { Scene3D } from "./types"

// --- El arcade: un salón cerrado con una hilera de máquinas a cada lado, alfombra de neón y tres focos
// casi blancos en el techo. Seis máquinas se juegan (components/arcade): frente a la puerta zamuros y paintball,
// detrás ladrillos y tumbarrancho, y en la tercera el pinball y caraepizza; las del fondo muestran su demo. Medidas (las mismas
// en el GLSL y en arcadeFloor): el salón va de x = -5 a 5 y de z = -14 a 2.5, techo a 3.2 m; las máquinas,
// contra las paredes en z = -2, -5, -8 y -11, con la pantalla mirando al pasillo del medio

const arcade = /* glsl */ `
#define FOG 0.035
#define MAXD 40.0

const vec3 DOOR = vec3(0.0, 0.0, 2.45);

// La máquina más cercana en z (0..3, en z = -2 - 3k) y su centro en z
float cabIdx(float z) { return clamp(floor((-z - 2.0) / 3.0 + 0.5), 0.0, 3.0); }
float cabZ(float z) { return -2.0 - 3.0 * cabIdx(z); }
// El foco más cercano del techo (z = -2, -6.5, -11)
float lampZ(float z) { return -2.0 - 4.5 * clamp(floor((-z - 2.0) / 4.5 + 0.5), 0.0, 2.0); }

vec2 map(vec3 p) {
  vec2 r = vec2(p.y, 1.0); // la alfombra
  r = opU(r, vec2(3.2 - p.y, 2.0)); // el techo
  r = opU(r, vec2(min(5.0 - abs(p.x), min(p.z + 14.0, 2.5 - p.z)), 3.0)); // las paredes
  // Las máquinas: un solo gabinete repetido a los dos lados (x espejado: el frente mira hacia x = 0)
  vec3 q = vec3(abs(p.x) - 4.55, p.y, p.z - cabZ(p.z));
  float body = sdBox(q - vec3(0.0, 0.95, 0.0), vec3(0.4, 0.95, 0.38));
  body = max(body, -sdBox(q - vec3(-0.42, 1.35, 0.0), vec3(0.12, 0.33, 0.32))); // el hueco de la pantalla
  body = min(body, sdBox(q - vec3(-0.5, 0.95, 0.0), vec3(0.1, 0.03, 0.3))); // el tablero de mandos
  r = opU(r, vec2(body, 4.0));
  r = opU(r, vec2(sdBox(q - vec3(-0.3, 1.35, 0.0), vec3(0.015, 0.25, 0.28)), 5.0)); // la pantalla
  r = opU(r, vec2(sdBox(q - vec3(-0.38, 1.98, 0.0), vec3(0.02, 0.1, 0.36)), 6.0)); // la marquesina
  // Los focos del techo y una línea de neón rosa a lo largo de las paredes
  r = opU(r, vec2(sdBox(vec3(p.x, p.y - 3.15, p.z - lampZ(p.z)), vec3(0.5, 0.05, 0.14)), 7.0));
  r = opU(r, vec2(sdBox(vec3(abs(p.x) - 4.98, p.y - 2.6, p.z + 5.75), vec3(0.02, 0.02, 8.0)), 8.0));
  // La puerta de vuelta al pasillo
  if (p.z > 1.8) {
    vec3 dq = p - DOOR;
    float jambs = min(sdBox(vec3(abs(dq.x) - 0.55, dq.y - 0.8, dq.z), vec3(0.07, 0.8, 0.07)), sdBox(dq - vec3(0.0, 1.62, 0.0), vec3(0.62, 0.07, 0.07)));
    r = opU(r, vec2(jambs, 9.0));
    r = opU(r, vec2(sdBox(dq - vec3(0.0, 0.8, -0.04), vec3(0.48, 0.78, 0.015)), 10.0));
  } else r.x = min(r.x, 2.38 - p.z);
  return r;
}

// Lo que muestra cada pantalla, en uv (0..1, y hacia arriba). game: 0 zamuros, 1 paintball, 2 ladrillos,
// 3 tumbarrancho, 4 pinball, 5 demo, 6 caraepizza
vec3 screenAt(vec2 uv, float game, float seed) {
  vec2 px = floor(uv * vec2(40.0, 32.0));
  float t = uTime;
  if (game < 0.5) {
    // Zamuros: la bandada en filas que va y viene, y el cañón abajo
    vec2 g = px - vec2(6.0 + floor(3.0 * sin(t * 0.8)), 17.0);
    vec2 c = mod(g, vec2(5.0, 4.0));
    float flap = step(0.5, fract(t * 2.0));
    float bird = step(0.0, g.x) * step(g.x, 29.0) * step(0.0, g.y) * step(g.y, 11.0) * step(c.x, 3.0) *
      (step(1.0, c.y) * step(c.y, 1.0) + step(abs(c.x - 1.5), 0.6) * step(c.y, 0.5) + flap * step(2.0, c.y) * step(c.y, 2.0) * step(abs(c.x - 1.5), 1.6));
    float gun = step(abs(px.x - 20.0 - floor(6.0 * sin(t * 0.6))), 1.5) * step(px.y, 2.0) * step(1.0, px.y);
    float shot = step(abs(px.x - 20.0 - floor(6.0 * sin(t * 0.6))), 0.5) * step(abs(px.y - mod(t * 30.0, 30.0)), 0.6);
    return vec3(0.02, 0.03, 0.05) + vec3(0.4, 1.0, 0.5) * min(bird + gun, 1.0) + vec3(1.0) * shot;
  }
  if (game < 1.5) {
    // Paintball: manchas de colores que aparecen sobre la arena, y las cajas
    vec3 c = vec3(0.1, 0.12, 0.1) + 0.04 * hash2(px);
    c = mix(c, vec3(0.35, 0.25, 0.15), step(abs(mod(px.x, 13.0) - 6.0), 1.5) * step(abs(mod(px.y, 11.0) - 5.0), 1.5));
    for (int i = 0; i < 5; i++) {
      float k = float(i) + floor(t * 0.7);
      vec2 at = vec2(hash1(k * 3.1), hash1(k * 7.7)) * vec2(40.0, 32.0);
      vec3 col = i == 0 ? vec3(1.0, 0.3, 0.7) : (i < 3 ? vec3(0.3, 0.9, 1.0) : vec3(1.0, 0.85, 0.2));
      c = mix(c, col, step(length(px - at), 2.5 + 1.5 * hash1(k)));
    }
    return c;
  }
  if (game < 2.5) {
    // Ladrillos: el pozo con filas apiladas (con huecos) y una pieza que baja
    vec2 b = floor(px / 3.0);
    float stack = step(b.y, 3.0 + 2.0 * hash1(b.x)) * step(0.15, hash1(b.x * 7.0 + b.y * 3.0));
    float piece = step(abs(b.x - 6.0), 1.0) * step(abs(b.y - (10.0 - mod(floor(t * 2.0), 7.0))), 0.0);
    float well = step(abs(b.x - 6.0), 5.0);
    float on = well * max(stack, piece);
    return mix(vec3(0.03, 0.02, 0.04) + well * 0.03, vec3(0.85, 0.35, 0.25), on) + vec3(1.0, 0.8, 0.4) * on * step(0.5, fract(px.x / 3.0)) * step(0.5, fract(px.y / 3.0)) * 0.4;
  }
  if (game < 3.5) {
    // Tumbarrancho: el patio con columnas y una cruz de fuego que se prende y se apaga
    vec2 c = floor(px / 3.0);
    float pillar = step(0.5, mod(c.x, 2.0)) * step(0.5, mod(c.y, 2.0));
    vec2 at = vec2(3.0 + 2.0 * mod(floor(t * 0.5), 4.0), 5.0);
    float blast = step(fract(t * 0.5), 0.3) * max(step(abs(c.x - at.x), 2.0) * step(abs(c.y - at.y), 0.0), step(abs(c.y - at.y), 2.0) * step(abs(c.x - at.x), 0.0));
    vec3 col = mix(vec3(0.06, 0.1, 0.06), vec3(0.3, 0.32, 0.38), 1.0 - pillar);
    return mix(col, vec3(1.0, 0.75, 0.3), blast);
  }
  if (game < 4.5) {
    // Pinball: la mesa azul con los tres bumpers rosados y la bola que rebota
    vec3 c = vec3(0.03, 0.08, 0.14);
    c = mix(c, vec3(1.0, 0.35, 0.7), step(length(px - vec2(14.0, 20.0)), 3.0) + step(length(px - vec2(26.0, 20.0)), 3.0) + step(length(px - vec2(20.0, 13.0)), 3.0));
    vec2 ball = vec2(20.0 + 14.0 * sin(t * 1.7), 16.0 + 12.0 * abs(sin(t * 2.3)));
    return mix(c, vec3(1.0), step(length(px - ball), 1.2));
  }
  if (game > 5.5) {
    // Caraepizza: pasillos verdes del laberinto, luces en fila y la pizza amarilla que los recorre
    vec2 c = floor(px / 4.0);
    float wall = step(0.5, mod(c.y, 2.0)) * step(0.5, hash1(c.x * 3.0 + c.y * 11.0) + 0.3);
    float dotv = (1.0 - wall) * step(length(mod(px, 4.0) - 1.5), 0.6);
    vec2 bug = vec2(mod(t * 6.0, 40.0), 2.0 + 8.0 * floor(mod(t / 6.6, 3.0)) + 1.0);
    vec3 col = mix(vec3(0.01, 0.03, 0.02), vec3(0.1, 0.35, 0.2), wall) + vec3(0.8, 1.0, 0.5) * dotv * 0.6;
    return mix(col, vec3(1.0, 0.82, 0.35), step(length(px - bug), 1.5));
  }
  // La demo de las demás: barras de colores que bajan, y "insert coin" parpadeando como una franja
  float bar = hash1(px.x * 0.37 + floor((px.y + t * 8.0) / 4.0) + seed);
  vec3 c = mix(vec3(0.02), vec3(0.6, 0.3, 1.0) * (0.4 + 0.6 * hash1(seed + 1.0)), step(0.8, bar));
  return c + vec3(0.9) * step(abs(px.y - 8.0), 0.5) * step(abs(px.x - 20.0), 8.0) * step(0.5, fract(t * 1.2)) * step(0.5, hash1(px.x + seed));
}
// El juego de cada máquina según su lugar: frente a la puerta zamuros y paintball, después ladrillos y
// tumbarrancho, y en la tercera el pinball y caraepizza (las del fondo muestran su demo). Misma lista que machines
float gameOf(float side, float k) {
  if (k < 0.5) return side < 0.0 ? 0.0 : 1.0;
  if (k < 1.5) return side < 0.0 ? 2.0 : 3.0;
  if (k < 2.5) return side < 0.0 ? 4.0 : 6.0;
  return 5.0;
}
// El color de cada máquina: su marquesina y la luz que echa su pantalla alrededor
vec3 gameColor(float game) {
  if (game < 0.5) return vec3(0.4, 1.0, 0.5);
  if (game < 1.5) return vec3(1.0, 0.4, 0.75);
  if (game < 2.5) return vec3(1.0, 0.5, 0.3);
  if (game < 3.5) return vec3(1.0, 0.85, 0.3);
  if (game < 4.5) return vec3(0.35, 0.8, 1.0);
  if (game > 5.5) return vec3(0.75, 1.0, 0.35);
  return vec3(0.7, 0.5, 1.0);
}

vec3 sky(vec3 rd) { return vec3(0.02, 0.015, 0.03); }

vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  // Oscuro pero legible: un piso de luz fría, tres focos casi blancos hacia abajo y el brillo de las
  // pantallas más cercanas a cada lado, de su color
  vec3 lit = vec3(0.32, 0.3, 0.37);
  for (int i = 0; i < 3; i++) {
    vec3 d = vec3(0.0, 3.05, -2.0 - 4.5 * float(i)) - p;
    float l2 = dot(d, d);
    // Un cono ancho y fuerte en el piso, y lo que se escapa alcanza las máquinas y las paredes (envolviendo un poco)
    float cone = 0.25 + 0.75 * smoothstep(0.3, 0.75, -normalize(-d).y);
    lit += vec3(1.0, 0.97, 0.92) * 5.5 * cone * clamp((dot(n, normalize(d)) + 0.25) / 1.25, 0.0, 1.0) / (1.0 + l2 * 0.07);
  }
  float k = cabIdx(p.z);
  for (int s = 0; s < 2; s++) {
    float side = s == 0 ? -1.0 : 1.0;
    vec3 d = vec3(side * 4.2, 1.35, cabZ(p.z)) - p;
    vec3 col = gameColor(gameOf(side, k)) * 0.4;
    lit += (col * 0.9 + 0.12) * max(dot(n, normalize(d)), 0.0) / (1.0 + dot(d, d) * 0.6);
  }
  lit *= 0.65 + 0.35 * ao;
  if (m < 1.5) {
    // Alfombra de arcade: confeti de neón sobre negro (de lejos se apaga en un gris violeta)
    vec2 g = floor(p.xz * 3.0);
    float h = hash2(g);
    vec3 col = h > 0.86 ? vec3(1.0, 0.3, 0.7) : (h > 0.72 ? vec3(0.3, 0.9, 1.0) : (h > 0.62 ? vec3(1.0, 0.85, 0.2) : vec3(0.06, 0.05, 0.08)));
    float dot2 = step(length(fract(p.xz * 3.0) - 0.5), 0.28);
    float far = smoothstep(0.02, 0.06, cellAt(p, n, rd));
    return mix(mix(vec3(0.16, 0.14, 0.2), col, dot2), vec3(0.3, 0.25, 0.36), far) * lit;
  }
  if (m < 2.5) return vec3(0.22, 0.21, 0.24) * lit;
  if (m < 3.5) return vec3(0.38, 0.32, 0.44) * (0.9 + 0.1 * noise2(p.zy * 4.0)) * lit; // las paredes, violeta oscuro
  if (m < 4.5) {
    // El gabinete negro con una franja de color a los costados
    float side = sign(p.x);
    float stripe = step(abs(p.y - 1.0 + 0.3 * (p.z - cabZ(p.z))), 0.07) * step(0.2, abs(p.z - cabZ(p.z)));
    vec3 col = hash1(cabIdx(p.z) * 5.0 + side) > 0.5 ? vec3(1.0, 0.3, 0.7) : vec3(0.3, 0.9, 1.0);
    return mix(vec3(0.2, 0.2, 0.24), col, stripe) * lit;
  }
  if (m < 5.5) {
    float side = sign(p.x);
    float k = cabIdx(p.z);
    vec2 uv = vec2(side * (p.z - cabZ(p.z)) / 0.56 + 0.5, (p.y - 1.35) / 0.5 + 0.5);
    return screenAt(uv, gameOf(side, k), k * 3.0 + side) * 1.4;
  }
  if (m < 6.5) {
    // La marquesina: encendida del color de la máquina
    return gameColor(gameOf(sign(p.x), cabIdx(p.z))) * 1.2;
  }
  if (m < 7.5) return vec3(1.5, 1.48, 1.42); // los focos
  if (m < 8.5) return vec3(1.4, 0.45, 0.95); // el neón
  if (m < 9.5) return vec3(0.85, 0.8, 0.62) * lit;
  return vec3(0.4, 0.36, 0.44) * lit; // la puerta
}
`

// El piso donde se camina: el pasillo del medio, sin meterse en las máquinas ni salir por la puerta
const arcadeFloor = (x: number, z: number) => (Math.abs(x) <= 3.4 && z > -13.5 && z < 2 ? 0 : null)

export const ARCADE: Scene3D = {
  id: "arcade",
  name: "arcade",
  label: "el arcade",
  blurb: "espacio 15 · máquinas viejas que todavía prenden: acércate a una para jugar",
  en: { name: "arcade", blurb: "space 15 · old machines that still light up: walk up to one to play" },
  glsl: arcade,
  exposure: 2.2,
  saturation: 0.85,
  grade: 0.2,
  avatars: true,
  // Se entra por la puerta mirando el pasillo de máquinas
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
      // cam: la cámara en tercera persona no sale de las paredes (detrás de ti, al entrar, quedaba afuera y todo se veía negro)
      roam: { center: [0, -5.75], radius: 9, floor: arcadeFloor, cam: (x, z) => Math.abs(x) < 4.5 && z > -13.7 && z < 2.25 },
    },
    exitDoor: { at: [0, 0.8, 2.45], facing: [0, 0, -1] },
    machines: [
      { id: "zamuros", at: [-4.2, 1.4, -2], near: 2.2, label: "jugar zamuros", en: "play zamuros" },
      { id: "paintball", at: [4.2, 1.4, -2], near: 2.2, label: "jugar paintball", en: "play paintball" },
      { id: "ladrillos", at: [-4.2, 1.4, -5], near: 2.2, label: "jugar ladrillos", en: "play ladrillos" },
      { id: "tumbarrancho", at: [4.2, 1.4, -5], near: 2.2, label: "jugar tumbarrancho", en: "play tumbarrancho" },
      { id: "pinball", at: [-4.2, 1.4, -8], near: 2.2, label: "jugar pinball", en: "play pinball" },
      { id: "caraepizza", at: [4.2, 1.4, -8], near: 2.2, label: "jugar caraepizza", en: "play caraepizza" },
    ],
  },
}
