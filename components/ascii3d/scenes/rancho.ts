import type { Scene3D } from "./types"
import { g } from "./types"

// --- Rancho Grande: el edificio de concreto abandonado en el bosque nublado (como la estación de Henri
// Pittier), en la ladera de la montaña, tragado por la selva. Un bloque largo y curvo de losas gruesas con
// ventanas vacías y un piso de arriba vidriado a un lado; de su techo sale un árbol y otro lo atraviesa,
// las losas tienen matas encima y de cada una cuelgan bejucos. Se llega por un camino de tierra y se camina
// alrededor del edificio, entre troncos altos con las copas arriba; más allá la selva sube por la montaña
// hasta perderse en la neblina. De noche, un bombillo bajo la losa de la entrada y luciérnagas.
// Todo se define una vez acá (el suelo, el camino, los árboles, las matas y el edificio): de ahí salen el
// GLSL y ranchoFloor(), así nunca se desfasan. Los árboles salen de cuentas sin seno (iguales en la GPU y en JS).

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
const fract = (x: number) => x - Math.floor(x)

const MID: [number, number] = [0, -20] // el medio de lo que se camina (el edificio queda alrededor de acá)
const WALK_R = 27
// El camino de tierra, de la puerta (z = 3) a la entrada del edificio
const pathX = (z: number) => 2.2 * Math.sin(z * 0.09)
// El suelo: la ladera sube despacio hacia el fondo; pasado lo que se camina, la montaña
const groundH = (x: number, z: number) => {
  const ring = ss(26, 60, Math.hypot(x - MID[0], z - MID[1]))
  return 0.35 * Math.sin(x * 0.21 + z * 0.13) * Math.sin(z * 0.17 - x * 0.07) - 0.05 * z + 22 * ring * (0.5 + 0.5 * ss(10, -60, z))
}
// El edificio: un arco de radio BR alrededor de BC; u a lo largo del frente, v hacia afuera (0 = el borde de las losas)
const BC: [number, number] = [0, -56]
const BR = 34
const HALF = 17 // medio largo del frente
const BY = groundH(0, -28) - 0.3 // el nivel del piso de abajo
const polar = (x: number, z: number) => ({ u: Math.atan2(x - BC[0], z - BC[1]) * BR, v: Math.hypot(x - BC[0], z - BC[1]) - BR })
const nearBuilding = (x: number, z: number, m: number) => {
  const { u, v } = polar(x, z)
  return Math.abs(u) <= HALF + m && v >= -8.8 - m && v <= m
}
const onPath = (x: number, z: number) => z >= -23 && z <= 4 && Math.abs(x - pathX(z)) <= 2.6
const atDoor = (x: number, z: number) => Math.abs(x) <= 3.5 && z >= -3 && z <= 6
// Los árboles del bosque: uno por celda de CELL metros (algunas vacías), corrido al azar dentro de ella
const CELL = 9
const treeAt = (cx: number, cz: number): [number, number, number] | null => {
  const h = fract(cx * 0.7548777 + cz * 0.5698403 + 0.31)
  const h2 = fract(h * 7.13 + cz * 0.37 + cx * 0.11)
  const h3 = fract(h2 * 5.71 + 0.23)
  const x = (cx + 0.5 + (h2 - 0.5) * 0.3) * CELL
  const z = (cz + 0.5 + (h3 - 0.5) * 0.3) * CELL
  if (h < 0.3 || nearBuilding(x, z, 2.5) || onPath(x, z) || atDoor(x, z) || Math.hypot(x - MID[0], z - MID[1]) > 30) return null
  return [x, z, 9 + h3 * 5]
}
// Matas de cambur y helechos: manchas sueltas y una franja delante del edificio (no en el camino)
const brush = (x: number, z: number) => {
  const { u, v } = polar(x, z)
  const front = ss(4.5, 3, v) * ss(0.6, 1.4, v) * (Math.abs(u) <= 16.5 ? 1 : 0)
  const patch = ss(0.45, 0.65, 0.5 * Math.sin(x * 0.37 + 1.3) * Math.sin(z * 0.31 + 0.7) + 0.5 * Math.sin((x - z) * 0.23 + 2))
  const free = onPath(x, z) || atDoor(x, z) || nearBuilding(x, z, 0.5) ? 0 : 1
  return Math.max(front * 0.9, patch) * free
}
// Los árboles que se comen el edificio: x, z, base, alto y radio de la copa. Uno sale del techo de arriba,
// otro atraviesa el ala izquierda; los demás lo tapan de a pedazos
const at = (u: number, v: number): [number, number] => [BC[0] + Math.sin(u / BR) * (BR + v), BC[1] + Math.cos(u / BR) * (BR + v)]
const BIG: [number, number, number, number, number][] = [
  [...at(10, -4), BY + 9.9, 7, 3.5],
  [...at(-14, -3), BY - 0.5, 14, 4],
  [13.5, -17, groundH(13.5, -17), 12, 3.8],
  [...at(2, -12), groundH(...at(2, -12)), 14, 4],
  [-9, -15, groundH(-9, -15), 8, 2.6],
]
const DOOR: [number, number] = [0, 3]
const LAMP: [number, number, number] = [0, BY + 2.95, BC[1] + BR - 0.6] // el bombillo, colgando bajo la primera losa

