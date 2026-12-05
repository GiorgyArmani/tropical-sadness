import type { Scene3D } from "./types"
import { g } from "./types"

// --- El valle (como los de Mérida, Venezuela): un valle verde entre montañas altísimas, con un río que
// baja de la sierra, campos sembrados en parcelas y un teleférico que sube hacia los picos nevados. Se
// camina valle arriba: primero los campos junto al río, después el páramo con frailejones y al final la
// zona nevada al pie del pico, donde está la puerta de vuelta. Hora real (de día el sol, de noche la luna).
// El piso del valle se define una vez acá: de él salen el GLSL y valleyFloor(), así nunca se desfasan.

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}
// El centro del valle (serpentea) y la altura de su fondo: plano abajo, sube hacia el páramo y la nieve
const vX = (z: number) => 3 * Math.sin(z * 0.05)
const vY = (z: number) => 10 * (1 - smoothstep(-60, -18, z))
// El río serpentea por el fondo, a un costado del centro: guía la vista hacia el pico
const rX = (z: number) => vX(z) + 4 + 2.5 * Math.sin(z * 0.09)
const RIVER_W = 1.6
const WALK_W = 14 // medio ancho del fondo por donde se camina; más allá empiezan las colinas
const Z_TOP = -74
const Z_BOTTOM = 8
const DOOR_Z = -71

// La altura del fondo en (x, z): un poco cóncavo, con el cauce del río hundido
const floorH = (x: number, z: number) => {
  const dx = x - vX(z)
  const r = x - rX(z)
  return vY(z) + 0.004 * dx * dx - 0.6 * Math.max(0, 1 - (r * r) / (RIVER_W * RIVER_W))
}
// El piso, o null donde no se pasa: las colinas y la puerta. El río se cruza por el cauce, con el agua a las rodillas
const valleyFloor = (x: number, z: number): number | null => {
  if (z > Z_BOTTOM || z < Z_TOP) return null
  if (Math.abs(x - vX(z)) > WALK_W) return null
  if (Math.abs(x - vX(DOOR_Z)) < 0.75 && Math.abs(z - DOOR_Z) < 0.3) return null
  return floorH(x, z)
}

// Las montañas: picos sueltos (x, z, alto, pendiente), escalonados hacia el fondo, donde se alza el más
// alto y nevado, como el Bolívar sobre Mérida. Entre ellos queda el cielo: no es una pared pareja
const PEAKS: [number, number, number, number][] = [
  [0, -185, 95, 0.9], // el pico al fondo
  [-50, -160, 72, 1.0],
  [55, -150, 68, 1.0],
  [-80, -80, 52, 0.95],
  [85, -70, 50, 0.95],
  [-105, -5, 44, 0.85],
  [100, 5, 46, 0.85],
  [-70, 60, 38, 0.85],
  [65, 70, 36, 0.85],
]
// La altura de la montaña en (x, z) sin el ruido (misma cuenta que map() en GLSL)
const mountH = (x: number, z: number) => Math.max(floorH(x, z), ...PEAKS.map(([px, pz, h, k]) => h - Math.hypot(x - px, z - pz) * k))

// El teleférico: de la estación del valle a la de arriba, en la ladera de un pico de al lado
const CAB_A: [number, number, number] = [-17, floorH(-17, -14) + 3.4, -14]
const CAB_B: [number, number, number] = [-62, mountH(-62, -74) + 3, -74]

