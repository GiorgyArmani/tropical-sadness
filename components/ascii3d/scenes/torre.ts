import type { Scene3D } from "./types"
import { g } from "./types"

// --- La Torre de David (el Centro Financiero Confinanzas de Caracas): el rascacielos sin terminar que se
// volvió un barrio vertical. Se está parado en el último piso abierto del edificio bajo, entre ranchitos de
// bloque, tanques de agua y ropa tendida, con la torre subiendo enorme delante: la losa de cada piso al
// borde, un lado de vidrio con paños rotos, el núcleo de concreto pelado y, del otro lado, pisos abiertos
// que la gente cerró con bloque. Detrás, el Ávila en la bruma; abajo, la ciudad. De noche, bombillos.
// El piso y lo que estorba (ranchos, tanques, columnas) se definen una vez acá: de ahí salen el GLSL y
// torreFloor(), así nunca se desfasan.

// La azotea donde se camina: x de -HX a HX, z de Z0 a Z1 (el borde de atrás pega con la torre)
const HX = 16
const Z0 = -26
const Z1 = 8
const ROOF_Z = -8 // de acá para atrás hay techo, solo del lado izquierdo (x < ROOF_X); el resto, azotea abierta
const ROOF_X = -2
// Los ranchitos de bloque: x, z, medio ancho, medio fondo
const SHACKS: [number, number, number, number][] = [
  [-10, -18, 3, 2.5],
  [9, -16, 3.5, 3],
  [-11.5, -4, 2.5, 2],
  [11.5, 2, 2.5, 2.2],
]
// Los tanques de agua: x, z, radio
const TANKS: [number, number, number][] = [
  [6, -2, 0.9],
  [-6, 4.5, 0.8],
]
// Las columnas bajo el techo
const COLS: [number, number][] = [-12, -4].flatMap((x) => [-20, -12].map((z): [number, number] => [x, z]))
const DOOR: [number, number] = [0, 6]
const BULB: [number, number, number] = [-8, 2.95, -11]

// La altura del piso en (x, z), o null donde no se pasa: el borde, los ranchos, los tanques, las columnas y la puerta
const torreFloor = (x: number, z: number): number | null => {
  if (Math.abs(x) > HX - 0.6 || z > Z1 - 0.6 || z < Z0 + 0.6) return null
  if (SHACKS.some(([sx, sz, hx, hz]) => Math.abs(x - sx) < hx + 0.3 && Math.abs(z - sz) < hz + 0.3)) return null
  if (TANKS.some(([tx, tz, r]) => Math.hypot(x - tx, z - tz) < r + 0.3)) return null
  if (COLS.some(([cx, cz]) => Math.abs(x - cx) < 0.55 && Math.abs(z - cz) < 0.55)) return null
  if (Math.abs(x - DOOR[0]) < 0.75 && Math.abs(z - DOOR[1]) < 0.3) return null
  return 0
}