// La altura del piso en (x, z), o null donde no se pasa: la selva de afuera, las matas, el edificio (bajo el
// alero sí), los troncos y la puerta
const ranchoFloor = (x: number, z: number): number | null => {
  if (Math.hypot(x - MID[0], z - MID[1]) > 25.5 || brush(x, z) > 0.45) return null
  const { u, v } = polar(x, z)
  if (Math.abs(u) < HALF + 0.6 && v > -9.2 && v < -1.15) return null
  const t = treeAt(Math.floor(x / CELL), Math.floor(z / CELL))
  if (t && Math.hypot(x - t[0], z - t[1]) < 0.8) return null
  if (BIG.some(([tx, tz, base]) => base < groundH(tx, tz) + 1 && Math.hypot(x - tx, z - tz) < 0.9)) return null
  if (Math.abs(x - DOOR[0]) < 0.75 && Math.abs(z - DOOR[1]) < 0.3) return null
  return groundH(x, z)
}

const rancho = /* glsl */ `
#define FOG 0.012
#define MAXD 160.0

const vec2 BC = vec2(${g(BC[0])}, ${g(BC[1])});
const float BR = ${g(BR)};
const float BY = ${g(BY)};
const vec2 MID = vec2(${g(MID[0])}, ${g(MID[1])});
const vec3 LAMP = vec3(${g(LAMP[0])}, ${g(LAMP[1])}, ${g(LAMP[2])});
const vec3 DOOR = vec3(${g(DOOR[0])}, ${g(groundH(DOOR[0], DOOR[1]))}, ${g(DOOR[1])});

float pathX(float z) { return 2.2 * sin(z * 0.09); }
float groundH(vec2 q) {
  float ring = smoothstep(26.0, 60.0, length(q - MID));
  return 0.35 * sin(q.x * 0.21 + q.y * 0.13) * sin(q.y * 0.17 - q.x * 0.07) - 0.05 * q.y + 22.0 * ring * (0.5 + 0.5 * smoothstep(10.0, -60.0, q.y));
}
// u a lo largo del frente curvo, v hacia afuera (0 = el borde de las losas)
vec2 bPolar(vec2 q) {
  vec2 d = q - BC;
  return vec2(atan(d.x, d.y) * BR, length(d) - BR);
}
float nearBuilding(vec2 q, float m) {
  vec2 uv = bPolar(q);
  return step(abs(uv.x), ${g(HALF)} + m) * step(-8.8 - m, uv.y) * step(uv.y, m);
}
float onPath(vec2 q) { return step(-23.0, q.y) * step(q.y, 4.0) * step(abs(q.x - pathX(q.y)), 2.6); }
float atDoor(vec2 q) { return step(abs(q.x), 3.5) * step(-3.0, q.y) * step(q.y, 6.0); }
// El árbol de una celda: xz y alto (alto 0: no hay)
vec3 treeAt(vec2 c) {
  float h = fract(c.x * 0.7548777 + c.y * 0.5698403 + 0.31);
  float h2 = fract(h * 7.13 + c.y * 0.37 + c.x * 0.11);
  float h3 = fract(h2 * 5.71 + 0.23);
  vec2 t = (c + 0.5 + (vec2(h2, h3) - 0.5) * 0.3) * ${g(CELL)};
  if (h < 0.3 || nearBuilding(t, 2.5) > 0.5 || onPath(t) > 0.5 || atDoor(t) > 0.5 || length(t - MID) > 30.0) return vec3(0.0);
  return vec3(t, 9.0 + h3 * 5.0);
}
float brush(vec2 q) {
  vec2 uv = bPolar(q);
  float front = smoothstep(4.5, 3.0, uv.y) * smoothstep(0.6, 1.4, uv.y) * step(abs(uv.x), 16.5);
  float patch = smoothstep(0.45, 0.65, 0.5 * sin(q.x * 0.37 + 1.3) * sin(q.y * 0.31 + 0.7) + 0.5 * sin((q.x - q.y) * 0.23 + 2.0));
  float busy = max(max(onPath(q), atDoor(q)), nearBuilding(q, 0.5));
  return max(front * 0.9, patch) * (1.0 - busy);
}
// La selva de afuera: copas apretadas que suben por la montaña
float canopy(vec2 q) {
  float m = smoothstep(25.0, 33.0, length(q - MID));
  return m * (7.0 + 5.0 * fbm2(q * 0.06) + 3.5 * fbm2(q * 0.24) + 1.2 * noise2(q * 0.9));
}
// Un árbol: tronco con algo de inclinación y la copa en dos bultos
float tree(vec3 p, vec3 base, float h, float rr, out float part) {
  float trunk = sdCapsule(p, base - vec3(0.0, 0.3, 0.0), base + vec3(0.3, h * 0.72, 0.0), 0.2 + h * 0.015);
  vec3 top = base + vec3(0.3, h * 0.8, 0.0);
  float crown = sdEllipsoid(p - top, vec3(rr, rr * 0.5, rr));
  crown = min(crown, sdEllipsoid(p - top - vec3(rr * 0.4, -h * 0.07, rr * 0.2), vec3(rr * 0.62, rr * 0.38, rr * 0.62)));
  part = crown < trunk ? 8.0 : 7.0;
  return min(trunk, crown);
}

vec2 map(vec3 p) {
  float cn = canopy(p.xz);
  float br = brush(p.xz) * (0.6 + 0.4 * noise2(p.xz * 0.8)) * 1.7;
  // El suelo, con la selva de afuera o las matas encima (lo que más sube manda el material)
  vec2 r = vec2((p.y - groundH(p.xz) - max(cn, br)) * 0.45, cn > br ? 2.0 : (br > 0.15 ? 3.0 : 1.0));
  float part;
  // Los árboles del bosque, uno por celda (sin pasarse a la celda de al lado: el rayo no salta ninguno)
  if (p.y < 24.0) {
    vec2 cell = floor(p.xz / ${g(CELL)});
    vec3 t = treeAt(cell);
    vec2 f = p.xz - cell * ${g(CELL)};
    float edge = min(min(f.x, ${g(CELL)} - f.x), min(f.y, ${g(CELL)} - f.y)) + 0.3;
    float d = t.z > 0.5 ? tree(p, vec3(t.x, groundH(t.xy), t.y), t.z, 2.9, part) : 1e3;
    if (t.z < 0.5) part = 8.0;
    r = opU(r, vec2(min(d, edge), part));
  }
  // El edificio: cajas en coordenadas del arco (solo cerca)
  if (abs(p.z + 27.0) < 14.0 && abs(p.x) < 22.0 && p.y < BY + 12.0) {
    vec2 uv = bPolar(p.xz);
    vec3 q = vec3(uv.x, p.y - BY, uv.y);
    float b = sdBox(q - vec3(0.0, 2.6, -4.9), vec3(${g(HALF)}, 4.0, 3.7)); // dos pisos, la pared al fondo del alero
    b = min(b, sdBox(q - vec3(7.0, 8.2, -5.4), vec3(9.0, 1.6, 3.2))); // el piso de arriba, vidriado, a la derecha
    // Las losas, con su parapeto grueso al borde
    for (int i = 1; i <= 2; i++) {
      if (i > uLoops) break;
      float y = 3.3 * float(i);
      b = min(b, sdBox(q - vec3(0.0, y, -4.3), vec3(${g(HALF + 0.2)}, 0.18, 4.3)));
      b = min(b, sdBox(q - vec3(0.0, y + 0.45, -0.15), vec3(${g(HALF + 0.2)}, 0.45, 0.15)));
    }
    b = min(b, sdBox(q - vec3(7.25, 9.85, -4.1), vec3(9.4, 0.15, 4.5)) - 0.1); // el techo de arriba, de borde redondo
    r = opU(r, vec2(b * 0.8, 4.0));
    r = opU(r, vec2(length(p - LAMP) - 0.07, 9.0));
  }
  // Los árboles que se comen el edificio
${BIG.map(
  ([x, z, base, h, rr]) => `  if (length(p.xz - vec2(${g(x)}, ${g(z)})) < ${g(rr + 2)}) {
    float d = tree(p, vec3(${g(x)}, ${g(base)}, ${g(z)}), ${g(h)}, ${g(rr)}, part);
    r = opU(r, vec2(d, part));
  }`,
).join("\n")}
  // La puerta de vuelta, al principio del camino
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
  vec3 c = mix(uSkyHor, uSkyTop, pow(y, 0.6));
  // De día, la neblina del bosque nublado: blanca y pareja, más gris arriba; el sol, apenas un resplandor
  float day = dayK();
  vec3 mist = mix(vec3(0.84, 0.87, 0.86), vec3(0.6, 0.66, 0.68), smoothstep(0.0, 0.7, y));
  c = mix(c, mist, day * 0.85);
  // Jirones de nube que pasan despacio
  c += vec3(0.08) * fbm2(vec2(atan(rd.z, rd.x) * 3.0 + uTime * 0.01, y * 6.0)) * (0.4 + 0.6 * day);
  float mo = max(dot(rd, uSunDir), 0.0);
  c += uLightCol * (pow(mo, 6.0) * 0.25 * day + pow(mo, 40.0) * 0.35 * (1.0 - day)); // el sol en la bruma, o la luna con su halo
  return c;
}

vec3 leaves(vec3 p, vec3 n) {
  float leaf = noise2(p.xz * 0.9 + p.y * 0.7);
  return mix(vec3(0.07, 0.2, 0.08), vec3(0.24, 0.45, 0.17), leaf) * (0.8 + 0.3 * n.y);
}

vec3 surface(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  float day = dayK();
  float dif = max(dot(n, uSunDir), 0.0);
  // Luz difusa de bruma: casi sin sombras de día; de noche un azul oscuro que deja leer las formas
  vec3 lit = uLightCol * dif * (0.2 + 0.4 * uLight) + mix(uSkyHor, uSkyTop, 0.5) * 0.35 + vec3(0.6, 0.64, 0.64) * 0.85 * day;
  lit += vec3(0.1, 0.13, 0.17) * (1.0 - uLight * 0.7);
  // Bajo las copas, la luz llega a manchas
  if (p.y < groundH(p.xz) + 3.0) lit *= 0.6 + 0.4 * noise2(p.xz * 0.25 + 3.0);
  // El bombillo de la entrada: de noche, un charco de luz casi blanca
  float ld = length(p - LAMP);
  lit += vec3(1.0, 0.97, 0.92) * (1.0 - day) * 2.2 / (1.0 + ld * ld * 0.25);
  if (m < 1.5) {
    // Hojarasca, y el camino de tierra con dos huellas y pasto en el medio
    float dx = abs(p.x - pathX(p.z));
    float path = (1.0 - smoothstep(1.5, 2.1, dx)) * smoothstep(-23.0, -21.0, p.z) * (1.0 - smoothstep(2.0, 4.0, p.z));
    float strip = 1.0 - smoothstep(0.3, 0.5, dx);
    vec3 floorC = mix(vec3(0.3, 0.36, 0.16), vec3(0.42, 0.36, 0.22), noise2(p.xz * 0.7));
    vec3 dirt = mix(vec3(0.55, 0.5, 0.42), vec3(0.7, 0.64, 0.54), noise2(p.xz * 2.0));
    return mix(floorC, dirt, path * (1.0 - strip * 0.8)) * lit * (0.6 + 0.4 * ao);
  }
  if (m < 2.5 || m > 7.5 && m < 8.5) return leaves(p, n) * lit * (0.55 + 0.45 * ao); // copas
  if (m < 3.5) {
    // Matas de cambur y helechos: hojas grandes, de un verde más claro, con sus nervios
    float vein = 0.75 + 0.25 * sin((p.x + p.z) * 9.0 + noise2(p.xz * 1.5) * 3.0);
    return vec3(0.22, 0.52, 0.16) * vein * lit * (0.6 + 0.4 * ao);
  }
  if (m < 4.5) {
    // Concreto viejo: manchas de agua que bajan y musgo abajo
    vec2 uv = bPolar(p.xz);
    float y = p.y - BY;
    vec3 con = vec3(0.74, 0.74, 0.7) * (0.8 + 0.2 * noise2(vec2(uv.x * 0.7, y * 3.0)));
    con *= 1.0 - 0.35 * smoothstep(0.55, 0.9, noise2(vec2(uv.x * 2.0, y * 0.25 + 0.3)));
    con = mix(con, vec3(0.24, 0.34, 0.15), clamp(smoothstep(0.8, 0.0, y) * noise2(p.xz * 1.3 + y), 0.0, 1.0) * 0.8);
    // Arriba de las losas y del techo, la selva ya echó raíces: matas encima
    if (n.y > 0.6) return mix(con, leaves(p, n) * 1.2, 0.85 * smoothstep(0.3, 0.6, noise2(p.xz * 0.6 + 7.0) + 0.3)) * lit * (0.55 + 0.45 * ao);
    // Bejucos que cuelgan de cada losa, de largo distinto
    float fy = mod(y, 3.3);
    float col = floor(uv.x * 1.6);
    float vine = step(0.55, hash1(col)) * step(3.3 - fy, 0.6 + 2.4 * hash1(col + 13.0)) * step(0.3, fract(uv.x * 1.6));
    // La pared del fondo del alero, mirando afuera: huecos entre pilares (arriba, vidrios)
    vec2 d = normalize(p.xz - BC);
    if (uv.y < -1.0 && uv.y > -1.5 && dot(n.xz, d) > 0.6) {
      float cu = mod(uv.x + 1.3, 4.0);
      float win = step(0.6, cu) * step(cu, 3.4) * step(0.9, fy) * step(fy, 2.9);
      if (y > 6.95) {
        // El piso de arriba: vidrio oscuro con su cuadrícula
        float grid = step(0.08, fract(uv.x * 0.8)) * step(0.08, fract(y * 1.2));
        con = mix(con, vec3(0.12, 0.17, 0.2) + uSkyHor * 0.15, grid * step(7.2, y) * step(y, 9.5));
      } else if (win > 0.5 && vine < 0.5) {
        // De noche, alguna ventana prendida, de luz casi blanca
        float id = floor((uv.x + 1.3) / 4.0) + floor(y / 3.3) * 20.0;
        if (hash1(id) > 0.9) return vec3(0.95, 0.93, 0.88) * (0.15 + 0.85 * (1.0 - day));
        return vec3(0.03, 0.035, 0.035) * lit;
      }
    }
    con = mix(con, vec3(0.16, 0.36, 0.12) * (0.7 + 0.3 * noise2(vec2(uv.x * 8.0, y * 4.0))), vine * 0.9);
    return con * lit * (0.55 + 0.45 * ao);
  }
  if (m < 5.5) return vec3(0.6, 0.6, 0.56) * lit; // marco de la puerta
  if (m < 6.5) return vec3(1.25, 1.1, 0.6) * (0.85 + 0.15 * step(0.3, fract(sin(floor(uTime * 7.0)) * 43758.5))); // el pasillo, que titila
  if (m < 7.5) {
    // Tronco gris, con rayas de corteza y musgo
    vec3 bark = mix(vec3(0.4, 0.38, 0.33), vec3(0.3, 0.4, 0.2), noise2(p.xy * 3.0)) * (0.85 + 0.15 * sin(p.y * 14.0 + p.x * 3.0));
    return bark * lit * (0.6 + 0.4 * ao);
  }
  return vec3(1.3, 1.26, 1.18) * (0.3 + 0.7 * (1.0 - day)); // el bombillo
}

// Encima, la bruma que se enreda arriba en la selva y se mueve despacio
vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  vec3 c = surface(p, n, rd, m, ao);
  float mk = smoothstep(8.0, 28.0, p.y) * 0.6 * (0.6 + 0.4 * fbm2(p.xz * 0.03 + uTime * 0.02));
  return mix(c, sky(rd), mk);
}
`

export const RANCHO: Scene3D = {
  id: "rancho",
  name: "rancho grande",
  label: "rancho grande",
  blurb: "espacio 12 · un edificio de concreto que la selva se tragó, en la neblina del bosque nublado",
  en: { name: "rancho grande", blurb: "space 12 · a concrete building swallowed by the jungle, in the cloud forest mist" },
  glsl: rancho,
  avatars: true,
  particles: "fireflies",
  exposure: 1.3,
  nightBoost: 1,
  saturation: 0.95,
  grade: 0.1,
  outdoor: true,
  weather: true,
  // Se llega de espaldas a la puerta, mirando el camino que sube al edificio entre la bruma
  camera: {
    target: [0, 1.6, 0],
    yaw: 0,
    pitch: -0.02,
    frame: 1.4,
    clip: 1e4,
    pitchRange: [-1.2, 1.2],
    walk: { drift: 0, loop: 30, fov: 72, flash: 2, start: 0, roam: { center: MID, radius: WALK_R, floor: ranchoFloor } },
    exitDoor: { at: [DOOR[0], groundH(DOOR[0], DOOR[1]) + 0.8, DOOR[1]], facing: [0, 0, -1] },
  },
}
