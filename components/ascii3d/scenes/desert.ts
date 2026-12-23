import type { Scene3D } from "./types"
import { g } from "./types"

// --- El desierto: dunas y tres pirámides a lo lejos, con la hora real. De día, un sol que quema: cielo
// azul profundo, horizonte blanqueado, espejismos en la arena lejana y sombras duras. De noche, el cielo
// más estrellado de todos, con la Vía Láctea cruzando. Se camina libre entre las dunas, un obelisco con
// jeroglíficos y unos bloques caídos (se ven los avatares). La puerta de vuelta queda parada en la arena.
// Las dunas se definen una vez acá: de ellas salen el GLSL y desertFloor(), así nunca se desfasan.

// La altura de la arena: ondas cruzadas, y lejos del centro, dunas grandes (misma cuenta que duneH en GLSL)
const duneH = (x: number, z: number) => {
  const far = Math.min(Math.max((Math.hypot(x, z + 6) - 28) / 32, 0), 1)
  return (
    0.6 * Math.sin(x * 0.17 + z * 0.06) +
    0.45 * Math.sin(z * 0.23 - x * 0.08 + 1.3) +
    0.25 * Math.sin((x + z) * 0.41) +
    3.5 * far * far * (3 - 2 * far) * Math.sin(x * 0.07 + Math.sin(z * 0.05) * 2)
  )
}

const DOOR: [number, number] = [0, -3]
const OBELISK: [number, number] = [-6, -14]
// Los bloques caídos: x, z, medio tamaño y giro
const BLOCKS: [number, number, number, number][] = [
  [5, -10, 0.8, 0.4],
  [7.2, -11.8, 0.6, 1.1],
  [-3, -23, 0.9, 2.2],
]

// Las tres pirámides: x, y, z de la base (hundida en la arena), medio lado y alto. La grande tiene la punta dorada
const PYRAMIDS: [number, number, number, number, number][] = [
  [8, -1.5, -62, 24, 30],
  [-32, -1.5, -50, 15, 19],
  [-52, -1.5, -28, 8, 10],
]

// Las camionetas (cuadradas, como un Land Cruiser 70) que dan vueltas por la arena levantando polvo: centro del
// óvalo (x, z), radios, vueltas por segundo (en radianes, el signo da el sentido) y desfase. Lejos de las pirámides y los bloques
const TRUCKS: [number, number, number, number, number, number][] = [
  [20, -14, 10, 8, 0.6, 0],
  [-22, -10, 10, 7, -0.65, 2],
]

// La altura del piso en (x, z), o null donde no se pasa: las pirámides (se llega hasta la base), el obelisco,
// los bloques y la puerta
const desertFloor = (x: number, z: number): number | null => {
  if (PYRAMIDS.some(([px, , pz, b]) => Math.max(Math.abs(x - px), Math.abs(z - pz)) < b + 0.4)) return null
  if (Math.hypot(x - OBELISK[0], z - OBELISK[1]) < 0.9) return null
  if (BLOCKS.some(([bx, bz, s]) => Math.hypot(x - bx, z - bz) < s * 1.3)) return null
  if (Math.abs(x - DOOR[0]) < 0.75 && Math.abs(z - DOOR[1]) < 0.3) return null
  return duneH(x, z)
}