const torre = /* glsl */ `
#define FOG 0.0045
#define MAXD 260.0

const vec3 DOOR = vec3(${g(DOOR[0])}, 0.0, ${g(DOOR[1])});
const vec3 BULB = vec3(${g(BULB[0])}, ${g(BULB[1])}, ${g(BULB[2])});

float sdBox2(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
// Distancia a la losa más cercana (una cada 3.4 m)
float slabY(float y) {
  float s = mod(y, 3.4);
  return min(s, 3.4 - s);
}

vec2 map(vec3 p) {
  // El edificio bajo, de la calle hasta la azotea (su techo es el piso donde se está)
  vec2 r = vec2(sdBox(p - vec3(0.0, -31.0, ${g((Z0 + Z1) / 2)}), vec3(${g(HX)}, 31.0, ${g((Z1 - Z0) / 2)})), 1.0);
  // El parapeto del borde
  float par = max(sdBox(p - vec3(0.0, 0.5, ${g((Z0 + Z1) / 2)}), vec3(${g(HX)}, 0.5, ${g((Z1 - Z0) / 2)})),
                  -sdBox(p - vec3(0.0, 0.5, ${g((Z0 + Z1) / 2)}), vec3(${g(HX - 0.25)}, 0.8, ${g((Z1 - Z0) / 2 - 0.25)})));
  // El techo de atrás y sus columnas
  par = min(par, sdBox(p - vec3(${g((ROOF_X - HX) / 2)}, 3.35, ${g((Z0 + ROOF_Z) / 2)}), vec3(${g((ROOF_X + HX) / 2)}, 0.15, ${g((ROOF_Z - Z0) / 2)})));
  if (p.y < 3.3 && p.z < ${g(ROOF_Z)} && p.x < ${g(ROOF_X)}) {
    vec2 c = vec2(clamp(floor((p.x + 12.0) / 8.0 + 0.5), 0.0, 1.0) * 8.0 - 12.0, clamp(floor((p.z + 20.0) / 8.0 + 0.5), 0.0, 1.0) * 8.0 - 20.0);
    par = min(par, sdBox(p - vec3(c.x, 1.6, c.y), vec3(0.25, 1.7, 0.25)));
  }
  r = opU(r, vec2(par, 2.0));
  // Los ranchitos de bloque, con su techo de zinc un poco más ancho
${SHACKS.map(([x, z, hx, hz]) => `  r = opU(r, vec2(min(sdBox(p - vec3(${g(x)}, 1.25, ${g(z)}), vec3(${g(hx)}, 1.25, ${g(hz)})), sdBox(p - vec3(${g(x)}, 2.58, ${g(z)}), vec3(${g(hx + 0.25)}, 0.04, ${g(hz + 0.25)}))), 3.0));`).join("\n")}
  // Los tanques de agua
${TANKS.map(([x, z, rr]) => `  r = opU(r, vec2(max(length(p.xz - vec2(${g(x)}, ${g(z)})) - ${g(rr)}, abs(p.y - 0.8) - 0.8), 7.0));`).join("\n")}
  // La ropa tendida entre las dos columnas de adelante
  if (abs(p.z + 12.0) < 0.5 && abs(p.x + 8.0) < 4.0 && p.y > 1.6) {
    float k = floor(p.x / 1.3);
    float cl = sdBox(vec3(p.x - (k + 0.5) * 1.3, p.y - 2.45 + 0.1 * hash1(k), p.z + 12.0), vec3(0.45, 0.4 + 0.15 * hash1(k + 4.0), 0.02));
    r = opU(r, vec2(min(cl, length(vec2(p.y - 2.88, p.z + 12.0)) - 0.01), 8.0));
  }
  // La torre: losas al borde de cada piso, un núcleo de concreto que sobresale y, a la derecha, pisos
  // abiertos (hundidos), que la gente fue cerrando con bloque
  float t = sdBox(p - vec3(0.0, 23.0, -35.0), vec3(10.0, 85.0, 9.0));
  float sy = slabY(p.y);
  t = max(t, -sdBox(vec3(p.x - 5.6, sy - 1.85, p.z + 26.0), vec3(4.4, 1.5, 1.6)));
  float lip = max(min(sdBox2(p.xz - vec2(0.0, -35.0), vec2(10.4, 9.4)), sdBox2(p.xz - vec2(-1.0, -24.9), vec2(2.4, 1.2))), sy - 0.14);
  lip = max(lip, abs(p.y - 23.0) - 85.0);
  t = min(t, lip);
  t = min(t, sdBox(p - vec3(-1.0, 23.0, -25.6), vec3(1.9, 85.0, 0.6)));
  r = opU(r, vec2(t, 4.0));
  // La ciudad, abajo: manzanas de alturas distintas (cada una en su celda, sin pasarse a la de al lado)
  if (p.y < -28.0) {
    vec2 cell = floor(p.xz / 14.0);
    float hv = hash2(cell);
    float h = 4.0 + hv * hv * 30.0;
    vec2 f = p.xz - cell * 14.0;
    float edge = min(min(f.x, 14.0 - f.x), min(f.y, 14.0 - f.y)) + 0.3;
    float blk = sdBox(vec3(f.x - 7.0, p.y + 62.0 - h * 0.5, f.y - 7.0), vec3(4.0 + hv, h * 0.5, 4.5 - hv));
    r = opU(r, vec2(min(blk, edge), 11.0));
    r = opU(r, vec2(p.y + 62.0, 12.0));
  }
  r = opU(r, vec2(length(p - BULB) - 0.07, 9.0));
  // La puerta de vuelta
  if (length(p.xz - DOOR.xz) < 2.0) {
    vec3 dq = p - DOOR;
    float jambs = min(sdBox(vec3(abs(dq.x) - 0.5, dq.y - 0.8, dq.z), vec3(0.07, 0.8, 0.07)), sdBox(dq - vec3(0.0, 1.62, 0.0), vec3(0.57, 0.07, 0.07)));
    r = opU(r, vec2(jambs, 5.0));
    r = opU(r, vec2(sdBox(dq - vec3(0.0, 0.8, 0.0), vec3(0.43, 0.78, 0.015)), 6.0));
  }
  return r;
}

float dayK() { return smoothstep(0.35, 0.8, uLight); }

vec3 sky(vec3 rd) {
  float y = clamp(rd.y, 0.0, 1.0);
  float day = dayK();
  vec3 c = mix(uSkyHor, uSkyTop, pow(y, 0.6));
  vec3 haze = mix(uSkyHor, vec3(0.75, 0.76, 0.72), 0.5 * day);
  // El Ávila: una pared verde que corre detrás de la torre, con la cresta irregular y una antena
  float az = atan(rd.x, -rd.z);
  float ridge = 0.04 + 0.16 * smoothstep(2.2, 0.0, abs(az)) + 0.035 * fbm2(vec2(az * 4.0, 1.0)) + 0.012 * noise2(vec2(az * 30.0, 2.0));
  ridge += 0.035 * step(abs(az - 0.42), 0.002) * step(0.0, ridge);
  if (rd.y < ridge) {
    vec3 green = mix(vec3(0.1, 0.16, 0.09), vec3(0.22, 0.3, 0.16), noise2(vec2(az * 20.0, rd.y * 40.0))) * (0.25 + 0.75 * uLight);
    c = mix(green, haze, 0.35 + 0.4 * smoothstep(ridge, ridge - 0.12, rd.y));
  }
  c = mix(c, haze, smoothstep(0.03, -0.05, rd.y));
  float mo = max(dot(rd, uSunDir), 0.0);
  c += uLightCol * (pow(mo, 8.0) * 0.3 * day + pow(mo, 60.0) * 0.4 * (1.0 - day));
  return c;
}

// Una luz de noche detrás de una ventana: casi blanca, en una de cada tantas
vec3 lamp(float id, float day, float k) {
  return vec3(0.98, 0.95, 0.88) * step(k, hash1(id)) * (1.0 - day);
}

vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  float day = dayK();
  float dif = max(dot(n, uSunDir), 0.0);
  vec3 lit = uLightCol * dif * (0.35 + 0.65 * uLight) + mix(uSkyHor, uSkyTop, 0.5) * 0.65 + vec3(0.12, 0.13, 0.17) * (1.0 - uLight * 0.7);
  // Bajo el techo de la azotea, la sombra
  if (p.y > -0.5 && p.y < 3.2 && p.z < ${g(ROOF_Z)} && p.x < ${g(ROOF_X)}) lit *= 0.45 + 0.3 * smoothstep(${g(ROOF_Z - 5)}, ${g(ROOF_Z)}, p.z);
  // El bombillo bajo el techo: de noche, un charco de luz casi blanca
  float bd = length(p - BULB);
  lit += vec3(1.0, 0.97, 0.92) * (1.0 - day * 0.8) * 2.0 / (1.0 + bd * bd * 0.18);
  if (m < 1.5) {
    if (p.y > -0.3) {
      // La azotea: concreto con manchas y parches de baldosa
      vec3 c = vec3(0.58, 0.56, 0.52) * (0.8 + 0.25 * noise2(p.xz * 0.8));
      c = mix(c, vec3(0.62, 0.42, 0.34), step(0.72, noise2(p.xz * 0.3)) * step(0.06, fract(p.x * 1.6)) * step(0.06, fract(p.z * 1.6)));
      return c * lit * (0.6 + 0.4 * ao);
    }
    // La fachada del edificio bajo: paños de colores y ventanas
    vec2 w = vec2(abs(n.x) > 0.5 ? p.z : p.x, p.y);
    vec2 cell = floor(w / vec2(2.6, 3.0));
    vec2 f = fract(w / vec2(2.6, 3.0));
    float hc = hash2(cell + 17.0);
    vec3 pane = hc < 0.25 ? vec3(0.85, 0.5, 0.6) : (hc < 0.5 ? vec3(0.45, 0.7, 0.85) : (hc < 0.7 ? vec3(0.5, 0.75, 0.5) : vec3(0.82, 0.8, 0.72)));
    float win = step(0.15, f.x) * step(f.x, 0.85) * step(0.3, f.y) * step(f.y, 0.85);
    vec3 c = mix(pane * lit, vec3(0.04) * lit + lamp(cell.x * 7.0 + cell.y * 31.0, day, 0.8), win);
    return c * (0.6 + 0.4 * ao);
  }
  if (m < 2.5) return vec3(0.6, 0.59, 0.55) * (0.85 + 0.2 * noise2(p.xz * 2.0 + p.y)) * lit * (0.55 + 0.45 * ao); // concreto
  if (m < 3.5) {
    if (p.y > 2.5) return vec3(0.5, 0.5, 0.48) * (0.8 + 0.2 * step(0.5, fract(p.x * 3.0))) * lit; // el zinc
    // Bloque rojo con sus juntas, una ventanita con reja y, de noche, el bombillo de adentro
    float row = floor(p.y * 5.0);
    float u = (abs(n.x) > 0.5 ? p.z : p.x) * 2.5 + 0.5 * mod(row, 2.0);
    float joint = step(0.12, fract(p.y * 5.0)) * step(0.06, fract(u));
    vec3 c = mix(vec3(0.3, 0.2, 0.15), vec3(0.72, 0.36, 0.22) * (0.85 + 0.25 * hash1(row * 13.0 + floor(u))), joint);
    float uu = abs(n.x) > 0.5 ? p.z : p.x;
    float win = step(abs(fract(uu * 0.3) - 0.5), 0.12) * step(abs(p.y - 1.5), 0.35);
    if (win > 0.5) return vec3(0.03) * lit + lamp(floor(uu * 0.3) + floor(p.x + p.z) * 3.0, day, 0.3) * (0.6 + 0.4 * step(0.5, fract(uu * 3.0)));
    return c * lit * (0.55 + 0.45 * ao);
  }
  if (m < 4.5) {
    // La torre
    float fy = mod(p.y, 3.4);
    float lvl = floor(p.y / 3.4);
    vec3 con = vec3(0.78, 0.74, 0.66) * (0.8 + 0.25 * noise2(vec2(p.x * 0.4, p.y * 0.08)));
    con *= 1.0 - 0.3 * smoothstep(0.6, 0.9, noise2(vec2(p.x * 1.5 + p.z, p.y * 0.05)));
    if (slabY(p.y) < 0.16 || p.z > -25.2) return con * lit * (0.6 + 0.4 * ao); // las losas y el núcleo
    float u = abs(n.x) > 0.5 ? p.z : p.x;
    if (p.x > 1.2 && n.z > 0.5 && p.z < -26.5) {
      // Adentro de un piso abierto: vacío oscuro, o cerrado con bloque y una ventanita
      float bay = floor((p.x - 1.2) / 2.9);
      float id = bay + lvl * 9.0;
      if (hash1(id) > 0.45) {
        vec3 brick = vec3(0.68, 0.36, 0.24) * (0.8 + 0.2 * step(0.1, fract(p.y * 5.0)));
        float fx = fract((p.x - 1.2) / 2.9);
        if (abs(fx - 0.5) < 0.15 && abs(fy - 1.7) < 0.4) return vec3(0.03) * lit + lamp(id, day, 0.55);
        return brick * lit * 0.8;
      }
      return vec3(0.02, 0.02, 0.025) * lit + lamp(id + 0.5, day, 0.93) * 0.5;
    }
    // Vidrio: una cuadrícula azul gris que refleja el cielo, con paños rotos
    float col = floor(u / 1.5);
    float id = col + lvl * 37.0;
    float grid = step(0.05, fract(u / 1.5)) * step(0.15, fy / 3.4);
    vec3 glass = mix(vec3(0.24, 0.3, 0.34), uSkyHor, 0.35) * (0.7 + 0.3 * hash1(id + 3.0)) * (0.5 + 0.5 * uLight);
    if (hash1(id) > 0.7) glass = vec3(0.025) + lamp(id + 9.0, day, 0.85);
    return mix(vec3(0.3, 0.32, 0.33) * lit, glass, grid);
  }
  if (m < 5.5) return vec3(0.6, 0.6, 0.56) * lit; // marco de la puerta
  if (m < 6.5) return vec3(1.25, 1.1, 0.6) * (0.85 + 0.15 * step(0.3, fract(sin(floor(uTime * 7.0)) * 43758.5))); // el pasillo, que titila
  if (m < 7.5) return vec3(0.2, 0.28, 0.4) * (0.8 + 0.2 * step(0.5, fract(p.y * 4.0))) * lit * (0.6 + 0.4 * ao); // tanque
  if (m < 8.5) {
    // La ropa: cada prenda de un color, que se mece apenas
    float k = floor(p.x / 1.3);
    float hc = hash1(k + 2.0);
    vec3 c = hc < 0.3 ? vec3(0.9, 0.85, 0.75) : (hc < 0.55 ? vec3(0.8, 0.25, 0.3) : (hc < 0.8 ? vec3(0.25, 0.45, 0.8) : vec3(0.95, 0.75, 0.2)));
    return c * lit * (0.8 + 0.2 * sin(p.y * 6.0 + uTime));
  }
  if (m < 9.5) return vec3(1.3, 1.26, 1.18) * (0.3 + 0.7 * (1.0 - day)); // el bombillo
  if (m < 11.5) {
    // La ciudad: bloques claros con ventanas, y de noche sus luces
    vec2 cell = floor(p.xz / 14.0);
    vec3 c = mix(vec3(0.78, 0.74, 0.66), vec3(0.72, 0.5, 0.4), hash2(cell + 5.0));
    float u = abs(n.x) > 0.5 ? p.z : p.x;
    float win = step(0.5, fract(u * 0.7)) * step(0.5, fract(p.y * 0.35)) * step(n.y, 0.5);
    return mix(c * lit, vec3(0.05) * lit + lamp(floor(u * 0.7) + floor(p.y * 0.35) * 17.0 + hash2(cell) * 50.0, day, 0.75), win);
  }
  return vec3(0.25, 0.25, 0.24) * lit; // la calle
}
`

export const TORRE: Scene3D = {
  id: "torre",
  name: "torre de david",
  label: "la torre de david",
  blurb: "espacio 13 · el barrio vertical: la azotea de la torre sin terminar, con el ávila detrás y caracas abajo",
  en: { name: "tower of david", blurb: "space 13 · the vertical slum: a rooftop of the unfinished tower, the ávila behind and caracas below" },
  glsl: torre,
  avatars: true,
  exposure: 1.2,
  nightBoost: 1,
  saturation: 0.9,
  grade: 0.15,
  outdoor: true,
  weather: true,
  // Se llega de espaldas a la puerta, con la torre subiendo delante
  camera: {
    target: [0, 1.6, 3],
    yaw: 0,
    pitch: -0.55,
    frame: 1.4,
    clip: 1e4,
    pitchRange: [-1.2, 1.3],
    walk: { drift: 0, loop: 30, fov: 72, flash: 2, start: 0, roam: { center: [0, (Z0 + Z1) / 2], radius: 24, floor: torreFloor, open: true } },
    exitDoor: { at: [DOOR[0], 0.8, DOOR[1]], facing: [0, 0, -1] },
  },
}
