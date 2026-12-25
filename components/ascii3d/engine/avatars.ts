// Motor · avatares: las personas conectadas, dibujadas con formas dentro del mismo raymarch, así pasan
// al ASCII igual que el resto de la escena (luz, trazos, sombras, niebla).
//
// La figura sigue a Galatea (public/models): proporciones de anime, cabeza grande, piernas largas,
// vestido acampanado con mangas abullonadas, descalza. La complexión (de fina a ancha) ensancha hombros
// y cuello, angosta la cadera y endereza las mangas. Encima, lo fantástico que cada quien elige en el creador:
// pelo, ropa (vestido, túnica, pantalón; el espectro flota y se deshace en bruma), alas de plumas, de
// murciélago o de luz, aureola, cuernos, cola y colores. Los ojos y la aureola brillan a través de la niebla.
//
// Una escena los admite con withAvatars(), que le suma este GLSL. Los avatares NO van en el map() de
// la escena: el compilador copia map() en cada lugar que consulta el mundo (rayo, normales, sombras,
// rincones, esquinas) y con la figura adentro el shader tardaba 10 veces más en compilar (29 s la
// escalera). Por eso el raymarch (shader.ts) los traza aparte, después del mundo y solo hasta donde el
// mundo chocó (avatarsTrace, que también saca la normal), su luz sin sombras (avatarShade), los
// ojos (avatarAura) y la sombra y el aura en el piso (avatarGround). Las figuras llegan cada cuadro
// por uniforms y una imagen chica de datos (uploadAvatars); un programa sin avatares los ignora.
//
// Usa del mundo (world.ts) uSunDir, uLightCol, uLight, uSkyHor y uSkyTop: así un avatar se lee
// también afuera, de día o de noche, aunque la escena no tenga luces dinámicas. Una escena con su
// propio sol fijo (la cresta) define AV_SUN con su dirección, y los avatares se iluminan con ese.

import { AVATAR_HEAD } from "./avatarHead"
import type { V3 } from "./camera"
import type { Program } from "./shader"

export const MAX_AVATARS = 40 // igual que ROOM_MAX en server/rooms/index.js: todos los de la sala se ven
export const STRIDE = 5.5 // radianes de paso por metro caminado (el balanceo de piernas y brazos)

// --- Cómo se ve alguien: cada campo es el número de una opción ---
export type Look = {
  body: number
  hair: number
  dress: number
  wings: number
  crown: number
  tail: number
  skin: number
  cloth: number
  hairColor: number
  glow: number
  hand?: number // lo que lleva en la mano (0 nada, 1 hallaca, 2 vela, 3 coco, 4 farol, 5 porro, 6 cerveza, 7 caja de regalo): la caja es un regalo del inmail, la hallaca se hace en la navidad, la cerveza se saca de la cava del bodegón, lo demás se encuentra en su sala
  mark?: number // una marca pintada en la cara (LOOK_EXTRAS.mark)
  eyes?: number // el color de los ojos: 0 el del brillo, después TINTS y al final las parejas de dos colores
  neck?: number // en el cuello: gargantilla, cadena o collar de púas
  legs?: number // en las piernas: malla o medias
  streak?: number // mechas de otro color en el pelo: 0 sin mechas, después TINTS
  beard?: number // la barba (pintada; la larga suma un mechón bajo la barbilla)
  blush?: number // 1 con rubor
  gaze?: number // la mirada: 0 redonda (ojos grandes), 1 afilada (rasgados, cejas rectas y gruesas)
  face?: number // en la cara (0 nada, 1 máscara de hockey con hojas pintadas, 2 la máscara y matas de hojas en los hombros, 3 máscara de conejo, 4 lentes plateados, 5 lentes amarillos)
}

export const LOOK_PARTS = {
  body: ["delgada", "esbelta", "promedio", "fuerte", "robusta"], // la complexión: las medidas crecen de delgada a robusta; fuerte y robusta suman su forma
  hair: ["largo", "corto", "moño", "velo", "coletas", "melena", "rizos", "afro", "trenzas", "rapado", "degradado", "hacia atrás", "puntas", "cresta", "calvo", "largo atrás", "cola baja", "rastas"],
  dress: ["vestido", "túnica", "espectro", "pantalón", "falda", "túnica 革命", "falda de cuadros", "short"], // la túnica 革命 es el regalo del inmail (inmailData.ts)
  wings: ["sin alas", "plumas", "dragón", "de luz", "hada", "espinas", "capa", "bufanda", "serafín"],
  crown: ["nada", "aureola", "cuernos", "caído", "cuernos finos", "orejas de elfo", "gorro navideño", "astas de reno", "sombrero vueltiao", "corona"], // el sombrero y la corona son regalos del inmail
  tail: ["sin cola", "cola"],
  hand: ["nada", "hallaca", "vela", "coco", "farol", "porro", "cerveza", "caja de regalo"], // la caja es el regalo del inmail de la navidad
  face: ["nada", "máscara", "máscara y hojas", "conejo", "lentes", "lentes amarillos"], // el conejo y los lentes son regalos del inmail
} as const

type Swatch = { name: string; rgb: V3 }
// Los colores de los ojos y de las mechas (en esas listas el 0 es "del brillo" o "sin mechas")
export const TINTS: Swatch[] = [
  { name: "gris", rgb: [0.62, 0.66, 0.72] },
  { name: "azul", rgb: [0.2, 0.6, 1.0] },
  { name: "verde", rgb: [0.3, 0.85, 0.45] },
  { name: "ámbar", rgb: [1.0, 0.7, 0.2] },
  { name: "violeta", rgb: [0.65, 0.35, 1.0] },
  { name: "rosa", rgb: [1.0, 0.4, 0.7] },
  { name: "rojo", rgb: [0.95, 0.15, 0.15] },
  { name: "negro", rgb: [0.1, 0.09, 0.12] },
  { name: "blanco", rgb: [0.95, 0.95, 1.0] },
]
// Atributos que no son piezas de equipo, tomados de los modelos (public/models): van pintados, sin figura
// propia, y se eligen dentro de la pestaña de la cara, la ropa o el cabello
export const LOOK_EXTRAS = {
  mark: ["sin marcas", "lunares", "lágrima", "corazón roto", "salpicadura", "puntos bajo los ojos", "pecas", "cicatriz"],
  beard: ["sin barba", "bigote", "candado", "barba corta", "barba larga", "patillas", "sombra"],
  blush: ["sin rubor", "con rubor"],
  gaze: ["mirada redonda", "mirada afilada"],
  eyes: ["del brillo", ...TINTS.map((t) => t.name), "gris y azul", "rosa y verde", "ámbar y violeta", "rojo y azul"],
  neck: ["nada", "gargantilla", "cadena", "collar de púas"],
  legs: ["nada", "malla", "medias largas", "medias rayadas", "medias cortas", "malla entera"],
  streak: ["sin mechas", ...TINTS.map((t) => t.name)],
}
// Los ojos de dos colores (como Giorgy Armani): qué tinte lleva cada uno (1 = el primero de TINTS)
const EYE_PAIRS: Record<number, [number, number]> = { 10: [1, 2], 11: [6, 3], 12: [4, 5], 13: [7, 2] }
export const LOOK_COLORS: Record<"skin" | "cloth" | "hairColor" | "glow", Swatch[]> = {
  skin: [
    { name: "porcelana", rgb: [1.0, 0.86, 0.8] },
    { name: "canela", rgb: [0.78, 0.55, 0.4] },
    { name: "ceniza", rgb: [0.62, 0.64, 0.72] },
    { name: "carmín", rgb: [0.85, 0.25, 0.22] },
    { name: "espectral", rgb: [0.6, 0.82, 1.0] },
    { name: "durazno", rgb: [0.96, 0.76, 0.62] },
    { name: "oliva", rgb: [0.72, 0.62, 0.45] },
    { name: "morena", rgb: [0.55, 0.36, 0.26] },
    { name: "ébano", rgb: [0.36, 0.24, 0.2] },
    { name: "lavanda", rgb: [0.78, 0.7, 0.95] },
    { name: "menta", rgb: [0.62, 0.9, 0.75] },
  ],
  cloth: [
    { name: "perla", rgb: [0.95, 0.93, 1.0] },
    { name: "noche", rgb: [0.14, 0.11, 0.18] },
    { name: "sangre", rgb: [0.62, 0.06, 0.12] },
    { name: "lila", rgb: [0.72, 0.56, 0.96] },
    { name: "cielo", rgb: [0.55, 0.8, 1.0] },
    { name: "rosa", rgb: [1.0, 0.56, 0.8] },
    { name: "negro", rgb: [0.06, 0.06, 0.07] },
    { name: "gris", rgb: [0.5, 0.5, 0.55] },
    { name: "vino", rgb: [0.4, 0.08, 0.2] },
    { name: "naranja", rgb: [1.0, 0.5, 0.15] },
    { name: "amarillo", rgb: [1.0, 0.84, 0.1] },
    { name: "verde", rgb: [0.4, 1.0, 0.5] },
    { name: "turquesa", rgb: [0.1, 0.7, 0.68] },
    { name: "azul", rgb: [0.15, 0.25, 0.8] },
    { name: "caqui", rgb: [0.62, 0.55, 0.38] },
  ],
  hairColor: [
    { name: "plata", rgb: [0.86, 0.88, 0.96] },
    { name: "negro", rgb: [0.12, 0.1, 0.14] },
    { name: "oro", rgb: [1.0, 0.82, 0.45] },
    { name: "rojo", rgb: [0.82, 0.16, 0.16] },
    { name: "rosa", rgb: [1.0, 0.6, 0.85] },
    { name: "azul", rgb: [0.4, 0.6, 1.0] },
    { name: "castaño", rgb: [0.45, 0.29, 0.17] },
    { name: "violeta", rgb: [0.55, 0.2, 0.75] },
    { name: "verde", rgb: [0.25, 0.8, 0.35] },
    { name: "turquesa", rgb: [0.2, 0.8, 0.8] },
    { name: "naranja", rgb: [1.0, 0.5, 0.15] },
    { name: "ceniza", rgb: [0.5, 0.5, 0.55] },
    { name: "blanco", rgb: [1.0, 1.0, 1.0] },
  ],
  glow: [
    { name: "oro", rgb: [1.0, 0.85, 0.4] },
    { name: "blanco", rgb: [1.0, 1.0, 1.0] },
    { name: "rojo", rgb: [1.0, 0.18, 0.1] },
    { name: "celeste", rgb: [0.4, 0.85, 1.0] },
    { name: "violeta", rgb: [0.78, 0.42, 1.0] },
    { name: "verde", rgb: [0.4, 1.0, 0.6] },
    { name: "rosa", rgb: [1.0, 0.45, 0.75] },
    { name: "magenta", rgb: [1.0, 0.2, 0.8] },
    { name: "naranja", rgb: [1.0, 0.55, 0.15] },
    { name: "lima", rgb: [0.75, 1.0, 0.2] },
    { name: "turquesa", rgb: [0.2, 0.95, 0.85] },
    { name: "azul", rgb: [0.3, 0.45, 1.0] },
  ],
}

// Cuántas opciones tiene cada campo (el servidor repite estos números en server/rooms/index.js)
export const LOOK_LIMITS: Record<keyof Look, number> = {
  body: LOOK_PARTS.body.length,
  hair: LOOK_PARTS.hair.length,
  dress: LOOK_PARTS.dress.length,
  wings: LOOK_PARTS.wings.length,
  crown: LOOK_PARTS.crown.length,
  tail: LOOK_PARTS.tail.length,
  hand: LOOK_PARTS.hand.length,
  face: LOOK_PARTS.face.length,
  skin: LOOK_COLORS.skin.length,
  cloth: LOOK_COLORS.cloth.length,
  hairColor: LOOK_COLORS.hairColor.length,
  glow: LOOK_COLORS.glow.length,
  mark: LOOK_EXTRAS.mark.length,
  eyes: LOOK_EXTRAS.eyes.length,
  neck: LOOK_EXTRAS.neck.length,
  legs: LOOK_EXTRAS.legs.length,
  streak: LOOK_EXTRAS.streak.length,
  beard: LOOK_EXTRAS.beard.length,
  blush: LOOK_EXTRAS.blush.length,
  gaze: LOOK_EXTRAS.gaze.length,
}
// Los que un avatar de antes no trae (valen 0)
const EXTRA: (keyof Look)[] = ["mark", "eyes", "neck", "legs", "streak", "beard", "blush", "gaze"]
const KEYS = Object.keys(LOOK_LIMITS) as (keyof Look)[]

// Puntos de partida del creador. El cuerpo no lo cambian (lo conserva el creador)
export const LOOK_PRESETS: { name: string; look: Look }[] = [
  {
    name: "ángel",
    look: { body: 0, hair: 0, dress: 0, wings: 1, crown: 1, tail: 0, skin: 0, cloth: 0, hairColor: 0, glow: 0 },
  },
  {
    name: "demonio",
    look: {
      body: 0,
      hair: 4,
      dress: 4,
      wings: 2,
      crown: 4,
      tail: 1,
      skin: 0,
      cloth: 1,
      hairColor: 1,
      glow: 2,
    }, // coletas, falda y cuernos finos
  },
  { name: "espectro", look: { body: 0, hair: 3, dress: 2, wings: 0, crown: 0, tail: 0, skin: 4, cloth: 4, hairColor: 0, glow: 3 } },
  {
    name: "urbano", // como Giorgy Armani: melena castaña, franela negra, pantalón oscuro y brillo verde
    look: { body: 0, hair: 5, dress: 3, wings: 0, crown: 0, tail: 0, skin: 0, cloth: 1, hairColor: 6, glow: 5 },
  },
  {
    name: "caído",
    look: { body: 0, hair: 0, dress: 0, wings: 3, crown: 3, tail: 0, skin: 2, cloth: 1, hairColor: 0, glow: 4 },
  },
]

// Un punto de partida con la complexión que ya se eligió
export const presetLook = (p: (typeof LOOK_PRESETS)[number], body: number): Look => ({ ...p.look, body })

// Cuánto baja la cabeza agachado (crouch) o sentado (sit), 0..1: el espectro, que flota, baja menos
// (lo mismo que drop en avatarSdf)
export const poseDrop = (look: Look | null | undefined, crouch: number, sit: number) =>
  look?.dress === 2 ? 0.2 * crouch + 0.42 * sit : 0.325 * crouch + 0.745 * sit

// Lo que llega de afuera (el navegador guardado, la red) no se cree: null si no es un Look válido
export const cleanLook = (v: unknown): Look | null => {
  if (!v || typeof v !== "object") return null
  const out = {} as Look
  for (const k of KEYS) {
    const x = (v as Record<string, unknown>)[k] ?? (k === "hand" || k === "face" || EXTRA.includes(k) ? 0 : undefined) // los avatares de antes no traen la mano, la cara ni los atributos
    if (!Number.isInteger(x) || (x as number) < 0 || (x as number) >= LOOK_LIMITS[k]) return null
    out[k] = x as number
  }
  return out
}

export const randomLook = (rand: () => number = Math.random): Look => {
  const out = {} as Look
  // Los regalos del inmail no salen al azar, y los atributos salen la mitad de las veces
  const gifts: Partial<Record<keyof Look, number[]>> = { dress: [5], face: [3, 4, 5], crown: [8, 9], hand: [7] }
  for (const k of KEYS) {
    const ok = Array.from({ length: LOOK_LIMITS[k] }, (_, i) => i).filter((i) => !gifts[k]?.includes(i))
    out[k] = EXTRA.includes(k) && rand() < 0.5 ? 0 : ok[Math.floor(rand() * ok.length)]
  }
  return out
}

// Para quien todavía no armó su avatar: uno al azar, pero siempre el mismo para el mismo nick
export const lookOf = (nick: string) => {
  let h = 2166136261
  for (const c of nick) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return randomLook(() => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) ^ Math.imul(h ^ (h >>> 13), 3266489917)
    return ((h >>> 0) % 10000) / 10000
  })
}

