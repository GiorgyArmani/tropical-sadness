// El laberinto de los backrooms: el pasillo es el centro y sus puertas llevan a otros espacios.
//
// Las puertas del pasillo están cada DOOR_GAP metros, alternando de lado (la 0 a la derecha, la 1 a la
// izquierda...), y se repiten cada DOORS puertas (el loop del pasillo). Hay LEVELS niveles, cada uno con
// su luz (amarillo, rojo de emergencia, verde) y su propio grupo de salas, todas cerca: así una sala
// nueva se suma a un nivel sin alejar a las demás. Las puertas de pasillo llevan a los otros dos niveles
// y su luz es la del nivel al que llevan. El shader del pasillo arma su doorKind() con esta misma tabla
// (doorKindGlsl), así que se cambia solo acá.

export const DOOR_GAP = 6
export const DOORS = 100
export const LEVELS = 3

// pasillo (4) es el que lleva al nivel rojo; pasilloAmarillo y pasilloVerde, a los otros dos
export const KIND = {
  cerrada: 0,
  isla: 1,
  cementerio: 2,
  escalera: 3,
  pasillo: 4,
  niebla: 5,
  orilla: 6,
  cresta: 7,
  estudio: 8,
  navidad: 9,
  desierto: 10,
  valle: 11,
  rancho: 12,
  torre: 13,
  pasilloAmarillo: 14,
  pasilloVerde: 15,
  anfiteatro: 16,
  arcade: 17,
  bodegon: 18,
  espectrograma: 19,
  obby: 20,
} as const

// La puerta de pasillo que lleva a cada nivel, y al revés
export const HALL_TO: number[] = [KIND.pasilloAmarillo, KIND.pasillo, KIND.pasilloVerde]
export const levelOfHall = (kind: number) => HALL_TO.indexOf(kind)

// Las salas de cada nivel. El amarillo es la entrada (la tele de la isla deja frente al cementerio)
const ROOMS: number[][] = [
  [KIND.isla, KIND.cementerio, KIND.orilla, KIND.desierto, KIND.anfiteatro, KIND.obby],
  [KIND.niebla, KIND.rancho, KIND.torre, KIND.estudio, KIND.arcade, KIND.espectrograma],
  [KIND.escalera, KIND.cresta, KIND.valle, KIND.navidad, KIND.bodegon],
]

// Cada tramo: sala, pasillo al nivel siguiente, el resto de las salas y pasillo al otro nivel (6 puertas
// con 4 salas; el verde ya tiene 5; el amarillo y el rojo, 6). La puerta 0 (la de la entrada) nunca abre
const ROW: number[][] = ROOMS.map((r, lv) => [r[0], HALL_TO[(lv + 1) % LEVELS], ...r.slice(1), HALL_TO[(lv + 2) % LEVELS]])

export const kindAt = (level: number, door: number): number => {
  const n = ((door % DOORS) + DOORS) % DOORS
  if (n === 0) return KIND.cerrada
  const row = ROW[((level % LEVELS) + LEVELS) % LEVELS]
  return row[(n - 1) % row.length]
}

// La misma cuenta en GLSL, para el shader del pasillo (usa uLevel)
export const doorKindGlsl = () => `float doorKind(float n) {
  if (n < 0.5) return 0.0;
  int lv = int(uLevel + 0.5);
  int s = int(mod(n - 1.0 + 0.5, ${ROW.map((r, lv) => `lv == ${lv} ? ${r.length}.0 : `).join("")}6.0) - 0.5);
${ROW.flatMap((row, lv) => row.map((k, i) => `  if (lv == ${lv} && s == ${i}) return ${k}.0;`)).join("\n")}
  return 0.0;
}`

export const sideOf = (door: number) => (((door % 2) + 2) % 2 === 0 ? 1 : -1)

// A qué escena lleva cada tipo de puerta
export const SCENE_OF: Record<number, string> = {
  [KIND.isla]: "isla",
  [KIND.cementerio]: "cementerio",
  [KIND.escalera]: "escalera",
  [KIND.pasillo]: "pasillo",
  [KIND.niebla]: "niebla",
  [KIND.orilla]: "orilla",
  [KIND.cresta]: "cresta",
  [KIND.estudio]: "estudio",
  [KIND.navidad]: "navidad",
  [KIND.desierto]: "desierto",
  [KIND.valle]: "valle",
  [KIND.rancho]: "rancho",
  [KIND.torre]: "torre",
  [KIND.anfiteatro]: "anfiteatro",
  [KIND.arcade]: "arcade",
  [KIND.bodegon]: "bodegon",
  [KIND.espectrograma]: "espectrograma",
  [KIND.obby]: "obby",
  [KIND.pasilloAmarillo]: "pasillo",
  [KIND.pasilloVerde]: "pasillo",
}

export const LABEL_OF: Record<number, string> = {
  [KIND.isla]: "isla",
  [KIND.cementerio]: "cementerio",
  [KIND.escalera]: "escalera",
  [KIND.pasillo]: "pasillo rojo",
  [KIND.pasilloAmarillo]: "pasillo amarillo",
  [KIND.pasilloVerde]: "pasillo verde",
  [KIND.niebla]: "niebla",
  [KIND.orilla]: "la orilla",
  [KIND.cresta]: "cresta",
  [KIND.estudio]: "estudio",
  [KIND.navidad]: "navidad",
  [KIND.desierto]: "desierto",
  [KIND.valle]: "valle",
  [KIND.rancho]: "rancho grande",
  [KIND.torre]: "la torre de david",
  [KIND.anfiteatro]: "anfiteatro",
  [KIND.arcade]: "arcade",
  [KIND.bodegon]: "bodegón",
  [KIND.espectrograma]: "espectrograma",
  [KIND.obby]: "obby",
}

// El nivel donde está la puerta de una sala (el pasillo lleva a todos: el amarillo)
export const levelOf = (kind: number) => Math.max(0, ROOMS.findIndex((r) => r.includes(kind)))

// La primera puerta de un tipo desde una puerta dada, hacia adelante
export const nextDoorOf = (level: number, kind: number, from = 0) => {
  for (let i = 0; i < DOORS; i++) {
    const n = (from + i) % DOORS
    if (kindAt(level, n) === kind) return n
  }
  return 1
}

// Dónde aparece quien entra al pasillo: nivel y número de puerta
export type Entry = { level: number; door: number }