const desert = /* glsl */ `
#define FOG 0.0035
#define MAXD 260.0

float duneH(vec2 q) {
  float far = smoothstep(28.0, 60.0, length(q - vec2(0.0, -6.0)));
  return 0.6 * sin(q.x * 0.17 + q.y * 0.06) + 0.45 * sin(q.y * 0.23 - q.x * 0.08 + 1.3) + 0.25 * sin((q.x + q.y) * 0.41)
    + 3.5 * far * sin(q.x * 0.07 + sin(q.y * 0.05) * 2.0);
}

// Pirámide de base cuadrada (medio lado b, alto h) con la base en c: la distancia al plano de la cara
// más cercana (por debajo de la exacta: segura para marchar)
float pyramid(vec3 p, vec3 c, float b, float h) {
  vec3 q = p - c;
  float m = max(abs(q.x), abs(q.z));
  return max((m * h + q.y * b - h * b) / sqrt(h * h + b * b), -q.y);
}
// Las tres pirámides: xyz la base (hundida en la arena), w medio lado; alto aparte
${PYRAMIDS.map(([x, y, z, b, h], i) => `const vec4 PY${i} = vec4(${g(x)}, ${g(y)}, ${g(z)}, ${g(b)});\nconst float PH${i} = ${g(h)};`).join("\n")}
const vec3 OBE = vec3(${g(OBELISK[0])}, ${g(duneH(OBELISK[0], OBELISK[1]) - 0.4)}, ${g(OBELISK[1])});
const vec3 DOOR = vec3(${g(DOOR[0])}, ${g(duneH(DOOR[0], DOOR[1]))}, ${g(DOOR[1])});

// Una camioneta en su óvalo: c centro, rd radios, w velocidad angular, ph desfase. Mira hacia donde va
vec2 truck(vec3 p, vec2 c, vec2 rd, float w, float ph, vec2 r) {
  float a = uTime * w + ph;
  vec2 pos = c + vec2(cos(a), sin(a)) * rd;
  vec2 d = p.xz - pos;
  if (dot(d, d) > 30.0) return r;
  vec2 f = normalize(vec2(-sin(a), cos(a)) * rd * sign(w));
  // Rebota un poco con las dunas
  vec3 q = vec3(dot(d, vec2(f.y, -f.x)), p.y - duneH(pos) - 0.05 * sin(uTime * 9.0 + ph), dot(d, f));
  vec3 m = vec3(abs(q.x), q.y, q.z);
  // La carrocería: capó bajo adelante y la cabina alta y cuadrada atrás
  float body = sdBox(q - vec3(0.0, 0.95, 0.0), vec3(0.9, 0.42, 2.25)) - 0.06;
  body = min(body, sdBox(q - vec3(0.0, 1.72, -0.65), vec3(0.86, 0.4, 1.55)) - 0.05);
  r = opU(r, vec2(body, 7.0));
  // Las ruedas, gruesas, y los faros redondos
  vec3 wq = vec3(m.x - 0.86, m.y - 0.42, abs(m.z) - 1.35);
  r = opU(r, vec2(length(vec2(length(wq.yz) - 0.42, max(abs(wq.x) - 0.16, 0.0))) - 0.02, 8.0));
  r = opU(r, vec2(length(m - vec3(0.62, 1.05, 2.3)) - 0.13, 10.0));
  // El polvo que levantan las ruedas de atrás, que se abre y se deshace
  float t = fract(uTime * 1.3 + ph);
  float dust = length(m - vec3(1.0, 0.45 + t * 0.6, -1.9 - t * 1.6)) - (0.35 + t * 0.55);
  dust = min(dust, length(q - vec3(0.0, 0.5, -3.4)) - 0.75);
  r = opU(r, vec2(dust + (noise2(q.xz * 2.5 + q.y + uTime * 3.0) - 0.5) * 0.35, 9.0));
  return r;
}

vec2 map(vec3 p) {
  vec2 r = vec2((p.y - duneH(p.xz)) * 0.85, 1.0);
  // La grande con la punta dorada, y las otras dos
  float cap = PY0.y + PH0 - 2.6;
  float big = pyramid(p, PY0.xyz, PY0.w, PH0);
  r = opU(r, vec2(max(big, p.y - cap), 2.0));
  r = opU(r, vec2(max(big, cap - p.y), 4.0));
  r = opU(r, vec2(min(pyramid(p, PY1.xyz, PY1.w, PH1), pyramid(p, PY2.xyz, PY2.w, PH2)), 2.0));
  // Lo de cerca: el obelisco, los bloques y la puerta (solo cerca del centro)
  if (length(p.xz - vec2(0.0, -12.0)) < 18.0 && p.y < 9.0) {
    vec3 q = p - OBE;
    float w = mix(0.5, 0.32, clamp(q.y / 7.0, 0.0, 1.0));
    float ob = max(max(abs(q.x), abs(q.z)) - w, abs(q.y - 3.5) - 3.5) * 0.9;
    ob = min(ob, pyramid(p, OBE + vec3(0.0, 7.0, 0.0), 0.32, 0.6));
    r = opU(r, vec2(ob, 3.0));
${BLOCKS.map(([x, z, s, a]) => {
  const c = Math.cos(a)
  const sn = Math.sin(a)
  return `    { vec3 b = p - vec3(${g(x)}, ${g(duneH(x, z) - s * 0.35)}, ${g(z)}); b.xz = mat2(${g(c)}, ${g(sn)}, ${g(-sn)}, ${g(c)}) * b.xz; b.xy = mat2(0.97, 0.24, -0.24, 0.97) * b.xy; r = opU(r, vec2(sdBox(b, vec3(${g(s * 1.3)}, ${g(s)}, ${g(s)})) - 0.04, 3.0)); }`
}).join("\n")}
    vec3 dq = p - DOOR;
    float jambs = min(sdBox(vec3(abs(dq.x) - 0.5, dq.y - 0.8, dq.z), vec3(0.07, 0.8, 0.07)), sdBox(dq - vec3(0.0, 1.62, 0.0), vec3(0.57, 0.07, 0.07)));
    r = opU(r, vec2(jambs, 5.0));
    r = opU(r, vec2(sdBox(dq - vec3(0.0, 0.8, 0.0), vec3(0.43, 0.78, 0.015)), 6.0));
  }
  // Las camionetas, solo a ras de la arena
  if (p.y < duneH(p.xz) + 3.0) {
${TRUCKS.map(([x, z, rx, rz, w, ph]) => `    r = truck(p, vec2(${g(x)}, ${g(z)}), vec2(${g(rx)}, ${g(rz)}), ${g(w)}, ${g(ph)}, r);`).join("\n")}
  }
  return r;
}

// La sombra que tiran el obelisco, los bloques, las camionetas, las pirámides y las dunas con el sol (o la
// luna). Pasos largos: las pirámides miden 30 m. El tope del bucle viene de afuera (uLoops) para que el
// compilador no copie el mundo en cada vuelta. En el celular ni se compila (PHONE): la sala tardaba un 35 % más en abrir
#ifndef PHONE
float sunShadow(vec3 ro, vec3 rd) {
  float res = 1.0;
  float t = 0.1;
  for (int i = 0; i < 28; i++) {
    if (i >= uLoops) break;
    float h = map(ro + rd * t).x;
    res = min(res, 10.0 * h / t);
    t += clamp(h, 0.08, 6.0);
    if (res < 0.02 || t > 90.0) break;
  }
  return clamp(res, 0.0, 1.0);
}
#endif

// Cuánto es de día pleno (al amanecer y al atardecer manda el cielo en vivo)
float dayK() { return smoothstep(0.45, 0.85, uLight); }

vec3 sky(vec3 rd) {
  float y = clamp(rd.y, 0.0, 1.0);
  vec3 c = mix(uSkyHor, uSkyTop, pow(y, 0.45));
  // De día: azul profundo arriba y el horizonte blanqueado por el calor, que tiembla
  float shim = sin(atan(rd.z, rd.x) * 40.0 + uTime * 3.0) * 0.004;
  vec3 day = mix(vec3(1.0, 0.93, 0.78), vec3(0.1, 0.36, 0.95), smoothstep(0.0, 0.5, y + shim));
  c = mix(c, day, dayK());
  float mo = max(dot(rd, uSunDir), 0.0);
  // El sol (o la luna): de día un disco enorme con un resplandor que llena medio cielo
  c += uLightCol * (smoothstep(0.9965, 0.9985, mo) * 1.6 + pow(mo, 12.0) * 0.55 * dayK() + pow(mo, 3.0) * 0.18 * dayK());
  // De noche: estrellas en tres tamaños que titilan, y la Vía Láctea cruzando el cielo
  float night = uStars * step(0.0, rd.y) * smoothstep(0.0, 0.08, rd.y);
  if (night > 0.01) {
    float bd = dot(rd, normalize(vec3(0.5, 0.25, 0.83))) / 0.2;
    float band = exp(-bd * bd); // sin pow: con base negativa, en algunas GPU no da un número
    vec2 sp = rd.xz / (1.0 + rd.y);
    float neb = fbm2(sp * 6.0) * band;
    c += vec3(0.55, 0.5, 0.75) * neb * 0.35 * night;
    for (int i = 0; i < 3; i++) {
      float sc = 90.0 + float(i) * 110.0;
      vec2 cell = floor(sp * sc);
      float h = hash2(cell + float(i) * 17.0);
      float dens = 0.985 - band * 0.03 - float(i) * 0.004;
      float tw = 0.7 + 0.3 * sin(uTime * (2.0 + h * 5.0) + h * 40.0);
      vec3 tint = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.88, 0.7), fract(h * 13.0));
      c += step(dens, h) * tint * tw * (1.2 - float(i) * 0.35) * night;
    }
  }
  return c;
}

vec3 shade(vec3 p, vec3 n, vec3 rd, float m, float ao) {
  vec3 L = uSunDir;
  float day = dayK();
  float dif = max(dot(n, L), 0.0);
#ifndef PHONE
  if (uShadows > 0.5 && dif > 0.0) dif *= sunShadow(p + n * 0.05, L);
#endif
  // Sombras duras de día; de noche un azul de luna que deja leer todo
  vec3 lit = uLightCol * dif * (0.5 + 0.9 * uLight) + mix(uSkyTop, uSkyHor, 0.5) * 0.35 + vec3(0.16, 0.19, 0.32) * (1.0 - uLight * 0.7);
  // De día la arena encandilada rebota la luz: lo que queda a la sombra se ve tibio, nunca negro
  lit += vec3(1.0, 0.72, 0.42) * day * (0.35 + 0.25 * (1.0 - n.y));
  if (m < 1.5) {
    // Arena con ondas de viento: surcos cada medio metro cerca, cada dos más allá y médanos a lo lejos
    float cell = cellAt(p, n, rd);
    float furrow = stroke(dot(p.xz, vec2(1.7, 0.72)) + noise2(p.xz * 0.7) * 0.7, 0.54, cell);
    furrow = max(furrow, stroke(dot(p.xz, vec2(0.5, 0.26)) + noise2(p.xz * 0.25) * 0.8, 1.8, cell));
    furrow = max(furrow, stroke(dot(p.xz, vec2(0.13, 0.085)) + noise2(p.xz * 0.08) * 0.9, 6.5, cell));
    float rip = 1.0 - 0.4 * furrow;
    vec3 sand = mix(vec3(0.85, 0.58, 0.34), vec3(1.0, 0.8, 0.52), noise2(p.xz * 0.15));
    vec3 c = sand * rip * lit * (0.6 + 0.4 * ao);
    // Espejismo: de día, la arena lejana refleja el cielo y tiembla
    float t = length(p - uRo);
    float mir = day * smoothstep(45.0, 120.0, t) * smoothstep(0.08, 0.0, abs(rd.y)) * (0.6 + 0.4 * sin(p.x * 0.8 + uTime * 4.0));
    return mix(c, sky(reflect(rd, vec3(0.0, 1.0, 0.0))), mir * 0.7);
  }
  if (m < 2.5) {
    // Piedra caliza en hiladas, gastada por el viento
    float course = 1.0 - 0.3 * smoothstep(0.82, 1.0, fract(p.y * 0.9));
    vec3 stone = mix(vec3(0.75, 0.6, 0.4), vec3(0.92, 0.8, 0.6), noise2(p.xz * 0.3 + p.y)) * course;
    return stone * lit * (0.55 + 0.45 * ao);
  }
  if (m < 3.5) {
    // Granito del obelisco y los bloques, con jeroglíficos tallados en filas
    vec2 gq = vec2(p.x + p.z, p.y) * 5.0;
    float glyph = step(0.55, hash2(floor(gq))) * step(0.2, fract(gq.x)) * step(0.2, fract(gq.y));
    vec3 stone = vec3(0.62, 0.42, 0.34) * (1.0 - 0.3 * glyph);
    return stone * lit * (0.55 + 0.45 * ao);
  }
  if (m < 4.5) {
    // La punta de oro: brilla con el sol
    vec3 h = normalize(L - rd);
    return vec3(1.0, 0.78, 0.32) * lit + uLightCol * pow(max(dot(n, h), 0.0), 20.0) * 1.5;
  }
  if (m < 5.5) return vec3(0.85, 0.8, 0.62) * lit; // marco de la puerta
  if (m < 6.5) return vec3(1.25, 1.1, 0.6) * (0.85 + 0.15 * step(0.3, fract(sin(floor(uTime * 7.0)) * 43758.5))); // adentro de la puerta
  if (m < 7.5) {
    // La camioneta color arena, con los vidrios oscuros que reflejan el cielo en la franja de la cabina
    float up = p.y - duneH(p.xz);
    float glass = step(1.55, up) * step(up, 2.0) * step(abs(n.y), 0.5);
    vec3 h = normalize(L - rd);
    vec3 c = vec3(0.86, 0.76, 0.56) * (lit + 0.3) * (0.7 + 0.3 * ao) + uLightCol * pow(max(dot(n, h), 0.0), 30.0) * 0.6;
    return mix(c, sky(reflect(rd, n)) * 0.35, glass);
  }
  if (m < 8.5) return vec3(0.07, 0.07, 0.07) * lit; // las ruedas
  if (m < 9.5) return vec3(0.95, 0.75, 0.5) * (lit * 0.8 + 0.25); // el polvo, claro y tibio
  return vec3(1.3, 1.25, 1.0); // los faros encendidos
}
`

export const DESERT: Scene3D = {
  id: "desierto",
  name: "desierto",
  label: "el desierto",
  blurb: "espacio 10 · tres pirámides en las dunas; de día el sol quema, de noche no caben más estrellas",
  en: { name: "desert", blurb: "space 10 · three pyramids in the dunes; a scorching sun by day, endless stars by night" },
  glsl: desert,
  avatars: true,
  exposure: 1.1,
  nightBoost: 0.9,
  saturation: 0.95,
  grade: 0,
  outdoor: true,
  // Se llega de espaldas a la puerta, mirando hacia la pirámide grande
  camera: {
    target: [0, 1.6, 0],
    yaw: 0,
    pitch: -0.05,
    frame: 1.4,
    clip: 1e4,
    pitchRange: [-1.2, 1.2],
    walk: { drift: 0, loop: 30, fov: 72, flash: 2, start: 6, roam: { center: [-12, -32], radius: 50, floor: desertFloor } },
    exitDoor: { at: [DOOR[0], duneH(DOOR[0], DOOR[1]) + 0.8, DOOR[1]], facing: [0, 0, -1] },
  },
}