// Las partes en un solo número para el shader (avDigit lo desarma)
// Pelo, alas y cabeza con 4 bits (hasta 16 opciones), ropa, cuerpo y cara con 3, la cola 1. Siempre potencias
// de 2: dividir por ellas es exacto en cualquier GPU. El pelo pasó de 16: su quinto bit va arriba de todo
// (2^22), y con él el número sigue bajo 2^23 (avDigit le suma 0.5)
const lookCode = (l: Look) => (l.hair % 16) + 4194304 * (l.hair >> 4) + 16 * l.dress + 128 * l.wings + 2048 * l.crown + 32768 * l.tail + 65536 * l.body + 524288 * (l.face ?? 0)
// Lo demás va en un segundo número (avC, en w): la piel (su color lo da avSkin), la mano, la marca de la cara
// (3 bits), el cuello (2), las piernas (3), las mechas (4), la barba (3) y el rubor (1). Son 23 bits y no más:
// avDigit le suma 0.5, y de 2^23 para arriba un float ya no guarda medios
const lookCode2 = (l: Look) =>
  l.skin + 16 * (l.hand ?? 0) + 128 * (l.mark ?? 0) + 1024 * (l.neck ?? 0) + 4096 * (l.legs ?? 0) + 32768 * (l.streak ?? 0) + 524288 * (l.beard ?? 0) + 4194304 * (l.blush ?? 0)
// El tinte de cada ojo (0 = el del brillo)
const eyeTints = (l: Look): [number, number] => EYE_PAIRS[l.eyes ?? 0] ?? [l.eyes ?? 0, l.eyes ?? 0]
const glslVec = (c: V3) => `vec3(${c.map((x) => x.toFixed(3)).join(", ")})`
const glslSteps = (list: Swatch[], from: number) => list.map((sw, k) => `  c = mix(c, ${glslVec(sw.rgb)}, step(${k + from}.5, i));`).join("\n")

export type Avatar = {
  pos: V3 // los pies (en el piso, aunque flote)
  yaw: number // hacia dónde mira (0 = hacia -z, como la cámara)
  look: Look
  walk: number // 0 quieto, 1 caminando
  phase: number // el paso (radianes)
  seed: number // desfasa el vuelo, el aleteo y los pliegues entre avatares
  crouch?: number // 0 de pie, 1 agachado (suavizado)
  sit?: number // 0 de pie, 1 sentado en el piso (suavizado)
  emote?: number // el gesto: 3 saluda, 4 baila, 5 celebra (el último, aunque ya se esté apagando)
  emoteK?: number // cuánto del gesto (0..1, suavizado)
  shape?: number // en el espectrograma, transformado: 0 cubo, 1 esfera, 2 tetraedro (sin él, la figura de siempre)
}

// Lo que comparten el pase de los avatares y las escenas que los muestran: los uniforms de las figuras,
// leer el código de partes, cuánto flota y la sombra en el piso
const GLSL_AV_COMMON = /* glsl */ `
#define MAX_AV ${MAX_AVATARS}
#define AV_MAT 100.0
uniform int uAvN;
uniform vec4 uAvP[MAX_AV]; // xyz los pies, w hacia dónde mira
uniform vec4 uAvA[MAX_AV]; // x el paso, y cuánto camina, z las partes (lookCode), w semilla
uniform vec4 uAvS[MAX_AV]; // la esfera que lo envuelve: xyz el centro, w el radio (avSphere, en uploadAvatars)
// Lo demás va en una imagen de MAX_AV x 4 (una columna por avatar): seis arreglos de 40 no caben en los uniforms
// de un teléfono (hay 224 vec4 por programa). Como uniforms quedan los que se leen en cada paso del rayo;
// estos se leen una vez por píxel o ya encima de la figura
uniform sampler2D uAvData;
vec4 avRow(float i, float row) { return texture2D(uAvData, vec2((i + 0.5) / float(MAX_AV), (row + 0.5) / 4.0)); }
vec4 avC(float i) { return avRow(i, 0.0); } // rgb la ropa, w el segundo número de partes (lookCode2)
vec4 avH(float i) { return avRow(i, 1.0); } // rgb el pelo, w el tinte del ojo izquierdo (0 = el brillo) + 16 si la mirada es afilada
vec4 avG(float i) { return avRow(i, 2.0); } // rgb el brillo, w el tinte del ojo derecho
vec4 avB(float i) { return avRow(i, 3.0); } // x agachado, y sentado (0..1), z el gesto (3 saluda, 4 baila, 5 celebra), w cuánto
uniform vec4 uAvSun; // el sol fijo de la escena (xyz), si lo tiene (w = 1)
// Material: AV_MAT + número de avatar + parte / 20
// partes: 0 piel, 1 ropa, 2 pelo, 3 alas, 4 brillo (aureola, llamas), 5 cuernos y cola, 6 blanco, 7 rojo,
// 8 astas, 9 hoja, 10 el borde y las vetas encendidas de las alas, 11 sombrero vueltiao, 12 máscara de conejo, 13 oro (la corona), 14 cromo (los lentes)

// Un dígito del código de partes (con medio de margen: la división en la GPU no es exacta)
float gAvX = 0.0; // lookCode2 del avatar que avatarsMap está midiendo (avatarSdf lee de ahí lo que lleva en la mano)
vec3 avSkin(float i) {
  vec3 c = ${glslVec(LOOK_COLORS.skin[0].rgb)};
${glslSteps(LOOK_COLORS.skin.slice(1), 0)}
  return c;
}
// El tinte i de TINTS (ojos y mechas); con 0 queda el color que se le pasa
vec3 avTint(float i, vec3 c) {
${glslSteps(TINTS, 0)}
  return c;
}
float avDigit(float code, float base, float n) {
  float x = floor((code + 0.5) / base);
  return x - n * floor((x + 0.5) / n);
}
// Los kanjis 革 (k 0) y 命 (k 1) en 8x8: uv de 0 a 1, y hacia abajo. Cada fila es un byte, el bit alto a la izquierda
float avKanji(vec2 uv, float k) {
  if (uv.x < 0.0 || uv.x >= 1.0 || uv.y < 0.0 || uv.y >= 1.0) return 0.0;
  float r = floor(uv.y * 8.0);
  vec4 a = k < 0.5 ? vec4(66.0, 255.0, 66.0, 126.0) : vec4(24.0, 36.0, 195.0, 60.0);
  vec4 b = k < 0.5 ? vec4(90.0, 126.0, 255.0, 24.0) : vec4(238.0, 170.0, 234.0, 8.0);
  float row = r < 4.0 ? dot(a, vec4(equal(vec4(r), vec4(0.0, 1.0, 2.0, 3.0)))) : dot(b, vec4(equal(vec4(r - 4.0), vec4(0.0, 1.0, 2.0, 3.0))));
  return mod(floor(row / exp2(7.0 - floor(uv.x * 8.0))), 2.0);
}
float avHover(float dress, float seed) { return dress > 1.5 && dress < 2.5 ? 0.3 + 0.05 * sin(uTime * 1.7 + seed) : 0.0; }

// Dónde entra y sale el rayo de las esferas que envuelven a los avatares (t0, t1; t1 < t0 si no toca
// ninguna). El pase de los avatares guarda la distancia del choque dentro de ese tramo, y la escena
// la recupera con la misma cuenta
vec2 avRange(vec3 rd) {
  float t0 = 1e9;
  float t1 = -1.0;
  for (int i = 0; i < MAX_AV; i++) {
    if (i >= uAvN) break;
    vec3 oc = uRo - uAvS[i].xyz;
    float b = dot(oc, rd);
    float h = b * b - dot(oc, oc) + uAvS[i].w * uAvS[i].w;
    if (h < 0.0) continue;
    h = sqrt(h);
    t0 = min(t0, max(-b - h, 0.0));
    t1 = max(t1, -b + h);
  }
  return vec2(t0, t1);
}

// El piso debajo de cada avatar, en un solo recorrido: la sombra de contacto (menos si flota, que
// queda más lejos) y el aura de color (como en MU), un anillo del brillo que late suave. rgb: lo que
// suma el aura; w: cuánto oscurece la sombra. Los que quedan lejos de este punto se saltan enseguida.
// De paso deja en gAvLamp la luz que llevan los avatares (a la altura del pecho, unos 4 m de alcance): un
// charco alrededor de cada uno, que el shader solo suma donde está oscuro (GLSL_RAYMARCH)
float gAvLamp = 0.0;
vec4 avatarGround(vec3 p, vec3 n) {
  vec4 g = vec4(0.0, 0.0, 0.0, 1.0);
  gAvLamp = 0.0;
  for (int i = 0; i < MAX_AV; i++) {
    if (i >= uAvN) break;
    vec3 d = p - uAvP[i].xyz;
    vec3 l = vec3(0.0, 1.1, 0.0) - d;
    float l2 = dot(l, l);
    if (l2 < 16.0) {
      float win = 1.0 - l2 / 16.0;
      gAvLamp += 2.0 * win * win / (1.0 + 0.6 * l2) * clamp(0.35 + 0.65 * dot(n, l) * inversesqrt(max(l2, 1e-4)), 0.0, 1.0);
    }
    float r2 = dot(d.xz, d.xz);
    if (r2 > 0.81 || abs(d.y) > 0.4) continue;
    float rr = sqrt(r2);
    float lift = avHover(avDigit(uAvA[i].z, 16.0, 8.0), uAvA[i].w);
    float shade = (1.0 - smoothstep(0.08, 0.42 + lift * 0.5, rr)) * (1.0 - smoothstep(0.0, 0.35, abs(d.y)));
    g.w *= 1.0 - shade * (0.55 - lift * 0.8);
    float x = (rr - 0.42) / 0.045;
    float k = exp(-x * x) * (0.75 + 0.25 * sin(uTime * 2.5 + uAvA[i].w)) + 0.25 * exp(-r2 / 0.06);
    g.rgb += avG(float(i)).rgb * k * 0.45 * (1.0 - smoothstep(0.05, 0.3, abs(d.y)));
  }
  return g;
}
`