const valley = /* glsl */ `
#define FOG 0.0018
#define MAXD 320.0

// Misma cuenta que vX, vY y floorH en JS
float vX(float z) { return 3.0 * sin(z * 0.05); }
float vY(float z) { return 10.0 * (1.0 - smoothstep(-60.0, -18.0, z)); }
float rX(float z) { return vX(z) + 4.0 + 2.5 * sin(z * 0.09); }
float floorH(vec2 q) {
  float dx = q.x - vX(q.y);
  float r = q.x - rX(q.y);
  return vY(q.y) + 0.004 * dx * dx - 0.6 * max(0.0, 1.0 - r * r / ${g(RIVER_W * RIVER_W)});
}
${PEAKS.map(([x, z, h, k], i) => `const vec4 PK${i} = vec4(${g(x)}, ${g(z)}, ${g(h)}, ${g(k)});`).join("\n")}
// Un pico: un cono con estribaciones que bajan en abanico (ruido según el ángulo alrededor de la cima,
// que crece hacia la base). El ruido solo si el cono puede ganarle a lo que ya hay
float peak(vec2 q, vec4 k, float best) {
  vec2 d = q - k.xy;
  float r = length(d);
  float h = k.z - r * k.w;
  if (h > best - 12.0) h += (noise2(vec2(atan(d.y, d.x) * 4.0, r * 0.05) + k.xy) - 0.5) * (6.0 + r * 0.3);
  return max(best, h);
}
const vec3 CA = vec3(${CAB_A.map(g).join(", ")});
const vec3 CB = vec3(${CAB_B.map(g).join(", ")});
const vec3 DOOR = vec3(${g(vX(DOOR_Z))}, ${g(floorH(vX(DOOR_Z), DOOR_Z))}, ${g(DOOR_Z)});

vec2 map(vec3 p) {
  float dx = p.x - vX(p.z);
  float ax = abs(dx);
  // El fondo del valle y, a los costados, colinas verdes bajas
  float base = floorH(p.xz) + smoothstep(${g(WALK_W + 2)}, 45.0, ax) * 10.0 * (0.4 + fbm2(p.xz * 0.03));
  // Los picos, cada uno con su forma
  float h = base;
${PEAKS.map((_, i) => `  h = peak(p.xz, PK${i}, h);`).join("\n")}
  float slope = h > base + 0.5 ? 1.9 : 0.7;
  vec2 r = vec2((p.y - h) * 0.9 * inversesqrt(1.0 + slope * slope), 1.0);
  // El río: agua un poco más abajo que la orilla
  float rv = abs(p.x - rX(p.z)) - ${g(RIVER_W)};
  if (rv < 1.0) r = opU(r, vec2(max(p.y - (vY(p.z) + 0.004 * dx * dx - 0.35), rv), 2.0));
  // Frailejones en el páramo: cada uno en su celda, solo cerca de la cámara y a ras del piso
  if (p.z < -26.0 && p.z > -58.0 && ax < ${g(WALK_W)} && p.y - floorH(p.xz) < 2.2 && length(p - uRo) < 35.0) {
    vec2 cell = floor(p.xz / 2.5);
    float hv = hash2(cell);
    vec2 cc = (cell + 0.5 + (vec2(hv, fract(hv * 7.3)) - 0.5) * 0.3) * 2.5;
    if (hv > 0.4 && abs(cc.x - rX(cc.y)) > ${g(RIVER_W + 0.6)}) {
      vec3 base = vec3(cc.x, floorH(cc), cc.y);
      float th = 0.6 + fract(hv * 13.0) * 0.9;
      float stalk = sdCapsule(p, base, base + vec3(0.0, th, 0.0), 0.08);
      // La roseta de hojas peludas, más ancha que alta, con las hojas en abanico
      vec3 rq = p - base - vec3(0.0, th + 0.12, 0.0);
      float ros = sdEllipsoid(rq, vec3(0.34, 0.2, 0.34)) + sin(atan(rq.z, rq.x) * 9.0) * 0.025;
      // Que no se salte la celda de al lado: la distancia no pasa del borde de esta
      vec2 e = abs(fract(p.xz / 2.5) - 0.5) * 2.5;
      float edge = 1.25 - max(e.x, e.y) + 0.2;
      r = opU(r, vec2(min(stalk, edge), 3.0));
      r = opU(r, vec2(min(ros * 0.8, edge), 4.0));
    }
  }
  // El teleférico: dos cables, la cabina que sube y baja (un viaje cada 70 s) y las dos estaciones
  vec3 ab = CB - CA;
  float hh = clamp(dot(p - CA, ab) / dot(ab, ab), 0.0, 1.0);
  vec3 onLine = CA + ab * hh;
  if (length(p - onLine) < 4.0) {
    vec3 side = normalize(cross(ab, vec3(0.0, 1.0, 0.0))) * 0.35;
    float cable = min(length(p - onLine - side), length(p - onLine + side)) - 0.04;
    float u = abs(fract(uTime / 70.0) * 2.0 - 1.0);
    u = u * u * (3.0 - 2.0 * u);
    vec3 cab = mix(CA, CB, u) - vec3(0.0, 1.6, 0.0);
    float car = sdBox(p - cab, vec3(0.85, 0.75, 0.65)) - 0.12;
    car = min(car, sdCapsule(p, cab, cab + vec3(0.0, 1.6, 0.0), 0.05));
    r = opU(r, vec2(cable, 5.0));
    r = opU(r, vec2(car, 6.0));
  }
  r = opU(r, vec2(min(sdBox(p - CA - vec3(0.0, -1.8, 0.0), vec3(0.9, 1.7, 0.9)), sdBox(p - CB - vec3(0.0, -6.0, 0.0), vec3(2.5, 6.4, 2.5))), 5.0));
  // La puerta de arriba, en la nieve, de frente a quien sube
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
  // Nubes que pasan sobre la sierra
  vec2 cp = rd.xz / max(rd.y, 0.05) * 1.2 + vec2(uTime * 0.015, 0.0);
  float cl = smoothstep(0.55, 0.95, fbm2(cp)) * step(0.0, rd.y);
  c = mix(c, uSkyCloud, cl * 0.75);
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
    float dx = p.x - vX(p.z);
    float v = noise2(p.xz * 0.4);
    // Abajo: parcelas sembradas, cada una de su verde (o amarilla), con surcos
    vec2 fq = mat2(0.8, 0.6, -0.6, 0.8) * p.xz / 7.0;
    float plot = hash2(floor(fq));
    vec3 field = mix(vec3(0.18, 0.55, 0.16), vec3(0.55, 0.75, 0.2), plot);
    field = mix(field, vec3(0.8, 0.7, 0.3), step(0.85, plot));
    field *= 0.85 + 0.15 * sin(fq.x * 40.0 + plot * 9.0);
    field *= 1.0 - 0.35 * smoothstep(0.42, 0.5, max(abs(fract(fq.x) - 0.5), abs(fract(fq.y) - 0.5))); // linderos
    // El páramo: pajonal ocre y verde oliva
    vec3 paramo = mix(vec3(0.45, 0.45, 0.22), vec3(0.62, 0.55, 0.32), v);
    // Las laderas: bosque nublado oscuro abajo, roca gris más arriba
    vec3 forest = mix(vec3(0.06, 0.28, 0.12), vec3(0.15, 0.4, 0.15), v);
    vec3 rock = mix(vec3(0.38, 0.36, 0.36), vec3(0.55, 0.52, 0.5), v);
    float up = p.y - floorH(p.xz);
    vec3 c = mix(field, paramo, 1.0 - smoothstep(-34.0, -24.0, p.z));
    c = mix(c, forest, smoothstep(1.0, 4.0, up));
    c = mix(c, rock, smoothstep(14.0, 26.0, p.y + v * 8.0));
    // La nieve: las cimas, donde la pendiente la sostiene, y todo el fondo al pie del pico
    float snow = smoothstep(32.0, 38.0, p.y + v * 10.0) * smoothstep(0.2, 0.5, n.y);
    snow = max(snow, (1.0 - smoothstep(-62.0, -54.0, p.z)) * smoothstep(0.5, 0.8, n.y));
    c = mix(c, vec3(0.95, 0.97, 1.0), snow);
    // La nieve brilla sola un poco: las cimas se ven blancas también a la sombra y de lejos
    return c * lit * (0.55 + 0.45 * ao) + vec3(0.85, 0.9, 1.0) * snow * (0.35 + 0.25 * uLight);
  }
  if (m < 2.5) {
    // El río: frío y claro, con la espuma que corre valle abajo
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
    float foam = smoothstep(0.6, 0.9, noise2(vec2(p.x * 3.0, p.z * 1.2 + uTime * 2.0)));
    vec3 c = mix(vec3(0.08, 0.25, 0.32), vec3(0.85, 0.95, 1.0), foam * 0.6) * lit;
    return mix(c, sky(reflect(rd, n)) * 0.9, 0.45 + 0.4 * fres);
  }
  if (m < 3.5) return vec3(0.3, 0.22, 0.14) * lit * (0.6 + 0.4 * ao); // tronco del frailejón
  if (m < 4.5) {
    // Las hojas del frailejón: verde plateado y peludas, con el borde que se enciende con la luz
    float rim = pow(1.0 - max(dot(-rd, n), 0.0), 2.0);
    return vec3(0.62, 0.68, 0.52) * lit + vec3(0.9, 0.92, 0.8) * rim * 0.35 * (0.4 + 0.6 * uLight);
  }
  if (m < 5.5) return vec3(0.8, 0.8, 0.78) * lit; // cables y estaciones, de concreto claro
  if (m < 6.5) {
    // La cabina roja, con ventanas que reflejan el cielo
    float win = step(0.35, abs(n.x) + abs(n.z)) * step(0.0, sin(p.y * 6.0));
    return mix(vec3(0.85, 0.12, 0.1) * lit, sky(reflect(rd, n)) * 0.8, win * 0.6);
  }
  if (m < 7.5) return vec3(0.85, 0.8, 0.62) * lit; // marco de la puerta
  // Adentro de la puerta: el pasillo, que titila un poco
  return vec3(1.25, 1.1, 0.6) * (0.85 + 0.15 * step(0.3, fract(sin(floor(uTime * 7.0)) * 43758.5)));
}
`

export const VALLEY: Scene3D = {
  id: "valle",
  name: "valle",
  label: "el valle",
  blurb: "espacio 11 · un valle entre montañas, como los de Mérida: el río, el páramo con frailejones y la nieve al pie del pico",
  en: { name: "valley", blurb: "space 11 · a valley between mountains, like Mérida's: the river, the páramo and the snow below the peak" },
  glsl: valley,
  avatars: true,
  exposure: 1.15,
  nightBoost: 0.9,
  saturation: 1,
  grade: 0.05,
  outdoor: true,
  // Se llega abajo, junto a los campos, mirando valle arriba hacia el pico nevado
  camera: {
    target: [vX(4), 1.6, 4],
    yaw: 0,
    pitch: -0.05,
    frame: 1.4,
    clip: 1e4,
    pitchRange: [-1.2, 1.2],
    walk: { drift: 0, loop: 90, fov: 72, flash: 2, start: 0, roam: { center: [0, -33], radius: 44, floor: valleyFloor } },
    exitDoor: { at: [vX(DOOR_Z), floorH(vX(DOOR_Z), DOOR_Z) + 0.8, DOOR_Z], facing: [0, 0, 1] },
  },
}