// El pase de los avatares: un programa propio, el mismo para todas las salas. Se compila una sola vez
// por visita (tarda); cada sala solo lo mezcla con lo suyo (withAvatars), que compila casi gratis
const HV = AVATAR_HEAD
const glslF = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x))
const GLSL_AVATAR_CODE = /* glsl */ `
${GLSL_AV_COMMON}
// La cabeza y el cuello no se arman con formas: son la piel de un modelo de verdad (public/models, ver
// scripts/bake-avatar-head.mjs y avatarHead.ts), guardada como volumen de distancias en una imagen (las
// rebanadas en z, una al lado de la otra). p va en la figura quieta, en metros de verdad (sin avHead); solo
// se guarda la mitad x >= 0. Fuera del volumen: lo que falta para llegar a él más la distancia del borde
uniform sampler2D uAvHead;
float avHeadVol(vec3 p) {
  vec3 g = (vec3(abs(p.x), p.y, p.z) - vec3(${HV.min.map(glslF).join(", ")})) / ${glslF(HV.step)};
  vec3 c = clamp(g, vec3(0.0), vec3(${glslF(HV.nx - 1)}, ${glslF(HV.ny - 1)}, ${glslF(HV.nz - 1)}));
  float z0 = floor(min(c.z, ${glslF(HV.nz - 2)}));
  vec2 tile = vec2(${glslF(HV.nx)}, ${glslF(HV.ny)});
  vec2 size = tile * vec2(${glslF(HV.cols)}, ${glslF(Math.ceil(HV.nz / HV.cols))});
  vec2 a0 = (vec2(mod(z0, ${glslF(HV.cols)}), floor(z0 / ${glslF(HV.cols)})) * tile + c.xy + 0.5) / size;
  vec2 a1 = (vec2(mod(z0 + 1.0, ${glslF(HV.cols)}), floor((z0 + 1.0) / ${glslF(HV.cols)})) * tile + c.xy + 0.5) / size;
  float d = mix(texture2D(uAvHead, a0).r, texture2D(uAvHead, a1).r, c.z - z0);
  return (d * 2.0 - 1.0) * ${glslF(HV.range)} + length(g - c) * ${glslF(HV.step)};
}
float avSmin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
// Cono truncado centrado en y = 0, de alto 2h, radio r1 abajo y r2 arriba
float avCone(vec3 p, float h, float r1, float r2) {
  vec2 q = vec2(length(p.xz), p.y);
  vec2 k1 = vec2(r2, h);
  vec2 k2 = vec2(r2 - r1, 2.0 * h);
  vec2 ca = vec2(q.x - min(q.x, q.y < 0.0 ? r1 : r2), abs(q.y) - h);
  vec2 cb = q - k1 + k2 * clamp(dot(k1 - q, k2) / dot(k2, k2), 0.0, 1.0);
  float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}
// Cápsula que se afina: radio r1 en a, r2 en b (aproximada; la exacta tiene muchas ramas y se
// copia en cada uso: el shader compilaba bastante más lento)
float avTaper(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(r1, r2, h);
}
// Distancia a un triángulo (la tela de las alas de murciélago)
float avTri(vec3 p, vec3 a, vec3 b, vec3 c) {
  vec3 ba = b - a; vec3 pa = p - a;
  vec3 cb = c - b; vec3 pb = p - b;
  vec3 ac = a - c; vec3 pc = p - c;
  vec3 nor = cross(ba, ac);
  float inside = sign(dot(cross(ba, nor), pa)) + sign(dot(cross(cb, nor), pb)) + sign(dot(cross(ac, nor), pc));
  if (inside < 2.0) {
    vec3 e1 = ba * clamp(dot(ba, pa) / dot(ba, ba), 0.0, 1.0) - pa;
    vec3 e2 = cb * clamp(dot(cb, pb) / dot(cb, cb), 0.0, 1.0) - pb;
    vec3 e3 = ac * clamp(dot(ac, pc) / dot(ac, ac), 0.0, 1.0) - pc;
    return sqrt(min(min(dot(e1, e1), dot(e2, e2)), dot(e3, e3)));
  }
  return sqrt(dot(nor, pa) * dot(nor, pa) / dot(nor, nor));
}
void avU(inout vec2 r, float d, float part) { if (d < r.x) r = vec2(d, part); }

// 1 si la opción v es k (las opciones son enteros). Las partes se eligen con números y no con ramas:
// cada pieza se escribe una sola vez y la que no va se manda lejos (+10). Con ramas el shader
// compilaba cada variante por separado y la niebla tardaba 11 s en compilar.
float avIs(float v, float k) { return 1.0 - step(0.5, abs(v - k)); }
// Cuánto sube el cuerpo con el gesto: bailando rebota al ritmo, celebrando salta (lo usan la figura y los ojos)
float avBeat(float seed) { return uTime * 7.0 + seed; }
// Quieto y sin gesto no queda como estatua: respira (los hombros suben y bajan) y mira a su alrededor
// despacio, girando la cabeza (en radianes; lo usan la figura y los ojos)
float avIdle(vec4 a, vec4 b) { return (1.0 - min(a.y, 1.0)) * (1.0 - b.w); }
float avGlance(vec4 a, vec4 b) { return avIdle(a, b) * 0.5 * sin(1.6 * sin(uTime * 0.21 + a.w * 5.0)); }
float avLift(vec4 a, vec4 b) {
  return b.w * (avIs(b.z, 4.0) * 0.05 * abs(sin(avBeat(a.w))) + avIs(b.z, 5.0) * 0.12 * max(sin(uTime * 5.0 + a.w), 0.0));
}

// La pose: de un punto alrededor del avatar (pies en el origen, el frente hacia -z) al mismo punto en la
// figura quieta. Flotar, el salto del paso, agacharse o sentarse, inclinarse, mecerse, el torso que gira,
// respirar y la cabeza que mira. La usan la figura y la cara pintada (avatarShade); los ojos, avUnpose:
// con una sola cuenta la cara no se despega de la cabeza al caminar o bailar
// La cabeza es más grande que en la vida y la cara casi tan ancha como alta, como en los modelos
// (public/models: unas 6,8 cabezas de alto y no 7,5): del cuello para arriba todo se mide encogido hacia la
// barbilla (avHead), así el pelo, la cara pintada y lo que va en la cabeza crecen juntos sin tocar ninguna medida
const vec3 AV_HEAD = vec3(1.25, 1.14, 1.18);
const vec3 AV_CHIN = vec3(0.0, 1.45, 0.0);
// El cuello es corto, como en los modelos (unos 6 cm de la barbilla a los hombros, no 12): la cabeza entera
// baja AV_DROP y el cuello se acorta en la franja donde entra la medida encogida
const vec3 AV_DROP = vec3(0.0, 0.03, 0.0);
vec3 avHead(vec3 q) { return mix(q, AV_CHIN + (q - AV_CHIN + AV_DROP) / AV_HEAD, clamp((q.y - 1.34) / 0.07, 0.0, 1.0)); }
// Los rasgos van bajos en la cara, con la frente grande (en los modelos los ojos quedan a un tercio de la
// barbilla, no a la mitad): lo que bajan los ojos pintados, su brillo, la boca, los lentes y la máscara
const float AV_FACE = 0.025;
vec3 avPose(vec3 q, vec4 a, vec4 b) {
  float dress = avDigit(a.z, 16.0, 8.0);
  float ghost = avIs(dress, 2.0); // el espectro no camina: flota
  float w = (1.0 - ghost) * min(a.y, 1.0);
  float run = (1.0 - ghost) * clamp(a.y - 1.0, 0.0, 1.0);
  // Agachado o sentado, todo lo de la cadera para arriba baja (el espectro se posa en su bruma)
  float drop = (1.0 - ghost) * (0.325 * b.x + 0.745 * b.y) + ghost * (0.2 * b.x + 0.42 * b.y);
  float dance = b.w * avIs(b.z, 4.0);
  float beat = avBeat(a.w);
  q.y -= avHover(dress, a.w) + abs(sin(a.x)) * (0.025 + 0.03 * run) * w - drop + avLift(a, b);
  q.x += dance * 0.03 * sin(beat);
  // Caminando: el cuerpo se inclina, la cadera se mece hacia la pierna que pisa y el torso gira al revés
  q.z += max(q.y - 0.8, 0.0) * (0.07 * w + 0.12 * run + 0.25 * b.x);
  q.x += sin(a.x) * 0.012 * w;
  float twist = (sin(a.x) * 0.12 * w + sin(beat) * 0.25 * dance) * smoothstep(0.85, 1.3, q.y);
  q.xz = vec2(q.x + q.z * twist, q.z - q.x * twist);
  q.y -= avIdle(a, b) * 0.008 * sin(uTime * 1.8 + a.w) * smoothstep(0.95, 1.35, q.y); // respira
  float glance = avGlance(a, b) * smoothstep(1.34, 1.42, q.y); // del cuello para arriba
  q.xz = mat2(cos(glance), -sin(glance), sin(glance), cos(glance)) * q.xz;
  return q;
}
// Al revés, para un punto de la cabeza (ahí lo que depende de la altura ya pesa entero)
vec3 avUnpose(vec3 e, vec4 a, vec4 b) {
  float dress = avDigit(a.z, 16.0, 8.0);
  float ghost = avIs(dress, 2.0);
  float w = (1.0 - ghost) * min(a.y, 1.0);
  float run = (1.0 - ghost) * clamp(a.y - 1.0, 0.0, 1.0);
  float drop = (1.0 - ghost) * (0.325 * b.x + 0.745 * b.y) + ghost * (0.2 * b.x + 0.42 * b.y);
  float dance = b.w * avIs(b.z, 4.0);
  float beat = avBeat(a.w);
  float g = avGlance(a, b);
  e = AV_CHIN - AV_DROP + (e - AV_CHIN) * AV_HEAD;
  e.xz = mat2(cos(g), sin(g), -sin(g), cos(g)) * e.xz;
  e.y += avIdle(a, b) * 0.008 * sin(uTime * 1.8 + a.w);
  float tw = sin(a.x) * 0.12 * w + sin(beat) * 0.25 * dance;
  e.xz = vec2(e.x - e.z * tw, e.z + e.x * tw) / (1.0 + tw * tw);
  e.x -= sin(a.x) * 0.012 * w;
  e.z -= max(e.y - 0.8, 0.0) * (0.07 * w + 0.12 * run + 0.25 * b.x);
  e.x -= dance * 0.03 * sin(beat);
  e.y += avHover(dress, a.w) + abs(sin(a.x)) * (0.025 + 0.03 * run) * w - drop + avLift(a, b);
  return e;
}

// La figura en su lugar: pies en el origen, el frente hacia -z. Devuelve distancia y parte.
// Mezcla los modelos (public/models: cara anime, cintura fina, piernas largas, pelo en dos tonos, ropa
// de calle o vestido) con lo épico de MU: alas grandes en dos capas con el borde encendido, hombreras
// de armadura y detalles que brillan en color puro a través de la niebla
vec2 avatarSdf(vec3 q, vec4 a, vec4 b) {
  float code = a.z;
  float hair = avDigit(code, 1.0, 16.0) + 16.0 * avDigit(code, 4194304.0, 2.0);
  float dress = avDigit(code, 16.0, 8.0);
  float wings = avDigit(code, 128.0, 16.0);
  float crown = avDigit(code, 2048.0, 16.0);
  float tail = avDigit(code, 32768.0, 2.0);
  float bi = avDigit(code, 65536.0, 8.0);
  float body = bi / 4.0; // la complexión, de flaca (0) a gorda (1): las medidas se mezclan con ella
  float strong = avIs(bi, 3.0); // fuerte: espalda y brazos anchos, cintura angosta
  float fat = avIs(bi, 4.0); // gorda: barriga, cadera y extremidades gruesas
  float bulk = 0.022 * strong + 0.018 * fat; // lo que engordan brazos y piernas
  float item = avDigit(gAvX, 16.0, 8.0); // lo que lleva en la mano derecha (ver LOOK_PARTS.hand)
  float face = avDigit(code, 524288.0, 8.0); // la máscara (y las hojas en los hombros)
  float ghost = avIs(dress, 2.0); // el espectro no camina: flota y se deshace en bruma
  float shorts = avIs(dress, 7.0);
  float pants = avIs(dress, 3.0) + shorts;
  float skirt = avIs(dress, 4.0) + avIs(dress, 6.0); // la de cuadros tiene el corte de la falda (los cuadros se pintan)
  float street = pants + skirt; // franela arriba
  float gown = 1.0 - street; // vestido, túnica o espectro
  float armor = avIs(dress, 1.0); // hombreras: solo la túnica (la ropa de calle va sin armadura)
  // a.y: 0 quieto, 1 caminando, 2 corriendo; b: agachado, sentado
  float still = 1.0 - ghost;
  float w = still * min(a.y, 1.0);
  float run = still * clamp(a.y - 1.0, 0.0, 1.0);
  float crouch = b.x;
  float sit = b.y;
  // Agachado o sentado, todo lo de la cadera para arriba baja (las piernas se doblan abajo). El espectro
  // no tiene piernas: baja hasta posarse en el piso y su bruma se abre alrededor, como sentado en ella
  float drop = still * (0.325 * crouch + 0.745 * sit) + ghost * (0.2 * crouch + 0.42 * sit);
  // El gesto (b.z, con b.w de peso): saluda con un brazo, baila meciéndose o celebra saltando con los dos arriba.
  // El espectro también: no tiene piernas, pero sí brazos y cuerpo
  float wave = b.w * avIs(b.z, 3.0);
  float dance = b.w * avIs(b.z, 4.0);
  float cheer = b.w * avIs(b.z, 5.0);
  float beat = avBeat(a.w);
  q = avPose(q, a, b);
  vec3 qb = q; // sin la cabeza agrandada: para las alas, que salen de la espalda
  q = avHead(q);
  // Espejo: brazos, piernas, alas y cuernos se calculan de un solo lado (x > 0). Del lado izquierdo
  // el paso va al revés: la pierna que avanza de un lado es la que vuelve del otro
  float side = q.x < 0.0 ? 1.0 : -1.0;
  vec3 m = vec3(abs(q.x), q.y, q.z);
  float ms = sin(a.x) * w * side * (1.0 + 0.5 * run); // corriendo, la zancada es más larga
  float lift = max(cos(a.x) * side, 0.0) * w * (1.0 + 0.7 * run); // la pierna que avanza se levanta
  vec2 r = vec2(1e5, 0.0);

  // La envoltura: una cápsula alrededor del cuerpo, otra a lo largo de los pies y la cola.
  // Lejos de ella alcanza con esa distancia: la figura entera, que es lo caro, se calcula solo cerca.
  // Las alas tienen su propia envoltura y se calculan aparte
  float hull = sdCapsule(q, vec3(0.0, 0.25, -0.05), vec3(0.0, 1.62, 0.0), 0.36);
  hull = min(hull, sdCapsule(q, vec3(0.0, 0.14, -0.62), vec3(0.0, 0.14, 0.45), 0.25)); // los pies: corriendo van lejos, sentado van adelante
  hull = min(hull, length(q - vec3(0.06, 0.6, 0.36)) - 0.24 + (1.0 - tail) * 10.0);
  hull = min(hull, sdCapsule(q, vec3(0.0, 0.5, 0.0), vec3(0.0, 2.3, 0.0), 0.5) + (1.0 - avIs(item, 5.0)) * 10.0); // el humo del porro sube alto
  if (hull > 0.1) r = vec2(hull, 0.0);
  else {
    // La cabeza y el cuello: la piel del modelo, tal cual (avHeadVol). Va en metros de verdad, por eso se
    // mide con qb (antes de avHead); el pelo, la cara pintada y lo que va en la cabeza siguen en la medida
    // encogida, y AV_DROP los deja a la altura de los ojos y la boca del modelo
    float skin = avHeadVol(vec3(qb.x / (1.0 + 0.1 * fat), qb.y, qb.z));
    skin = avSmin(skin, sdCapsule(q, vec3(0.0, 1.36, 0.005), vec3(0.0, 1.48, 0.01), mix(0.026, 0.042, body) + 0.012 * (strong + fat)), 0.02);

    // Torso: pecho, cintura y cadera. La cadera va alta, como en los modelos (medida sobre character.vrm: la
    // cadera a 0,95 y la pierna sale de 0,905, no de 0,88): piernas más largas y torso más corto
    float torso = sdEllipsoid(q - vec3(0.0, 1.26, 0.0), vec3(mix(0.105, 0.17, body) + 0.045 * strong, 0.11 + 0.015 * strong, mix(0.075, 0.105, body) + 0.025 * strong));
    torso = avSmin(torso, sdEllipsoid(q - vec3(0.0, 1.115, 0.005), vec3(mix(0.078, 0.145, body) - 0.02 * strong, 0.1, mix(0.062, 0.095, body))), 0.06);
    torso = avSmin(torso, sdEllipsoid(q - vec3(0.0, 0.955, 0.01), vec3(mix(0.122, 0.155, body) + 0.04 * fat - 0.015 * strong, 0.09, mix(0.085, 0.1, body) + 0.03 * fat)), 0.06);
    torso = avSmin(torso, sdEllipsoid(q - vec3(0.0, 1.075, -0.05), vec3(0.18, 0.18, 0.18)) + (1.0 - fat) * 10.0, 0.06); // la barriga
    torso = avSmin(torso, length(m - vec3(0.048, 1.245, -0.045)) - 0.052 * (1.0 - body), 0.03);
    // Los hombros caen en pendiente desde el cuello (el trapecio): sin esto el cuello salía de una línea recta
    torso = avSmin(torso, avTaper(m, vec3(0.02, 1.4, 0.008), vec3(mix(0.13, 0.185, body) + 0.04 * strong, 1.335, 0.0), 0.026, 0.034), 0.03);

    // Brazos finos: hombro, codo, muñeca y mano; se mecen al caminar, corriendo el codo se dobla más
    vec3 sh = vec3(mix(0.13, 0.185, body) + 0.04 * strong + 0.01 * fat, 1.33, 0.0);
    // (con pantalón cuelgan pegados al cuerpo; con falda o vestido van abiertos para no atravesar la tela)
    vec3 elb = vec3(mix(0.175, 0.235, body) + 0.04 * strong + 0.08 * fat + 0.04 * ghost - 0.012 * pants, 1.08, 0.07 * ms);
    vec3 wr = vec3(mix(0.195, 0.255, body) + 0.04 * strong + 0.08 * fat + 0.07 * ghost - 0.027 * pants, 0.85 + 0.07 * ghost + 0.04 * w + 0.13 * run, 0.16 * ms - 0.05 * w - 0.07 * run);
    // Agachado, las manos van a las rodillas; sentado, descansan sobre ellas
    elb = mix(mix(elb, vec3(0.18, 1.05, -0.08), crouch), vec3(0.18, 1.17, -0.12), sit);
    wr = mix(mix(wr, vec3(0.13, 0.84, -0.2), crouch), vec3(0.12, 1.1, -0.28), sit);
    // Gestos: saluda con el brazo derecho (x > 0) moviendo la mano; bailando los brazos suben y bajan
    // alternados; celebrando, los dos arriba en V
    float hand = wave * step(side, 0.0);
    elb = mix(elb, vec3(0.27, 1.42, 0.0), hand);
    wr = mix(wr, vec3(0.3 + 0.06 * sin(uTime * 9.0), 1.72, 0.02), hand);
    float pump = sin(beat + side * 1.57);
    elb = mix(elb, vec3(0.24, 1.22 + 0.06 * pump, -0.06), dance);
    wr = mix(wr, vec3(0.2, 1.4 + 0.18 * pump, -0.12), dance);
    elb = mix(elb, vec3(0.25, 1.5, 0.0), cheer);
    wr = mix(wr, vec3(0.32, 1.8, -0.02), cheer);
    // Con el porro, como quien fuma: el codo pegado y abajo, la mano a la altura del pecho (salvo en un gesto)
    float torch = avIs(item, 5.0) * step(side, 0.0) * (1.0 - clamp(wave + dance + cheer, 0.0, 1.0));
    elb = mix(elb, vec3(0.2, 1.06, -0.03), torch);
    wr = mix(wr, vec3(0.19, 1.28, -0.15), torch);
    // Con lo demás (hallaca, vela, coco, farol, cerveza) el codo se dobla y la mano lo lleva adelante, a la altura
    // de la cintura, sin mecerse al caminar: así se ve sostenido y no colgando del brazo estirado
    float carry = clamp(avIs(item, 1.0) + avIs(item, 2.0) + avIs(item, 3.0) + avIs(item, 4.0) + avIs(item, 6.0) + avIs(item, 7.0), 0.0, 1.0) * step(side, 0.0) * (1.0 - clamp(wave + dance + cheer, 0.0, 1.0));
    elb = mix(elb, vec3(0.2, 1.07, 0.02), carry);
    wr = mix(wr, vec3(0.19, 1.0, -0.2), carry);
    float arms = min(avTaper(m, sh, elb, mix(0.034, 0.05, body) + bulk, mix(0.026, 0.038, body) + bulk), avTaper(m, elb, wr, mix(0.025, 0.038, body) + bulk, mix(0.018, 0.026, body) + 0.5 * bulk));
    skin = min(skin, sdEllipsoid(m - wr - vec3(0.004, -0.045, 0.0), vec3(0.018, 0.045, 0.03)));
    // Lo que lleva en la mano derecha (x > 0). La hallaca: hoja verde amarrada en cruz con pabilo
    float rh = step(side, 0.0);
    // La caja de regalo es la misma figura con otras medidas (así casi no suma compilación): cúbica, roja, con
    // la cinta blanca más ancha y el lazo encima
    float gift = avIs(item, 7.0);
    float holdOff = (1.0 - (avIs(item, 1.0) + gift) * rh) * 10.0;
    vec3 hc = m - wr - mix(vec3(0.0, -0.03, -0.07), vec3(0.0, 0.05, -0.09), gift); // en la palma
    vec3 hs = mix(vec3(0.06, 0.035, 0.085), vec3(0.085), gift);
    float tie = mix(0.007, 0.02, gift);
    avU(r, sdBox(hc, hs) - 0.01 + holdOff, mix(9.0, 7.0, gift));
    avU(r, min(sdBox(hc, vec3(hs.x + 0.013, hs.y + 0.012, tie)), sdBox(hc, vec3(tie, hs.y + 0.012, hs.z + 0.013))) + holdOff, 6.0);
    avU(r, sdEllipsoid(vec3(abs(hc.x) - 0.045, hc.y - 0.12, hc.z), vec3(0.045, 0.03, 0.025)) + (1.0 - gift * rh) * 10.0, 6.0);
    // La vela del cementerio: roja (blanca se perdía contra la ropa clara), parada en el puño, con la llama
    // del color del brillo. Gruesa para que llene celdas del ASCII (fina no se veía)
    float vOff = (1.0 - avIs(item, 2.0) * rh) * 10.0;
    vec3 vc = m - wr - vec3(0.0, -0.03, -0.04);
    avU(r, sdCapsule(vc, vec3(0.0, -0.05, 0.0), vec3(0.0, 0.14, 0.0), 0.03) + vOff, 7.0);
    avU(r, sdEllipsoid(vc - vec3(0.0, 0.2, 0.0), vec3(0.022, 0.045, 0.022)) + vOff, 4.0);
    // El coco de la isla, apoyado en la palma
    avU(r, length(m - wr - vec3(0.0, -0.02, -0.08)) - 0.085 + (1.0 - avIs(item, 3.0) * rh) * 10.0, 8.0);
    // El farol de la orilla: colgando del puño por el asa, marco oscuro con ventanas y la luz adentro
    float fOff = (1.0 - avIs(item, 4.0) * rh) * 10.0;
    vec3 fc = m - wr - vec3(0.0, -0.17, -0.04);
    float frame = max(sdBox(fc, vec3(0.065, 0.085, 0.065)), -sdBox(fc, vec3(0.07, 0.06, 0.045)));
    frame = min(frame, sdCapsule(m, wr, wr + vec3(0.0, -0.085, -0.04), 0.01));
    avU(r, frame + fOff, 5.0);
    avU(r, length(fc) - 0.05 + fOff, 4.0);
    // La cerveza del bodegón: botella marrón parada en el puño, con la etiqueta clara y el cuello fino. Más
    // gruesa que una de verdad para que llene celdas del ASCII
    float bOff = (1.0 - avIs(item, 6.0) * rh) * 10.0;
    vec3 bc = m - wr - vec3(0.0, -0.03, -0.04);
    avU(r, sdCapsule(bc, vec3(0.0, -0.1, 0.0), vec3(0.0, 0.08, 0.0), 0.036) + bOff, 8.0);
    avU(r, sdCapsule(bc, vec3(0.0, 0.08, 0.0), vec3(0.0, 0.19, 0.0), 0.016) + bOff, 8.0);
    avU(r, sdCapsule(bc, vec3(0.0, -0.05, 0.0), vec3(0.0, 0.0, 0.0), 0.039) + bOff, 6.0); // la etiqueta
    // El porro, como un cigarrillo entre los dedos: acostado, apuntando adelante y un poco arriba, el filtro
    // en la mano y la brasa en la punta; el humo sube ondulando. Algo más grueso que uno de verdad para que
    // llene celdas del ASCII
    float pOff = (1.0 - avIs(item, 5.0) * rh) * 10.0;
    vec3 pbase = wr + vec3(0.0, -0.02, -0.02);
    vec3 ptop = wr + vec3(0.03, 0.03, -0.2);
    avU(r, avTaper(m, pbase, ptop, 0.016, 0.024) + pOff, 6.0);
    avU(r, avTaper(m, pbase, mix(pbase, ptop, 0.25), 0.017, 0.018) + pOff, 8.0); // el filtro
    avU(r, length(m - ptop) - 0.028 + pOff, 4.0); // la brasa
    vec3 sm = m - vec3(sin(m.y * 14.0 - uTime * 3.0 + a.w) * 0.05 * clamp((m.y - ptop.y) * 3.0, 0.0, 1.0), 0.0, 0.0);
    avU(r, avTaper(sm, ptop + vec3(0.0, 0.03, 0.0), ptop + vec3(0.0, 0.55, 0.04), 0.022, 0.006) * 0.6 + pOff, 6.0); // gris en avatarShade

    // Piernas largas: muslo, rodilla, pantorrilla y tobillo (el espectro no tiene). Medidas de los modelos:
    // la rodilla alta (canilla más larga que el muslo), el muslo fino y los pies más juntos que la cadera
    vec3 knee = vec3(mix(0.064, 0.095, body) + 0.025 * fat, 0.54 + 0.05 * lift, -0.11 * ms - 0.06 * lift);
    vec3 ank = vec3(mix(0.054, 0.082, body) + 0.01 * fat, 0.08 + 0.08 * lift, -0.2 * ms);
    // Agachado: rodillas adelante y talones bajo la cadera. Sentado en el piso: rodillas arriba y pies
    // adelante (las alturas son del piso; drop las lleva al cuerpo que bajó)
    knee = mix(mix(knee, vec3(0.09, 0.45 + drop, -0.22), crouch), vec3(0.11, 0.36 + drop, -0.3), sit);
    ank = mix(mix(ank, vec3(0.08, 0.08 + drop, -0.05), crouch), vec3(0.09, 0.07 + drop, -0.5), sit);
    float calf = avTaper(m, knee, ank, mix(0.041, 0.055, body) + bulk, mix(0.024, 0.032, body) + 0.5 * bulk);
    calf = avSmin(calf, sdEllipsoid(m - mix(knee, ank, 0.3) - vec3(0.0, 0.0, 0.012), vec3(0.04, 0.09, 0.043)), 0.03);
    float legs = avSmin(avTaper(m, vec3(mix(0.062, 0.09, body) + 0.035 * fat, 0.905, 0.0), knee, mix(0.057, 0.085, body) + 2.0 * bulk, mix(0.04, 0.052, body) + bulk), calf, 0.02) + ghost * 10.0;

    // Ropa arriba: el torso un poco más grande. Mangas: cortas (franela) o largas que se abren en el puño
    float cloth = max(torso - 0.012, 0.945 + 0.03 * street - q.y);
    cloth = avSmin(cloth, avTaper(m, sh - vec3(0.02 * street, 0.0, 0.0), mix(elb, mix(sh, elb, 0.55), street), mix(mix(0.05, 0.042, body), 0.05, street) + 0.015 * body + bulk, mix(0.036, 0.043, street) + 0.012 * body + bulk), 0.03);
    // (la manga corta sigue al brazo con 8 mm de holgura: corrida hacia el cuello, el hombro la atravesaba, más con mucho músculo)
    cloth = min(cloth, avTaper(m, sh, mix(sh, elb, 0.5), mix(0.034, 0.05, body) + bulk + 0.008, mix(0.03, 0.044, body) + bulk + 0.008) + gown * 10.0);
    cloth = min(cloth, avTaper(m, elb, wr + vec3(0.0, 0.035, 0.0), 0.034 + 0.012 * body + bulk, mix(0.056, 0.04, body) + bulk) + street * 10.0);
    cloth = avSmin(cloth, length(m - sh - vec3(0.01, -0.03, 0.0)) - 0.042 * (1.0 - body) + (1.0 - gown) * 10.0, 0.025); // hombros abullonados
    skin = min(skin, arms + gown * 10.0); // con franela los brazos van al aire

    // Abajo, un solo cono con el largo y el vuelo de cada ropa: vestido corto acampanado, túnica hasta
    // los pies, espectro que se afina y se mece como humo, falda plisada corta (el pantalón no lleva)
    float isDress = avIs(dress, 0.0);
    float isRobe = avIs(dress, 1.0) + avIs(dress, 5.0); // la túnica 革命 tiene el corte de la túnica, sin hombreras
    float cy = 0.845 * isDress + 0.5725 * isRobe + 0.6 * ghost + 0.885 * skirt + 0.8 * pants;
    float ch = 0.21 * isDress + 0.4825 * isRobe + 0.42 * ghost + 0.16 * skirt + 0.1 * pants;
    float r1 = 0.27 * isDress + 0.22 * isRobe + (0.04 + 0.16 * sit + 0.06 * crouch) * ghost + 0.2 * skirt + 0.1 * pants;
    float r2 = 0.1 + 0.03 * ghost + 0.005 * skirt;
    float reach = 0.905 - cy + ch; // el largo de la ropa, de la cadera al ruedo
    // Agachado o sentado el piso queda más arriba (drop): la ropa termina ahí en vez de atravesarlo. El
    // espectro no: su bruma ya baja con él y se abre
    float hem = mix(max(cy - ch, drop + 0.02), cy - ch, ghost);
    ch = 0.5 * (cy + ch - hem);
    cy = hem + ch;
    vec3 dq = q - vec3(sin(uTime * 2.0 + q.y * 5.0 + a.w) * 0.06 * clamp(1.0 - q.y, 0.0, 1.0) * ghost, cy, 0.0);
    float fold = sin(atan(q.z, q.x) * mix(9.0, 16.0, skirt) + uTime * mix(1.5, 0.4, skirt) + a.w) * mix(0.01, 0.008, skirt) * clamp((1.0 - q.y) * mix(2.0, 4.0, skirt), 0.0, 1.0);
    float cone = avCone(dq, ch, r1, r2) + fold + pants * 10.0;
    cloth = avSmin(cloth, cone * 0.9 + skirt * 10.0, 0.04);
    float dark = cone + (1.0 - skirt) * 10.0;
    // La tela cae sobre las piernas hasta donde llega la ropa (medido desde la cadera, así vale en cualquier
    // pose). El cono solo no alcanza: es más angosto que la cadera, y al caminar, agacharse o sentarse las
    // piernas se salen de él y quedaban al aire a través de la ropa
    float drape = max(legs - 0.03, length(m - vec3(0.07, 0.905, 0.0)) - reach);
    cloth = avSmin(cloth, drape + (skirt + pants) * 10.0, 0.04);
    dark = min(dark, drape + (1.0 - skirt) * 10.0);

    // Piernas: al aire con vestido o falda; pantalón ancho oscuro; con falda, medias largas oscuras
    skin = min(skin, legs + (pants - shorts) * 10.0);
    // (el short llega a medio muslo, medido desde la cadera: así vale en cualquier pose)
    dark = min(dark, max(legs - 0.02 - 0.012 * clamp(0.5 - q.y, 0.0, 0.5), mix(ank.y + 0.02 - q.y, length(m - vec3(0.07, 0.905, 0.0)) - 0.27, shorts)) + (1.0 - pants) * 10.0);
    dark = min(dark, max(torso - 0.01, q.y - 1.015) + (1.0 - pants) * 10.0);
    dark = min(dark, max(calf - 0.005, length(m - ank) - 0.36) + (1.0 - skirt) * 10.0);
    // Zapatos: deportivos blancos con pantalón, oscuros con falda, descalza con vestido
    float shoe = sdEllipsoid(m - ank - vec3(0.0, -0.045, -0.045), mix(vec3(0.028, 0.024, 0.065), vec3(0.042, 0.04, 0.095), pants) + skirt * vec3(0.006, 0.008, 0.015)) + ghost * 10.0;

    // Armadura (MU): hombreras oscuras con el borde encendido, y un cinturón de luz en la cintura
    vec3 pc = m - sh - vec3(0.02, 0.03, 0.0);
    float pauld = sdEllipsoid(pc, vec3(0.078, 0.048, 0.072) * (mix(1.0, 1.15, body) + 0.15 * strong)) + (1.0 - armor) * 10.0;
    float glow = length(vec2(length(pc.xz * vec2(0.93, 1.0)) - 0.07 * (mix(1.0, 1.15, body) + 0.15 * strong), pc.y + 0.012)) - 0.007 + (1.0 - armor) * 10.0;
    glow = min(glow, length(vec2(length(q.xz * vec2(1.0, 1.22)) - (mix(0.092, 0.15, body) + 0.05 * fat), q.y - 1.03)) - 0.008 + ghost * 10.0);

    // Pelo: casquete corrido hacia atrás (la cara queda al aire) con flequillo en puntas, como los
    // cuatro modelos; atrás, según el peinado
    float isLong = avIs(hair, 0.0);
    float isBun = avIs(hair, 2.0);
    float isVeil = avIs(hair, 3.0);
    float isTails = avIs(hair, 4.0);
    float isMane = avIs(hair, 5.0);
    float hd = sdEllipsoid(q - vec3(0.0, 1.6, 0.025), vec3(0.092, 0.108, 0.104)); // (del ancho de los cachetes, como en los modelos)
    float fringe = sdEllipsoid(q - vec3(0.0, 1.627, -0.055), vec3(0.088, 0.05, 0.05)); // (baja hasta casi las cejas: sobre la cabeza del modelo dejaba mucha frente)
    fringe += (0.5 + 0.5 * sin(q.x * 75.0)) * 0.012 * smoothstep(1.66, 1.6, q.y);
    // El flequillo cae en mechones en punta y entre ellos se ve la frente, como en los modelos (era una línea recta)
    fringe = max(fringe, (1.586 + 0.05 * abs(fract(q.x * 22.0 + 0.5) - 0.5) - q.y) * 0.6);
    hd = avSmin(hd, fringe * 0.8, 0.02);
    // Largo y lacio hasta la cintura (una lámina aplastada de adelante hacia atrás)
    vec3 bq = vec3(q.x, q.y, 0.075 + (q.z - 0.075) * 2.2);
    float back = avTaper(bq, vec3(0.0, 1.5, 0.075), vec3(0.0, 1.03, 0.075), 0.095, 0.07) * 0.45 + sin(q.x * 70.0) * 0.003 + (1.0 - isLong - avIs(hair, 15.0)) * 10.0;
    // Las puntas: el pelo termina en mechones en pico, como en los modelos (el corte va a media escala: el
    // zigzag es más empinado que una distancia de verdad)
    back = max(back, (1.0 + 0.2 * avIs(hair, 15.0) + 0.14 * abs(fract(q.x * 16.0) - 0.5) - q.y) * 0.4);
    // Corto (y la nuca de las coletas), moño
    back = min(back, sdEllipsoid(q - vec3(0.0, 1.51, 0.05), vec3(0.098, 0.083, 0.068)) + (1.0 - avIs(hair, 1.0) - isTails - avIs(hair, 8.0)) * 10.0);
    back = min(back, length(q - vec3(0.0, 1.73, 0.07)) - 0.06 + (1.0 - isBun) * 10.0);
    // Melena hasta los hombros, ondulada y en capas, que enmarca la cara (como Giorgy Armani)
    float mane = sdEllipsoid(q - vec3(0.0, 1.45, 0.035), vec3(0.114, 0.2, 0.1)); // con la cabeza grande (AV_HEAD), el ancho del pelo del modelo
    mane += sin(q.y * 45.0 + atan(q.z, q.x) * 6.0) * 0.006;
    mane = max(mane, min(-0.01 - q.z, 1.47 - q.y)); // bajo la barbilla va por detrás: adelante tapaba el cuello como una barba
    back = min(back, max(mane, (1.25 + 0.12 * abs(fract(atan(q.z, q.x) * 1.6) - 0.5) - q.y) * 0.5) + (1.0 - isMane) * 10.0);
    // Rizos con volumen hasta los hombros y afro redondo: bultos de rulos encima (la cara queda al aire)
    float isCurls = avIs(hair, 6.0);
    float isAfro = avIs(hair, 7.0);
    float isBraids = avIs(hair, 8.0);
    float bump = sin(q.x * 70.0) * sin(q.y * 70.0) * sin(q.z * 70.0) * 0.006;
    // (un hueco delante de la cara: sobre la cabeza del modelo, que va más atrás que la de elipses, la tapaban entera)
    float faceHole = sdEllipsoid(q - vec3(0.0, 1.5, -0.11), vec3(0.08, 0.125, 0.1));
    back = min(back, max(max(sdEllipsoid(q - vec3(0.0, 1.47, 0.04), vec3(0.145, 0.2, 0.115)) + bump, 1.3 - q.y), -faceHole) * 0.75 + (1.0 - isCurls) * 10.0);
    back = min(back, max(length(q - vec3(0.0, 1.655, 0.075)) - 0.165 + bump * 1.5, -faceHole) * 0.75 + (1.0 - isAfro) * 10.0);
    hd = avSmin(hd, back, 0.04);
    // Mechones adelante de los hombros (largo) y coletas onduladas a los costados (como Kardashian 666)
    hd = min(hd, avTaper(m, vec3(0.088, 1.58, -0.03), vec3(0.1, 1.22, -0.03), 0.026, 0.01) + (1.0 - isLong) * 10.0);
    hd = min(hd, avTaper(m - vec3(sin(m.y * 40.0) * 0.008, 0.0, 0.0), vec3(0.1, 1.56, 0.04), vec3(0.15 + sin(uTime * 2.0 + a.w) * 0.01, 1.3, 0.06), 0.04, 0.012) + (1.0 - isTails) * 10.0);
    // Trenzas: dos, adelante de los hombros, con los nudos marcados y un amarre en la punta
    float plait = avTaper(m, vec3(0.09, 1.55, -0.01), vec3(0.105, 1.12, -0.07), 0.03, 0.022) - 0.007 * abs(sin(m.y * 55.0));
    plait = min(plait, length(m - vec3(0.106, 1.1, -0.072)) - 0.026);
    hd = min(hd, plait * 0.9 + (1.0 - isBraids) * 10.0);
    // Rapado: solo un casquete pegado a la cabeza, sin flequillo, con la línea del pelo más baja atrás
    // (los planos de la línea del pelo, medidos sobre la cabeza del modelo: nace a 4 cm de las cejas, no a 3 de la coronilla)
    float shave = max(sdEllipsoid(q - vec3(0.0, 1.57, 0.005), vec3(0.1, 0.112, 0.105)), 1.555 - 0.7 * q.z - q.y);
    hd = mix(hd, shave, avIs(hair, 9.0));
    // Cortes cortos (pedido del 15/12: todos los peinados eran melenas). Degradado: los lados al ras y arriba
    // un copete corto peinado al frente
    hd = mix(hd, min(shave, (sdEllipsoid(q - vec3(0.0, 1.66, -0.005), vec3(0.074, 0.05, 0.1)) + sin(q.x * 80.0) * 0.003) * 0.8), avIs(hair, 10.0));
    // Hacia atrás: sin flequillo, la frente despejada y el pelo peinado hasta la nuca
    float slick = max(sdEllipsoid(q - vec3(0.0, 1.595, 0.03), vec3(0.097, 0.112, 0.112)) + sin(q.x * 70.0) * 0.003, 1.566 - 0.55 * q.z - q.y);
    float combed = avSmin(slick, sdEllipsoid(q - vec3(0.0, 1.51, 0.055), vec3(0.088, 0.07, 0.048)), 0.03);
    hd = mix(hd, combed * 0.8, avIs(hair, 11.0));
    // Puntas: el casquete con flequillo de siempre y mechones en pico hacia arriba y atrás
    vec3 sp = q - vec3(0.0, 1.6, 0.025);
    float spikes = (length(sp / vec3(0.1, 0.112, 0.108)) - 1.0) * 0.1 - 0.035 * max(sin(atan(sp.z, sp.x) * 5.0) * sin(sp.y * 38.0 + 1.0), 0.0) * smoothstep(1.57, 1.64, q.y);
    hd = mix(hd, min(hd, spikes * 0.5), avIs(hair, 12.0));
    // Cresta: al ras, y por el medio una cresta en picos de la frente a la nuca
    float crest = max(sdEllipsoid(q - vec3(0.0, 1.6, 0.03), vec3(0.016, 0.16 - 0.03 * abs(fract(q.z * 12.0) - 0.5), 0.14)), 1.6 - 0.6 * q.z - q.y);
    hd = mix(hd, min(shave, crest * 0.6), avIs(hair, 13.0));
    hd += avIs(hair, 14.0) * 10.0; // calvo
    // Largos sin flequillo (pedido del 15/12: los largos eran todos de corte femenino). Largo atrás: la frente
    // despejada y el pelo suelto por detrás de las orejas hasta los omóplatos
    hd = mix(hd, avSmin(combed, back, 0.04) * 0.8, avIs(hair, 15.0));
    // Cola baja: peinado hacia atrás y amarrado en la nuca; la cola se ensancha bajo el amarre y cae por la espalda
    float pony = min(avTaper(q, vec3(0.0, 1.5, 0.09), vec3(0.0, 1.42, 0.112), 0.02, 0.034), avTaper(q, vec3(0.0, 1.42, 0.112), vec3(0.0, 1.17, 0.118), 0.034, 0.008));
    hd = mix(hd, min(combed, pony) * 0.8, avIs(hair, 16.0));
    // Rastas: doce sogas con nudos alrededor del casquete, hasta el pecho; el plano corta las cuatro que caerían
    // sobre la cara (pasa justo entre dos sogas)
    vec2 rc = vec2(q.x, q.z - 0.03);
    float rk = 12.0 / 6.2832;
    float ang = atan(rc.y, rc.x) * rk;
    float rope = length(vec2(length(rc) - 0.103, (fract(ang) - 0.5) / rk * 0.103)) - 0.016 - 0.003 * sin(q.y * 90.0);
    rope = max(max(rope, -0.022 - q.z), max(q.y - 1.63, 1.27 + 0.05 * abs(sin(floor(ang) * 2.4)) - q.y));
    hd = mix(hd, min(combed, rope * 0.7), avIs(hair, 17.0));
    // Velo: tela de la ropa que cae de la cabeza a los hombros, abierta en la cara
    float veil = max(sdEllipsoid(q - vec3(0.0, 1.45, 0.03), vec3(0.2, 0.33, 0.2)), -sdEllipsoid(q - vec3(0.0, 1.5, -0.12), vec3(0.085, 0.14, 0.12)));
    cloth = min(cloth, max(veil, 1.1 - q.y) + (1.0 - isVeil) * 10.0);

    avU(r, skin, 0.0);
    // En las piernas (LOOK_EXTRAS.legs): malla, medias sobre la rodilla (lisas o rayadas) o cortas, medidas desde
    // el tobillo; la malla entera cubre también los brazos. Las partes 15 (malla) y 16 (rayas) se pintan en avatarShade
    float lg = avDigit(gAvX, 4096.0, 8.0);
    float net = avIs(lg, 1.0) + avIs(lg, 5.0);
    float sock = max(legs - 0.004, length(m - ank) - mix(0.5, 0.2, avIs(lg, 4.0)) - net) + step(lg, 0.5) * 10.0;
    avU(r, sock, 15.0 * net + 16.0 * avIs(lg, 3.0) + 5.0 * (avIs(lg, 2.0) + avIs(lg, 4.0)));
    avU(r, arms - 0.0015 + (1.0 - avIs(lg, 5.0)) * 10.0, 15.0);
    avU(r, cloth, 1.0);
    avU(r, hd, 2.0);
    // La barba larga: un mechón bajo la barbilla (lo demás de las barbas se pinta)
    avU(r, sdEllipsoid(q - vec3(0.0, 1.437, -0.06), vec3(0.036, 0.05, 0.028)) + (1.0 - avIs(avDigit(gAvX, 524288.0, 8.0), 4.0)) * 10.0, 2.0);
    avU(r, dark, 5.0);
    avU(r, pauld, 5.0);
    avU(r, shoe, 6.0 * pants + 5.0 * skirt);
    avU(r, glow, 4.0);
    // La máscara de hockey: una cáscara delante de la cara (las hojas, los ojos y los agujeros se pintan en
    // avatarShade). Con la 2, matas de hojas en los hombros
    float mask = max(abs(sdEllipsoid(q - vec3(0.0, 1.56, 0.0), vec3(0.11, 0.142, 0.126))) - 0.006, q.z + 0.02);
    avU(r, mask + (1.0 - avIs(face, 1.0) - avIs(face, 2.0)) * 10.0, 6.0);
    vec3 lc = m - sh - vec3(0.025, 0.035, 0.0);
    float la = atan(lc.z, lc.x) * 6.0;
    float lb = atan(lc.y, length(lc.xz)) * 5.0;
    avU(r, (length(lc) - 0.06 - 0.035 * pow(abs(sin(la) * sin(lb)), 2.0)) * 0.6 + (1.0 - avIs(face, 2.0)) * 10.0, 9.0);

    // Cabeza: cuernos (demonio, caído), cuernos finos en media luna (como Kardashian 666), orejas de
    // elfo (como Softwave) y aureola (ángel; rota si es caído)
    float isHorn = avIs(crown, 2.0) + avIs(crown, 3.0);
    float broken = avIs(crown, 3.0);
    vec3 b1 = vec3(0.13, 1.77, 0.04);
    avU(r, min(avTaper(m, vec3(0.06, 1.66, -0.01), b1, 0.026, 0.017), avTaper(m, b1, vec3(0.11, 1.86, 0.14), 0.017, 0.003)) + (1.0 - isHorn) * 10.0, 5.0);
    vec3 h1 = vec3(0.12, 1.69, 0.0);
    vec3 h2 = vec3(0.165, 1.75, 0.015);
    float fine = min(min(avTaper(m, vec3(0.055, 1.665, 0.0), h1, 0.013, 0.011), avTaper(m, h1, h2, 0.011, 0.008)), avTaper(m, h2, vec3(0.135, 1.79, 0.04), 0.008, 0.002));
    avU(r, fine + (1.0 - avIs(crown, 4.0)) * 10.0, 6.0);
    avU(r, avTaper(m, vec3(0.086, 1.55, 0.01), vec3(0.17, 1.625, 0.035), 0.022, 0.003) + (1.0 - avIs(crown, 5.0)) * 10.0, 0.0);
    vec3 hq = q - vec3(0.0, 1.8, 0.05);
    hq = vec3(hq.x, 0.94 * hq.y - 0.34 * hq.z, 0.34 * hq.y + 0.94 * hq.z); // inclinada hacia atrás
    float halo = length(vec2(length(hq.xz) - 0.12, hq.y)) - 0.011;
    halo = max(halo, mix(-1.0, -max(0.03 - hq.x, hq.z), broken)); // a la del caído le falta un pedazo
    avU(r, halo + (1.0 - avIs(crown, 1.0) - broken) * 10.0, 4.0);

    // Navidad: gorro rojo con borde y pompón blancos, astas de reno y bufanda roja de puntas blancas
    float santa = 1.0 - avIs(crown, 6.0);
    vec3 sq = q - vec3(0.0, 1.645, 0.01);
    avU(r, length(vec2(length(sq.xz) - 0.098, sq.y)) - 0.026 + santa * 10.0, 6.0);
    vec3 s1 = vec3(0.0, 1.87, 0.07);
    vec3 s2 = vec3(0.03, 1.8, 0.17);
    avU(r, min(avTaper(q, vec3(0.0, 1.66, 0.01), s1, 0.095, 0.025), avTaper(q, s1, s2, 0.025, 0.014)) + santa * 10.0, 7.0);
    avU(r, length(q - s2 - vec3(0.0, -0.01, 0.012)) - 0.032 + santa * 10.0, 6.0);
    vec3 n1 = vec3(0.12, 1.8, 0.03);
    float antler = min(avTaper(m, vec3(0.055, 1.64, 0.0), n1, 0.016, 0.01), avTaper(m, n1, vec3(0.1, 1.9, 0.05), 0.01, 0.004));
    antler = min(antler, avTaper(m, vec3(0.09, 1.72, 0.015), vec3(0.17, 1.77, -0.02), 0.01, 0.004));
    avU(r, antler + (1.0 - avIs(crown, 7.0)) * 10.0, 8.0);
    float scarfOff = (1.0 - avIs(wings, 7.0)) * 10.0;
    vec3 nq = q - vec3(0.0, 1.39, 0.005);
    avU(r, length(vec2(length(nq.xz * vec2(1.0, 1.1)) - 0.06, nq.y * 0.8)) - 0.03 + scarfOff, 7.0);
    vec3 e1 = vec3(0.045, 1.17, -0.11);
    avU(r, avTaper(q, vec3(0.035, 1.37, -0.07), e1, 0.028, 0.024) + scarfOff, 7.0);
    avU(r, avTaper(q, e1, e1 + vec3(0.002, -0.05, -0.003), 0.025, 0.025) + scarfOff, 6.0);

    // El sombrero vueltiao: copa redonda y ala ancha que cae un poco hacia el borde (las franjas, en avatarShade)
    vec3 vq = q - vec3(0.0, 1.69, 0.02);
    float vr = length(vq.xz);
    float vh = max(vr - 0.25, abs(vq.y + 0.18 * vr * vr) - 0.011) * 0.8;
    vh = min(vh, max(sdEllipsoid(vq, vec3(0.108, 0.12, 0.112)), -vq.y));
    avU(r, vh + (1.0 - avIs(crown, 8.0)) * 10.0, 11.0);
    // La corona: un aro de oro ladeado con 8 puntas, cada una rematada en una bolita (las piedras, en avatarShade)
    vec3 cq = q - vec3(0.0, 1.66, 0.01);
    cq.xy = mat2(0.978, 0.208, -0.208, 0.978) * cq.xy; // ladeada unos 12 grados
    float ca = atan(cq.z, cq.x) / 0.7854; // en octavos de vuelta: las puntas caen en los enteros (una al frente)
    float ctop = 0.035 + 0.085 * (1.0 - abs(fract(ca + 0.5) * 2.0 - 1.0));
    float crownD = max(abs(length(cq.xz) - 0.125) - 0.007, max(-cq.y, cq.y - ctop)) * 0.7;
    float tipA = floor(ca + 0.5) * 0.7854;
    crownD = min(crownD, length(cq - vec3(cos(tipA) * 0.125, 0.127, sin(tipA) * 0.125)) - 0.013);
    avU(r, crownD + (1.0 - avIs(crown, 9.0)) * 10.0, 13.0);
    // La máscara de conejo: toda la cabeza, con hocico y dos orejas largas y planas (ojos, nariz y dientes, en avatarShade)
    float rabbit = sdEllipsoid(q - vec3(0.0, 1.575, -0.005), vec3(0.118, 0.135, 0.122));
    rabbit = avSmin(rabbit, sdEllipsoid(q - vec3(0.0, 1.515, -0.1), vec3(0.068, 0.05, 0.05)), 0.03);
    rabbit = avSmin(rabbit, avTaper(vec3(m.x, m.y, m.z * 2.2), vec3(0.055, 1.66, 0.0), vec3(0.1, 1.93, 0.066), 0.028, 0.018) * 0.45, 0.02);
    avU(r, rabbit + (1.0 - avIs(face, 3.0)) * 10.0, 12.0);
    // Los lentes: dos micas ovaladas que se tocan en el puente, en una cáscara separada de la cara (así
    // tienen borde y sombra), y dos patillas finas hasta las orejas. Más grandes que en la vida: a menos de
    // dos letras de alto se leían como una franja. Las micas oscuras y el marco de cromo, en avatarShade
    vec2 gx = vec2(abs(q.x), q.y);
    float lensE = max((length((gx - vec2(0.045, 1.553 - AV_FACE)) / vec2(0.045, 0.03)) - 1.0) * 0.03, q.z + 0.03);
    float temple = max(max(abs(q.y - 1.562 + AV_FACE) - 0.008, -0.04 - q.z), q.z - 0.08);
    // (la cáscara, al ancho de la cabeza del modelo: con la de antes las patillas volaban a 4 cm de la sien)
    float glasses = max(abs(sdEllipsoid(q - vec3(0.0, 1.56, -0.004), vec3(0.1, 0.158, 0.112))) - 0.008, min(lensE, temple)) * 0.8;
    avU(r, glasses + (1.0 - avIs(face, 4.0) - avIs(face, 5.0)) * 10.0, 14.0); // plateados o amarillos

    // Cola de demonio con punta
    float sw = sin(uTime * 2.3 + a.w) * 0.08;
    vec3 t1 = vec3(sw, 0.58, 0.3);
    vec3 t2 = vec3(0.12 + sw, 0.42, 0.44);
    float tl = min(avTaper(q, vec3(0.0, 0.925, 0.09), t1, 0.022, 0.016), avTaper(q, t1, t2, 0.016, 0.01));
    tl = min(tl, sdEllipsoid(q - t2 - vec3(0.02, -0.04, 0.03), vec3(0.045, 0.055, 0.012)));
    avU(r, tl + (1.0 - tail) * 10.0, 5.0);
  }

  // Alas (al estilo de MU, más grandes que el cuerpo): dos hojas en un plano que sale de la espalda,
  // abierto en V y aleteando, con el borde y unas vetas encendidas. Cada tipo cambia la forma con
  // números (sin ramas): plumas largas y separadas, dragón (tela entre huesos), de luz (como las de
  // plumas, más grandes), hada (cuatro hojas finas y verticales) y espinas (púas largas hacia afuera).
  // La capa cae de los hombros
  q = qb;
  m = vec3(abs(q.x), q.y, q.z);
  if (wings > 0.5 && abs(wings - 7.0) > 0.5) { // la 7 (bufanda) no es un ala
    // Las alas y la capa: una cápsula grande en la espalda
    float wingHull = sdCapsule(q, vec3(0.0, 0.3, 0.25), vec3(0.0, 1.5, 0.25), 1.05);
    if (wingHull > 0.1) r.x = min(r.x, wingHull);
    else {
      float isSeraph = avIs(wings, 8.0);
      float isFeather = avIs(wings, 1.0) + isSeraph;
      float isDragon = avIs(wings, 2.0);
      float isLight = avIs(wings, 3.0);
      float isFairy = avIs(wings, 4.0);
      float isSpike = avIs(wings, 5.0);
      float isCape = avIs(wings, 6.0);
      float flap = sin(uTime * mix(2.2, 1.4, ghost) + a.w) * mix(0.12, 0.2, isFairy);
      // El serafín lleva tres pares de alas de plumas: el de siempre, uno alzado sobre la cabeza y otro caído
      // hacia las piernas (más chicos, girados en el plano del ala). Los demás, una sola vuelta
      for (int k = 0; k < 3; k++) {
      if (k >= uLoops || (k > 0 && isSeraph < 0.5)) break;
      float tk = k == 0 ? 0.0 : (k == 1 ? 0.7 : -0.95);
      vec3 o = m - vec3(0.05, 1.3 + 0.08 * tk, 0.11 + 0.015 * float(k));
      float ca = cos(0.4 + flap * (k == 1 ? -1.0 : 1.0));
      float sa = sin(0.4 + flap * (k == 1 ? -1.0 : 1.0));
      vec3 wl = vec3(o.x * ca + o.z * sa, o.y, o.z * ca - o.x * sa); // x a lo largo, y arriba, z el grosor
      wl.xy = vec2(wl.x * cos(tk) + wl.y * sin(tk), wl.y * cos(tk) - wl.x * sin(tk));
      float size = (1.12 + 0.12 * isLight - 0.08 * isFairy) * (k == 0 ? 1.0 - 0.18 * isSeraph : 0.7);
      vec2 uv = wl.xy / size;
      // Hoja de arriba barrida hacia arriba y afuera; la de abajo más corta y caída
      float t1 = 0.44 + 0.08 * isDragon + 0.5 * isFairy - 0.1 * isSpike;
      float t2 = 0.2 + 0.45 * isDragon + 0.7 * isFairy;
      vec2 u1 = uv - vec2(0.34 - 0.08 * isFairy, 0.22 + 0.06 * isFairy);
      u1 = vec2(u1.x * cos(t1) + u1.y * sin(t1), u1.y * cos(t1) - u1.x * sin(t1));
      vec2 u2 = uv - vec2(0.26 - 0.06 * isFairy, -0.12 - 0.06 * isFairy);
      u2 = vec2(u2.x * cos(t2) - u2.y * sin(t2), u2.y * cos(t2) + u2.x * sin(t2));
      vec2 k1 = vec2(0.46 - 0.08 * isFairy, 0.17 - 0.04 * isFairy + 0.03 * isDragon);
      vec2 k2 = vec2(0.3 - 0.04 * isFairy, 0.14 - 0.04 * isFairy + 0.02 * isDragon);
      float e1 = (length(u1 / k1) - 1.0) * k1.y;
      float e2 = (length(u2 / k2) - 1.0) * k2.y;
      // El borde: muescas hondas entre plumas, tela cóncava entre los dedos del dragón, púas afuera
      float ang = atan(uv.y + 0.1, uv.x);
      float teeth = abs(sin(ang * (11.0 - 6.0 * isDragon + 2.0 * isLight - 4.0 * isSpike)));
      float outer = smoothstep(0.15, 0.45, length(uv));
      float notch = (0.07 * (isFeather + isLight) + 0.06 * isDragon) * teeth;
      float spikes = 0.12 * isSpike * pow(1.0 - teeth, 6.0);
      float d2 = (min(e1, e2) + (notch - spikes) * outer) * size + isCape * 10.0;
      float th = mix(0.012, 0.007, isLight + isFairy);
      avU(r, max(d2, abs(wl.z) - th) * 0.8, 3.0);
      // Lo que brilla: el borde y unas vetas que salen de la raíz (los huesos del dragón)
      float rim = abs(d2 + 0.012) - 0.006;
      float vein = abs(sin(ang * (5.0 + 3.0 * isFeather))) * length(uv + vec2(0.0, 0.1)) - 0.005 - 0.004 * isDragon;
      rim = min(rim, max(vein, d2 + 0.02));
      // Parte propia (no la 4): encendido pero sin la marca de brillo, que lo pintaba en letras llenas de
      // color puro y tapaba las plumas
      avU(r, max(rim, abs(wl.z) - th - 0.002) * 0.8, 10.0);
      }

      // Capa: tela que cae de los hombros hasta las pantorrillas, se abre abajo y flamea al caminar
      float drape = clamp(1.36 - q.y, 0.0, 1.0);
      float zc = 0.13 + 0.06 * drape + sin(uTime * 2.0 + q.y * 4.0 + a.w) * 0.02 * drape * (1.0 + 2.0 * w);
      float hw = 0.15 + 0.13 * drape;
      float edge = max(abs(q.x) - hw, max(q.y - 1.38, 0.32 + drop - q.y));
      float cape = max(edge, abs(q.z - zc) - 0.012) * 0.8 + (1.0 - isCape) * 10.0;
      avU(r, cape, 1.0);
      avU(r, max(max(abs(edge) - 0.012, q.y - 1.37), abs(q.z - zc) - 0.016) * 0.8 + (1.0 - isCape) * 10.0, 4.0); // borde dorado
    }
  }
  return r;
}

// Un cubo, una esfera o un tetraedro, flotando un poco sobre los pies y girando
float avShape(vec3 q, float s) {
  q.y -= 0.35 + 0.04 * sin(uTime * 3.0);
  float a = uTime * 1.2;
  q.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * q.xz;
  if (s < 0.5) return sdBox(q, vec3(0.2)) - 0.03;
  if (s < 1.5) return length(q) - 0.25;
  return (max(max(-q.x - q.y - q.z, q.x + q.y - q.z), max(-q.x + q.y + q.z, q.x - q.y + q.z)) - 0.24) * 0.577;
}

vec2 avatarsMap(vec2 r, vec3 p) {
  for (int i = 0; i < MAX_AV; i++) {
    if (i >= uAvN) break;
    // Lejos (o detrás de algo más cerca): alcanza con la esfera que lo envuelve (alas y vuelo incluidos).
    // Es lo que más se repite del shader (cada avatar, en cada paso de cada rayo): solo una resta y un largo
    float bound = length(p - uAvS[i].xyz) - uAvS[i].w;
    if (bound > r.x) continue;
    if (bound > 0.3) { r = vec2(bound, AV_MAT + float(i)); continue; }
    vec4 P = uAvP[i];
    vec3 d = p - P.xyz;
    float c = cos(P.w);
    float s = sin(P.w);
    vec3 lq = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
    // Transformado en el espectrograma (gesto 7, 8 o 9): una forma que gira sobre sus pies, en vez de la figura
    gAvX = avC(float(i)).w;
    vec4 B = avB(float(i));
    vec2 k = B.z > 6.5 ? vec2(avShape(lq, B.z - 7.0), 0.0) : avatarSdf(lq, uAvA[i], B);
    if (k.x < r.x) r = vec2(k.x, AV_MAT + float(i) + k.y * 0.05);
  }
  return r;
}

// El rayo, solo contra los avatares: primero las esferas que los envuelven (casi siempre no toca
// ninguna y no cuesta nada), después unos pasos dentro de ese tramo. Al chocar, el mismo bucle da
// cuatro vueltas más para la normal: así la figura aparece una sola vez en el shader (cada copia
// sumaba unos 2,5 s de compilación). Devuelve la distancia (o -1), el material en am y la normal en an
// El contorno: si el rayo pasó rozando un avatar sin tocarlo (a menos de una celda), de qué avatar
// (material) era. main pinta esa celda del color de su brillo: así se despegan del fondo oscuro.
// No sirve para un halo más ancho: las alas y otras piezas miden su distancia muy de menos, y a unos
// píxeles ya pintaba una nube alrededor de todo el avatar (ese halo se hace en pantalla, en shader.ts)
float gAvRim = -1.0;
float gAvRimK = 1.0; // a cuántos píxeles pasó (0..1)
float avatarsTrace(vec3 rd, float tmax, float pxA, out float am, out vec3 an) {
  am = -1.0;
  gAvRim = -1.0;
  float rimBest = 1.0;
  an = vec3(0.0, 1.0, 0.0);
  vec2 range = avRange(rd);
  float t0 = range.x;
  float t1 = min(range.y, tmax);
  if (t1 <= t0) return -1.0;
  float t = t0;
  float hit = -1.0;
  float eps = 0.001;
  vec3 n = vec3(0.0);
  int k = -1; // -1 buscando; 0..3 la muestra de la normal que va
  for (int i = 0; i < 68; i++) {
    if (i >= uLoops) break;
    vec3 e = k == 0 ? vec3(1.0, -1.0, -1.0) : (k == 1 ? vec3(-1.0, -1.0, 1.0) : (k == 2 ? vec3(-1.0, 1.0, -1.0) : vec3(1.0)));
    vec2 h = avatarsMap(vec2(1e5, 0.0), uRo + rd * t + (k < 0 ? vec3(0.0) : e * eps));
    if (k < 0) {
      if (h.x < max(0.001, t * pxA * 0.35)) {
        hit = t;
        am = h.y;
        eps = max(0.001, t * pxA * 0.25);
        k = 0;
      } else {
        float cell = h.x / (t * pxA);
        if (cell < rimBest) {
          rimBest = cell;
          gAvRim = h.y;
        }
        t += h.x * 0.9;
        if (t > t1) break;
      }
    } else {
      n += e * h.x;
      k++;
      if (k > 3) break;
    }
  }
  if (k > 0) an = normalize(n);
  gAvRimK = rimBest;
  if (hit > 0.0) gAvRim = -1.0;
  return hit;
}

// El color del brillo del avatar de ese material (para el contorno)
vec3 avatarGlow(float m) {
  return avG(floor(m - AV_MAT + 0.01)).rgb;
}



// Las luces de la escena sobre el avatar, sin sombras (las sombras consultan el mundo entero y se
// copiaría de nuevo en el shader) y envolviendo un poco, para que el costado no quede negro
vec3 avatarLight(vec3 p, vec3 n) {
  vec3 sum = uAmbient;
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= uLightN) break;
    vec4 lp = uLPos[i];
    vec4 ld = uLDir[i];
    vec4 lo = uLOpt[i];
    vec3 L;
    float att = 1.0;
    if (lp.w > 1.5) L = -ld.xyz;
    else {
      vec3 d = lp.xyz - p;
      float dist = length(d);
      L = d / dist;
      float x = dist / uLRange[i];
      float win = clamp(1.0 - x * x * x * x, 0.0, 1.0);
      att = win * win / (1.0 + lo.z * dist * dist);
      if (lp.w > 0.5) att *= smoothstep(ld.w, lo.x, dot(-L, ld.xyz));
    }
    sum += uLCol[i].rgb * uLCol[i].w * att * clamp((dot(n, L) + 0.3) / 1.3, 0.0, 1.0);
  }
  return sum;
}

float avatarPart(float m) { return floor(fract(m - AV_MAT + 0.005) * 20.0); }

// Su color: la luz de la escena, el sol o la luna, el cielo, y un borde del color de su brillo
// (lo etéreo) para que nunca se pierda en la penumbra. Encima, lo que no hace falta modelar y se
// pinta: cejas y boca, mechones, pliegues y ribetes de la ropa. Se calcula una vez por píxel (la
// figura, en cambio, decenas de veces por rayo): el detalle sale casi gratis
vec3 avatarShade(vec3 p, vec3 n, vec3 rd, float m, float cell) {
  float idx = floor(m - AV_MAT + 0.01);
  float part = avatarPart(m);
  vec4 C = avC(idx);
  vec4 H = avH(idx);
  vec4 G = avG(idx);
  vec4 B = avB(idx);
  vec4 P = vec4(0.0);
  vec4 A = vec4(0.0);
  for (int i = 0; i < MAX_AV; i++) {
    if (i >= uAvN) break;
    if (abs(float(i) - idx) < 0.5) {
      P = uAvP[i];
      A = uAvA[i];
    }
  }
  // La forma del espectrograma: entera de un color (cian, rosa, ámbar), con la luz de la escena y su propio brillo
  if (B.z > 6.5) {
    float s = B.z - 7.0;
    vec3 col = s < 0.5 ? vec3(0.35, 0.9, 1.0) : (s < 1.5 ? vec3(1.0, 0.44, 0.77) : vec3(1.0, 0.75, 0.3));
    return col * (0.55 + 0.45 * max(dot(n, normalize(vec3(0.3, 1.0, 0.4))), 0.0) + 0.3 * avatarLight(p, n));
  }
  float code = A.z;
  float footY = P.y;
  if (part > 3.5 && part < 4.5) return G.rgb * 1.6;
  if (part > 9.5 && part < 10.5) return mix(G.rgb, vec3(1.0), 0.25) * 1.1;
  vec3 skinCol = avSkin(avDigit(C.w, 1.0, 16.0));
  vec3 base = skinCol;
  if (part > 0.5) base = C.rgb;
  // El pelo en dos tonos, como los modelos: las puntas toman el color del brillo
  if (part > 1.5) base = mix(H.rgb, G.rgb, 0.75 * smoothstep(1.5, 1.08, p.y - footY));
  // Alas: las de plumas claras y teñidas del brillo (como las de MU); las de murciélago, oscuras
  if (part > 2.5) {
    float wt = avDigit(code, 128.0, 16.0);
    base = mix(mix(C.rgb, vec3(1.0), 0.45), G.rgb, 0.35); // plumas: claras, teñidas del brillo
    if (abs(wt - 2.0) < 0.5 || abs(wt - 5.0) < 0.5) base = C.rgb * 0.3 + vec3(0.06, 0.0, 0.02); // dragón, espinas: oscuras
    if (abs(wt - 3.0) < 0.5) base = mix(G.rgb, vec3(1.0), 0.3) * 0.8; // de luz
    if (abs(wt - 4.0) < 0.5) base = mix(G.rgb, G.gbr, smoothstep(1.1, 1.8, p.y - footY)) * 0.9; // hada: iridiscentes
  }
  if (part > 4.5) base = vec3(0.1, 0.08, 0.09) + G.rgb * 0.1; // cuernos y cola: oscuros, pero no un hueco negro
  bool hose = part > 14.5; // malla o medias rayadas: se pintan más abajo, cuando ya se sabe dónde cae el punto
  if (part > 5.5) base = vec3(0.9, 0.9, 0.93);
  if (part > 6.5) base = vec3(0.85, 0.07, 0.09); // rojo navidad
  if (part > 7.5) base = vec3(0.45, 0.29, 0.16); // astas
  if (part > 8.5) base = vec3(0.12, 0.42, 0.15); // la hoja de la hallaca
  if (part > 10.5) base = vec3(0.93, 0.9, 0.82); // sombrero y conejo: crudo, no blanco puro
  if (part > 12.5) base = vec3(0.95, 0.72, 0.28); // oro
  if (part > 13.5) base = vec3(0.88, 0.9, 0.94); // cromo

  // El punto en el cuerpo (pies en el origen, el frente hacia -z), en la misma pose que la figura (avPose)
  vec3 d = p - P.xyz;
  float yc = cos(P.w);
  float ys = sin(P.w);
  vec3 lq = vec3(d.x * yc - d.z * ys, d.y, d.x * ys + d.z * yc);
  float dress = avDigit(code, 16.0, 8.0);
  float ghost = avIs(dress, 2.0);
  lq = avHead(avPose(lq, A, B));
  vec2 f = vec2(abs(lq.x), lq.y);
  // El cuello queda a la sombra de la cabeza: así la cara se despega de los hombros
  if (part < 0.5 && lq.y > 1.36 && lq.y < 1.47 && length(lq.xz) < 0.06) base *= 0.85;
  // La malla: rombos oscuros sobre la piel (de lejos, un tono parejo: más finos que una letra serían ruido).
  // Las medias rayadas: franjas claras y oscuras
  if (hose) {
    vec2 hg = vec2(lq.x + lq.z, lq.y) * 55.0;
    float diamond = step(min(abs(fract(hg.x + hg.y) - 0.5), abs(fract(hg.x - hg.y) - 0.5)), 0.11);
    base = part > 15.5 ? mix(vec3(0.92), vec3(0.08), step(0.5, fract(lq.y * 10.0))) : mix(skinCol, vec3(0.05), 0.9 * mix(diamond, 0.42, smoothstep(0.004, 0.012, cell)));
  }
  // En el cuello (LOOK_EXTRAS.neck): la gargantilla y el collar de púas son una banda oscura (con puntas claras);
  // la cadena, una U dorada sobre el pecho
  float neckX = avDigit(C.w, 1024.0, 4.0);
  if (part < 0.5 && neckX > 0.5 && abs(neckX - 2.0) > 0.5 && abs(lq.y - 1.432) < 0.012 && length(lq.xz) < 0.07) {
    base = mix(vec3(0.06, 0.06, 0.08), vec3(0.92), step(2.5, neckX) * step(0.55, sin(atan(lq.x, -lq.z) * 12.0)));
  }
  if (part < 1.5 && avIs(neckX, 2.0) > 0.5 && lq.z < 0.0 && lq.y < 1.385 && abs(length((lq.xy - vec2(0.0, 1.385)) / vec2(0.055, 0.1)) - 1.0) < 0.1) base = vec3(1.0, 0.8, 0.25);
  // La cara, solo de frente: cejas, pestañas y boca del color del pelo, bien oscuro, y algo de rubor.
  // Ningún rasgo mide menos de una letra (cell: lo que mide un píxel ahí, una letra de la capa fina): más
  // finos caían entre letras y la cara quedaba lisa. De lejos las cejas se apagan (se pegarían a las pestañas)
  // y después todo. La cara lleva además su propia luz (face, abajo): en la penumbra era una mancha
  float face = 0.0;
  if (part < 0.5 && lq.y > 1.44) {
    float front = smoothstep(-0.03, -0.065, lq.z);
    face = front;
    vec2 thin = vec2(0.5 * cell);
    vec2 fc = vec2(f.x, f.y + AV_FACE); // los rasgos, más abajo (AV_FACE)
    float mark = avDigit(C.w, 128.0, 8.0);
    float beard = avDigit(C.w, 524288.0, 8.0);
    float sharp = step(15.5, H.w); // la mirada afilada: ojos rasgados y cejas rectas y gruesas, que bajan hacia la nariz
    vec3 eyeCol = avTint(lq.x < 0.0 ? mod(H.w, 16.0) : G.w, G.rgb); // cada ojo con su tinte (0 = el del brillo)
    vec2 sc = vec2(lq.x, fc.y); // con el lado: las marcas van de un solo lado
    // Las cejas, finas y arqueadas, bien arriba del ojo
    float browY = mix(1.6 - 4.0 * (fc.x - 0.038) * (fc.x - 0.038), 1.584 + 0.35 * (fc.x - 0.038), sharp);
    float brow = length((fc - vec2(0.038, browY)) / max(vec2(0.022, mix(0.0038, 0.0065, sharp)), thin)) + smoothstep(0.0075, 0.013, cell) * (1.0 - sharp);
    float mouth = length((sc - vec2(0.0, 1.503)) / max(vec2(0.015, 0.005), thin));
    // Los ojos grandes del anime, como los modelos (public/models): tan altos como anchos, el blanco, el iris
    // (más oscuro arriba) con su pupila, un punto de luz y la pestaña gruesa por encima, que se alarga hacia
    // afuera en punta. Con la mirada afilada son más bajos que anchos
    vec2 ev = (fc - vec2(0.036, 1.553)) / max(mix(vec2(0.024, 0.024), vec2(0.025, 0.014), sharp), thin);
    vec2 iv = (fc - vec2(0.035, 1.551)) / max(mix(vec2(0.016, 0.022), vec2(0.013, 0.015), sharp), thin);
    float near = front * (1.0 - smoothstep(0.035, 0.06, cell));
    float eye = near * (1.0 - smoothstep(0.85, 1.05, length(ev)));
    float iris = eye * (1.0 - smoothstep(0.8, 1.0, length(iv)));
    float lash = near * (1.0 - smoothstep(1.05, 1.4, length(ev * vec2(0.85, 1.0)))) * smoothstep(0.45, 0.7, ev.y + 0.45 * ev.x * (1.0 - sharp));
    float glint = iris * (1.0 - smoothstep(0.005, 0.0075, length(vec2(abs(lq.x + 0.006) - 0.035, fc.y - 1.561 + 0.004 * sharp)))) * (1.0 - smoothstep(0.004, 0.008, cell));
    float fineK = 1.0 - smoothstep(0.003, 0.007, cell); // lo que solo se ve de cerca: la pupila y la nariz
    // El rubor es opcional (lookCode2)
    float blush = front * (1.0 - smoothstep(0.4, 1.0, length((fc - vec2(0.058, 1.527)) / vec2(0.022, 0.012)))) * avDigit(C.w, 4194304.0, 2.0);
    base = mix(base, vec3(0.95, 0.5, 0.55), blush * 0.4);
    // La barba, del color del pelo (LOOK_EXTRAS.beard). La quijada entera hasta los cachetes (barba corta, larga
    // y, tenue, la sombra), el bigote, el candado o las patillas. No el cuello: solo el frente y los lados de la cara
    float jawK = step(lq.z, 0.03) * step(1.443 + 0.6 * max(lq.z + 0.06, 0.0), lq.y); // (lo que queda por debajo de la quijada es cuello)
    float stache = front * (1.0 - smoothstep(0.7, 1.1, length((sc - vec2(0.0, 1.514 - 6.0 * lq.x * lq.x)) / max(vec2(0.024, 0.0055), thin))));
    float full = jawK * (1.0 - smoothstep(-0.004, 0.004, lq.y - 1.476 - 0.5 * max(f.x - 0.025, 0.0)));
    float goat = front * max(step(f.x, 0.024) * step(lq.y, 1.47), step(abs(f.x - 0.021), 0.0045) * step(lq.y, 1.49));
    float burns = jawK * step(0.078, f.x) * step(lq.y, 1.56) * step(1.49, lq.y);
    float hairK = avIs(beard, 1.0) * stache + avIs(beard, 2.0) * max(stache, goat) + (avIs(beard, 3.0) + avIs(beard, 4.0)) * max(stache, full) + avIs(beard, 5.0) * burns + avIs(beard, 6.0) * 0.35 * max(stache, full);
    base = mix(base, H.rgb * 0.4, 0.9 * hairK);
    base = mix(base, vec3(0.96, 0.96, 1.0), eye * 0.6); // el blanco, a medias: puro, el borde de luz (ascii.ts) lo enmarcaba como unos lentes
    base = mix(base, eyeCol * mix(1.0, 0.5, smoothstep(-0.2, 0.7, ev.y)), iris);
    base = mix(base, eyeCol * 0.22, iris * fineK * (1.0 - smoothstep(0.38, 0.52, length(iv))));
    base = mix(base, vec3(1.0), glint);
    base *= 1.0 - 0.22 * front * fineK * (1.0 - smoothstep(0.6, 1.0, length((sc - vec2(0.0, 1.522)) / vec2(0.005, 0.006)))); // la nariz, apenas una sombra
    // De lejos la tinta va suave: negra, el borde de luz (ascii.ts) la rodeaba de trazos y la cara eran rayas
    float soft = mix(0.85, 0.3, smoothstep(0.006, 0.02, cell));
    base = mix(base, H.rgb * 0.2, max(0.75 * near * (1.0 - smoothstep(0.75, 1.15, brow)), lash) * soft);
    // La boca, chica y del color de los labios (oscura como las pestañas, con el cuello en sombra parecía una barba)
    base = mix(base, base * vec3(0.75, 0.36, 0.42), near * (1.0 - smoothstep(0.75, 1.15, mouth)));
    // Las marcas de la cara (LOOK_EXTRAS.mark), como las de los modelos: tinta oscura o roja, solo de cerca
    if (mark > 0.5) {
      float dot2 = max(0.0045, 0.6 * cell);
      vec3 ink = vec3(0.1, 0.08, 0.1);
      float mk = 0.0;
      if (mark < 1.5) mk = 1.0 - smoothstep(0.8, 1.2, min(length(sc - vec2(0.05, 1.522)), length(sc - vec2(0.064, 1.532))) / dot2); // lunares
      else if (mark < 2.5) mk = 1.0 - smoothstep(0.8, 1.2, length((sc - vec2(-0.04, 1.516)) / max(vec2(0.005, 0.011), thin))); // lágrima
      else if (mark < 3.5) { // corazón roto, rosado
        vec2 hp = (sc - vec2(0.056, 1.52)) / 0.012;
        hp.y += 0.3;
        float hh = hp.x * hp.x + hp.y * hp.y - 1.0;
        mk = step(hh * hh * hh, hp.x * hp.x * hp.y * hp.y * hp.y) * step(0.14, abs(hp.x + 0.25 * sin(hp.y * 5.0)));
        ink = vec3(1.0, 0.2, 0.45);
      } else if (mark < 4.5) { // salpicadura, roja, sobre un cachete y la nariz
        vec2 sg = sc * 85.0;
        float sh = hash2(floor(sg));
        mk = step(0.6, sh) * (1.0 - smoothstep(0.15, 0.2 + 0.3 * sh, length(fract(sg) - 0.5))) * (1.0 - smoothstep(0.03, 0.065, length(sc - vec2(-0.03, 1.535))));
        ink = vec3(0.75, 0.05, 0.08);
      } else if (mark < 5.5) mk = 1.0 - smoothstep(0.8, 1.2, length(vec2(abs(fc.x - 0.037) - 0.008, fc.y - 1.519)) / dot2); // dos puntos bajo cada ojo
      else if (mark < 6.5) { // pecas
        vec2 sg = sc * 150.0;
        mk = 0.6 * step(0.55, hash2(floor(sg))) * step(length(fract(sg) - 0.5), 0.33) * step(abs(fc.y - 1.527), 0.011) * step(f.x, 0.075);
        ink = skinCol * 0.5;
      } else { // cicatriz, sobre un ojo
        mk = step(abs(lq.x - 0.04 + 0.12 * (fc.y - 1.55)), max(0.003, 0.5 * cell)) * step(abs(fc.y - 1.556), 0.04);
        ink = skinCol * vec3(0.75, 0.45, 0.45);
      }
      base = mix(base, ink, near * mk);
    }
  }
  // Las alas: plumas (o tela) pintadas en abanico desde la raíz y en hileras. Lisas, con la luz de la
  // sala quedaban de una sola letra. De lejos se apagan: más finas que una celda solo hacen ruido
  if (part > 2.5 && part < 3.5) {
    vec2 w = vec2(f.x - 0.05, lq.y - 1.19);
    float fan = smoothstep(0.0, 0.5, 0.5 + 0.5 * sin(atan(w.y, w.x) * 22.0));
    base *= mix(1.0, (0.55 + 0.45 * fan) * (0.7 + 0.3 * fract(length(w) * 3.3)), 1.0 - smoothstep(0.04, 0.09, cell));
  }
  // La máscara: hojas de marihuana en la frente y los cachetes, los ojos rasgados y seis agujeros
  if (part > 5.5 && part < 6.5 && abs(avDigit(code, 524288.0, 8.0) - 1.5) < 1.0 && lq.y > 1.42 && lq.z < -0.04) {
    float ink = 0.0;
    for (int k = 0; k < 3; k++) {
      if (k >= uLoops) break;
      vec2 c = k == 0 ? vec2(0.0, 1.63) : vec2(0.056, 1.515 - AV_FACE);
      vec2 v = (vec2(k == 0 ? lq.x : f.x, lq.y) - c) / (k == 0 ? 0.045 : 0.034);
      float ang = atan(v.x, v.y);
      float leaf = step(length(v), pow(abs(cos(ang * 3.5)), 3.0) * (1.0 - 0.35 * abs(ang))) * step(abs(ang), 2.1);
      leaf = max(leaf, step(abs(v.x), 0.07) * step(v.y, 0.0) * step(-0.45, v.y)); // el tallito
      ink = max(ink, leaf);
    }
    ink = max(ink, step(length((f - vec2(0.042, 1.568 - AV_FACE)) / vec2(0.022, 0.009)), 1.0)); // los ojos
    vec2 hole = vec2(f.x - 0.009, mod(lq.y + AV_FACE - 1.462, 0.014) - 0.007);
    ink = max(ink, step(length(hole), 0.0042) * step(lq.y + AV_FACE, 1.504) * step(1.46, lq.y + AV_FACE));
    base = mix(vec3(0.92, 0.9, 0.84), vec3(0.06, 0.06, 0.05), ink);
  }
  // El sombrero vueltiao: franjas negras que dan la vuelta, en zigzag, por el ala y subiendo por la copa.
  // De lejos, más finas que una letra, se funden en un gris
  if (part > 10.5 && part < 11.5) {
    vec3 vq = lq - vec3(0.0, 1.69, 0.02);
    float band = fract((length(vq.xz) + max(vq.y, 0.0) * 1.5) * 28.0 + 0.15 * abs(sin(atan(vq.z, vq.x) * 12.0)));
    base = mix(base, vec3(0.05, 0.04, 0.04), mix(step(0.5, band), 0.45, smoothstep(0.012, 0.035, cell)));
  }
  // La máscara de conejo: ojos grandes y negros con un brillo, nariz y boca, los dientes y el rosado de las orejas
  if (part > 11.5 && part < 12.5) {
    float eye = length((f - vec2(0.05, 1.585)) / vec2(0.024, 0.018));
    float ink = step(eye, 1.0) * (1.0 - step(length(f - vec2(0.044, 1.591)), 0.005));
    ink = max(ink, step(length((lq.xy - vec2(0.0, 1.535)) / vec2(0.016, 0.01)), 1.0)); // la nariz
    ink = max(ink, step(length((lq.xy - vec2(0.0, 1.507)) / vec2(0.024, 0.0045)), 1.0) * step(0.012, f.x)); // la boca, con los dientes al medio
    ink *= step(lq.z, -0.04);
    float ear = step(1.7, lq.y) * step(lq.z, 0.012) * step(abs(f.x - mix(0.055, 0.1, (lq.y - 1.66) / 0.27)), 0.01);
    base = mix(base, vec3(0.95, 0.6, 0.65), ear * 0.7);
    base = mix(base, vec3(0.05, 0.04, 0.04), ink);
  }
  // La corona: piedras oscuras (rojas y verdes, alternadas) en la banda, entre las puntas, y un filo claro abajo
  if (part > 12.5 && part < 13.5) {
    vec3 cq = lq - vec3(0.0, 1.66, 0.01);
    cq.xy = mat2(0.978, 0.208, -0.208, 0.978) * cq.xy;
    float ca = atan(cq.z, cq.x) / 0.7854;
    float gem = step(length(vec2((fract(ca) - 0.5) * 0.098, cq.y - 0.03)), 0.011) * step(cq.y, 0.1);
    base = mix(base, mod(floor(ca), 2.0) < 0.5 ? vec3(0.45, 0.04, 0.06) : vec3(0.05, 0.3, 0.12), gem * (1.0 - smoothstep(0.012, 0.03, cell)));
    base = mix(base, vec3(1.0, 0.92, 0.7), step(cq.y, 0.008) * step(-0.01, cq.y));
  }
  // Los lentes: micas espejadas casi negras (en ASCII la plata sobre la piel no se veía) con un reflejo
  // blanco en diagonal, dentro de un marco de cromo claro
  if (part > 13.5) {
    float lens = step(length((f - vec2(0.045, 1.553 - AV_FACE)) / vec2(0.045, 0.03)), 0.72) * step(lq.z, -0.03);
    float glint = step(abs(lq.y - 1.558 + AV_FACE + 0.35 * (f.x - 0.045)), 0.005);
    vec3 mica = avIs(avDigit(code, 524288.0, 8.0), 5.0) > 0.5 ? vec3(1.0, 0.78, 0.04) : vec3(0.07, 0.08, 0.11); // los amarillos, del segundo set de Antauri
    base = mix(base, mix(mica, vec3(0.95), glint), lens);
  }
  // El humo del porro (blanco como el papel en avatarSdf): gris, arriba de la brasa (el papel queda debajo de 1.36)
  if (part > 5.5 && part < 6.5 && avIs(avDigit(C.w, 16.0, 8.0), 5.0) > 0.5 && lq.y > 1.36 && f.x > 0.13) base = vec3(0.5, 0.5, 0.52);
  // El pelo: mechones a lo largo y el aro de brillo del anime en la coronilla
  if (part > 1.5 && part < 2.5) {
    // Las mechas (LOOK_EXTRAS.streak): cuatro mechones anchos de otro color alrededor de la cabeza
    float streak = avDigit(C.w, 32768.0, 16.0);
    base = mix(base, avTint(streak, base), smoothstep(0.35, 0.6, sin(atan(lq.x, lq.z) * 4.0 + 0.8)));
    float strand = 0.5 + 0.5 * sin(atan(lq.x, lq.z) * 26.0 + sin(lq.y * 9.0) * 1.5);
    base *= 0.75 + 0.35 * strand;
    float ring = exp(-pow((lq.y - 1.655) / 0.014, 2.0)) * smoothstep(-0.2, 0.4, n.y);
    base = mix(base, vec3(1.0), ring * 0.4);
  }
  // La ropa: pliegues que se abren hacia abajo, arrugas en la cintura y un ribete claro en el borde
  if (part > 0.5 && part < 1.5) {
    float below = clamp((0.995 - lq.y) * 3.0, 0.0, 1.0);
    float pleat = 0.5 + 0.5 * sin(atan(lq.z, lq.x) * 12.0 + lq.y * 2.0);
    base *= 1.0 - 0.25 * below * (1.0 - pleat);
    base *= 1.0 - 0.12 * exp(-pow((lq.y - 1.045) / 0.05, 2.0)) * (0.5 + 0.5 * sin(lq.y * 160.0));
    float tee = avIs(dress, 3.0) + avIs(dress, 4.0) + avIs(dress, 6.0) + avIs(dress, 7.0); // la franela de calle
    float hem = 0.635 * avIs(dress, 0.0) + 0.09 * (avIs(dress, 1.0) + avIs(dress, 5.0)) + 0.975 * tee - ghost * 10.0;
    float trim = exp(-pow((lq.y - hem - 0.014) / 0.011, 2.0));
    base = mix(base, mix(base, G.rgb, 0.5) + 0.25, trim * 0.6);
    // La franela de calle lleva el estampado de los modelos (public/models): un disco verde con el centro
    // turquesa en el pecho y una franja amarilla debajo, los colores del logo
    if (tee > 0.5 && lq.z < 0.0) {
      vec2 pu = (lq.xy - vec2(0.0, 1.215)) / 0.075;
      float pr = length(pu);
      base = mix(base, mix(vec3(0.08, 0.5, 0.48), vec3(0.36, 1.0, 0.54), smoothstep(0.5, 0.65, pr)), 1.0 - smoothstep(0.9, 1.0, pr));
      base = mix(base, vec3(1.0, 0.84, 0.0), step(abs(pu.y + 1.3), 0.2) * step(abs(pu.x), 1.1));
    }
    // La túnica 革命: negra con el ribete verde y los dos kanjis apilados en el pecho y la espalda,
    // 革 amarillo y 命 verde (los colores del logo). De frente se leen al derecho
    if (avIs(dress, 5.0) > 0.5) {
      base = mix(vec3(0.05, 0.05, 0.06), vec3(0.36, 1.0, 0.54), trim * 0.8);
      vec2 ku = vec2(((lq.z < 0.0 ? lq.x : -lq.x) + 0.13) / 0.26, (1.33 - lq.y) / 0.28);
      float ink = max(avKanji(ku, 0.0), avKanji(ku - vec2(0.0, 1.12), 1.0));
      base = mix(base, mix(vec3(1.0, 0.84, 0.0), vec3(0.36, 1.0, 0.54), step(1.0, ku.y)) * 1.3, ink);
    }
  }
  // La falda de cuadros (como la de los modelos): escocesa, del color del brillo sobre negro, con una raya fina clara
  if (part > 4.5 && part < 5.5 && avIs(dress, 6.0) > 0.5 && lq.y > 0.685 && lq.y < 1.045) {
    vec2 pg = vec2(atan(lq.z, lq.x) * 2.5, lq.y * 9.0);
    base = mix(vec3(0.07, 0.07, 0.09), G.rgb * 0.8, 0.5 * step(0.5, fract(pg.x)) + 0.5 * step(0.5, fract(pg.y)));
    base = mix(base, vec3(0.9), 0.6 * max(step(0.9, fract(pg.x + 0.2)), step(0.9, fract(pg.y + 0.2))) * (1.0 - smoothstep(0.004, 0.01, cell)));
  }
  vec3 L = avatarLight(p, n);
  // Una escena con su propio sol fijo (la cresta, la navidad) lo manda en uAvSun (w = 1)
  if (uAvSun.w > 0.5) L += vec3(1.0, 0.95, 0.85) * max(dot(n, uAvSun.xyz), 0.0) * 0.8;
  else L += uLightCol * max(dot(n, uSunDir), 0.0) * uLight * 0.8;
  L += mix(uSkyHor, uSkyTop, n.y * 0.5 + 0.5) * 0.35;
  float edge = 1.0 - max(dot(n, -rd), 0.0);
  // Lo oscuro (la tela negra del demonio) se dibuja sobre todo por el borde: ahí el brillo pesa más
  float dark = 1.0 - clamp(dot(base, vec3(0.3, 0.55, 0.15)) * 2.5, 0.0, 1.0);
  // La luz en tres tonos planos (sombra, medio y luz), como el sombreado de los modelos (public/models): la
  // sombra es un piso que no se pierde en la penumbra y la luz queda debajo del color propio (la escena
  // todavía lo expone). Con la luz entera, lo claro (piel porcelana, pelo plata, ropa perla) se quemaba a
  // blanco y la figura era una mancha
  vec3 Lf = L + 0.1;
  float li = dot(Lf, vec3(0.3, 0.55, 0.15));
  float mid = smoothstep(0.42, 0.54, li);
  float tone = max(0.6 + 0.12 * mid + 0.14 * smoothstep(0.9, 1.06, li), 0.4 + 0.25 * dark + 0.3 * face);
  // La sombra lleva el color propio más cargado (la piel sigue cálida, no gris); la luz de color tiñe solo lo iluminado
  vec3 own = mix(base * mix(base, vec3(1.0), 0.5), base, max(mid, face)) * min(mix(vec3(1.0), Lf / max(li, 0.05), 0.6 * mid), 1.5);
  // El borde del color del brillo: una franja pareja, no un degradé
  vec3 col = own * tone + mix(base, G.rgb, 0.7 + 0.3 * dark) * smoothstep(0.58, 0.7, edge) * (0.45 + 1.1 * dark);
  // Más color del que hace falta: las escenas grises (la niebla deja pasar 40%) lo apagan después
  float lum = dot(col, vec3(0.3, 0.55, 0.15));
  // La luz de contorno, casi blanca y fina: la silueta se recorta sobre cualquier fondo
  return max(mix(vec3(lum), col, 1.7), 0.0) + vec3(0.92, 0.94, 1.0) * pow(edge, 5.0) * 0.3;
}

// Los ojos: dos puntos de luz del color del brillo que se ven de frente, también de lejos y en la
// niebla (como los del demonio). tHit: dónde chocó el rayo (lo de atrás queda tapado)
vec3 avatarAura(vec3 rd, float tHit, float pxA) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < MAX_AV; i++) {
    if (i >= uAvN) break;
    // Los ojos están bien adentro de la esfera del avatar: si el rayo no la toca, no hay nada que sumar
    vec3 sc = uAvS[i].xyz - uRo;
    float st = dot(sc, rd);
    if (dot(sc, sc) - st * st > uAvS[i].w * uAvS[i].w) continue;
    // ...y de la esfera, solo la columna del cuerpo: los ojos nunca se alejan medio metro del eje del avatar
    vec3 ax = cross(rd, vec3(0.0, 1.0, 0.0));
    float ad = dot(sc, ax);
    if (ad * ad > 0.25 * dot(ax, ax)) continue;
    vec4 P = uAvP[i];
    vec4 A = uAvA[i];
    if (fract(uTime * 0.23 + A.w * 0.37) < 0.03) continue; // parpadea cada tanto
    if (abs(avDigit(A.z, 524288.0, 8.0) - 4.5) < 0.6) continue; // con lentes (plateados o amarillos) no se le ven
    vec4 B = avB(float(i));
    float c = cos(P.w);
    float s = sin(P.w);
    vec3 fw = vec3(-s, 0.0, -c);
    vec3 rt = vec3(c, 0.0, -s);
    // Los ojos en la cabeza de la figura quieta, llevados a la pose de ahora (avUnpose) y de ahí al mundo
    vec3 hc = avUnpose(vec3(0.0, 1.555, 0.0), A, B);
    hc = P.xyz + rt * hc.x + vec3(0.0, hc.y, 0.0) - fw * hc.z;
    for (int e = 0; e < 2; e++) {
      if (e >= uLoops) break;
      // (bajan con la cara, AV_FACE; con la máscara de conejo no: sus ojos son los de la máscara)
      float down = AV_FACE * (1.0 - avIs(avDigit(A.z, 524288.0, 8.0), 3.0));
      vec3 l = avUnpose(vec3(e == 0 ? -0.036 : 0.036, 1.553 - down, -0.08 + 0.25 * down), A, B);
      vec3 eye = P.xyz + rt * l.x + vec3(0.0, l.y, 0.0) - fw * l.z;
      if (dot(eye - hc, uRo - eye) <= 0.0) continue; // de espaldas no se ven
      vec3 oe = eye - uRo;
      float tp = dot(oe, rd);
      if (tp < 0.0 || tp > tHit + 0.06) continue;
      float d2 = dot(oe, oe) - tp * tp;
      float wd = max(0.012, tp * pxA * 0.6);
      vec4 G = avG(float(i));
      sum += 1.3 * avTint(e == 0 ? mod(avH(float(i)).w, 16.0) : G.w, G.rgb) * exp(-d2 / (wd * wd));
    }
  }
  return sum;
}
`

// El programa del pase de los avatares (va después de los módulos del motor: ver world.ts). Dibuja a
// una imagen aparte, del tamaño de la escena, lo que los avatares ponen en cada píxel:
//   RGB -> el color (el cuerpo con su luz y sus ojos, el contorno o el brillo de los ojos)
//   A   -> 0 nada; si no, qué es en los bits altos (avK: 0 brillo de los ojos, 1 contorno, 2 cuerpo,
//          3 cuerpo que brilla) y en los bajos (1..63) dónde chocó dentro de avRange (en el contorno,
//          a cuántos píxeles pasó el rayo, de 0 a 1)
// El mundo no se consulta acá: la escena lo compara con su propia distancia (lo de adelante tapa)
export const GLSL_AVATAR_PASS = /* glsl */ `
vec2 map(vec3 p) { return vec2(1e5, -1.0); } // el mundo no está en este programa
${GLSL_AVATAR_CODE}
void main() {
  vec2 uv = vec2((gl_FragCoord.x - 0.5 * uRes.x) * uAspect, gl_FragCoord.y - 0.5 * uRes.y) / uRes.y;
  vec3 rd = normalize(uFw + (uv.x * uRt + uv.y * uUp) * 2.0 * uTan);
  float pxA = 2.0 * uTan / uRes.y;
  float am;
  vec3 an;
  float hit = avatarsTrace(rd, 1e5, pxA, am, an);
  vec3 aura = avatarAura(rd, hit > 0.0 ? hit : 1e4, pxA);
  vec4 o = vec4(0.0);
  if (hit > 0.0) {
    vec2 rg = avRange(rd);
    float q = clamp((hit - rg.x) / max(rg.y - rg.x, 1e-3), 0.0, 1.0);
    float k = abs(avatarPart(am) - 4.0) < 0.5 || max(aura.r, max(aura.g, aura.b)) > 0.5 ? 3.0 : 2.0;
    o = vec4(clamp(avatarShade(uRo + rd * hit, an, rd, am, hit * pxA) + aura, 0.0, 1.0), (k * 64.0 + 1.0 + floor(q * 62.0 + 0.5)) / 255.0);
  } else if (gAvRim >= 0.0) o = vec4(avatarGlow(gAvRim) * 0.9, (65.0 + floor(gAvRimK * 62.0 + 0.5)) / 255.0);
  else if (max(aura.r, max(aura.g, aura.b)) > 0.004) o = vec4(clamp(aura, 0.0, 1.0), 1.0 / 255.0);
  gl_FragColor = o;
}
`

// Lo que suma a una escena para mostrar avatares: leer la imagen del pase (uAvTex, prendida con uAvOn)
// y la sombra en el piso. Ver GLSL_RAYMARCH (shader.ts)
const GLSL_AV_SCENE = /* glsl */ `
#define AVATARS
${GLSL_AV_COMMON}
uniform sampler2D uAvTex;
uniform float uAvOn;
`

// El GLSL de una escena, con avatares
export const withAvatars = (glsl: string) => glsl + GLSL_AV_SCENE

const P = new Float32Array(MAX_AVATARS * 4)
const A = new Float32Array(MAX_AVATARS * 4)
const S = new Float32Array(MAX_AVATARS * 4)
const D = new Float32Array(MAX_AVATARS * 4 * 4) // la imagen de datos (uAvData): filas C, H, G y B, una columna por avatar

// La imagen de datos, una por contexto de WebGL, en la unidad 5 (que nadie más usa). Lleva números tal cual
// (códigos de partes de varios dígitos): hace falta una textura de floats
const dataTex = new WeakMap<WebGLRenderingContext, WebGLTexture>()
const bindAvatarData = (program: Program) => {
  const gl = program.gl
  gl.activeTexture(gl.TEXTURE5)
  let tex = dataTex.get(gl)
  if (!tex) {
    tex = gl.createTexture()!
    dataTex.set(gl, tex)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    // WebGL2 las trae; WebGL1 (el creador de avatares, o un navegador viejo) con una extensión que tienen casi todos.
    // shortcut: sin ella los avatares salen sin su color ni sus partes; si aparece un caso, repartir C, H, G y B en bytes
    const rgba32f = (gl as unknown as { RGBA32F?: number }).RGBA32F
    if (!rgba32f) gl.getExtension("OES_texture_float")
    gl.texImage2D(gl.TEXTURE_2D, 0, rgba32f ?? gl.RGBA, MAX_AVATARS, 4, 0, gl.RGBA, gl.FLOAT, null)
  }
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_AVATARS, 4, gl.RGBA, gl.FLOAT, D)
  gl.activeTexture(gl.TEXTURE0)
  program.i1("uAvData", 5)
}

// El volumen de la cabeza, como imagen (una por contexto de WebGL): se deja en la unidad 4, que nadie más
// usa, para el pase de los avatares (uAvHead)
const headTex = new WeakMap<WebGLRenderingContext, WebGLTexture>()
export const bindAvatarHead = (program: Program) => {
  const gl = program.gl
  gl.activeTexture(gl.TEXTURE4)
  let tex = headTex.get(gl)
  if (!tex) {
    tex = gl.createTexture()!
    headTex.set(gl, tex)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const bytes = Uint8Array.from(atob(HV.data), (c) => c.charCodeAt(0))
    // (el ancho es múltiplo de 8: vale con cualquier UNPACK_ALIGNMENT)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, HV.cols * HV.nx, Math.ceil(HV.nz / HV.cols) * HV.ny, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, bytes)
  }
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.activeTexture(gl.TEXTURE0)
  program.i1("uAvHead", 4)
}

// La esfera que envuelve a un avatar: el centro sobre los pies y el radio. Con alas llega más lejos (medido: 1.05 m
// a cada lado, 0.68 m atrás y 1.98 m de alto). El que flota (el espectro, avHover: de 0.25 a 0.35 m) sube con ella
const avSphere = (a: Avatar): [number, number, number, number] => {
  const big = a.look.wings > 0 && a.look.wings !== 7 // la 7 (bufanda) no es un ala
  const hover = a.look.dress === 2
  return [a.pos[0], a.pos[1] + (big ? 1.2 : 1.05) + (hover ? 0.3 : 0), a.pos[2], (big ? 1.45 : 1.3) + (hover ? 0.05 : 0)]
}

export const uploadAvatars = (program: Program, list: readonly Avatar[]) => {
  const n = Math.min(list.length, MAX_AVATARS)
  for (let i = 0; i < n; i++) {
    const a = list[i]
    const l = a.look
    const [eyeL, eyeR] = eyeTints(l)
    P.set([a.pos[0], a.pos[1], a.pos[2], a.yaw], i * 4)
    A.set([a.phase, a.walk, lookCode(l), a.seed], i * 4)
    S.set(avSphere(a), i * 4)
    D.set([...LOOK_COLORS.cloth[l.cloth].rgb, lookCode2(l)], i * 4)
    D.set([...LOOK_COLORS.hairColor[l.hairColor].rgb, eyeL + 16 * (l.gaze ?? 0)], (MAX_AVATARS + i) * 4)
    D.set([...LOOK_COLORS.glow[l.glow].rgb, eyeR], (2 * MAX_AVATARS + i) * 4)
    D.set([a.crouch ?? 0, a.sit ?? 0, a.shape !== undefined && a.shape >= 0 ? 7 + a.shape : (a.emote ?? 0), a.emoteK ?? 0], (3 * MAX_AVATARS + i) * 4)
  }
  program.i1("uAvN", n)
  program.v4("uAvP", P)
  program.v4("uAvA", A)
  program.v4("uAvS", S)
  bindAvatarData(program)
}
