// Las notas escondidas: una por sala (menos el pasillo), con el lore de la sala. Al leerla queda en el
// diario (pestaña "logros" del avatar). Se guardan como "nota-<sala>" en la lista de logros (useVisited),
// así viajan a la cuenta igual que las salas. at: dónde está (x, y, z), a medio metro del piso;
// el botón "leer nota" aparece a menos de NOTE_NEAR metros. hint: la pista que da el diario antes de encontrarla
import { unlockFeat, unlockRoom } from "./useVisited"

export type Note = { at: [number, number, number]; es: string; en: string; hint: string; hintEn: string }
export const NOTE_NEAR = 2.6

export const NOTES: Record<string, Note> = {
  escalera: {
    at: [0.8, -1.4, 8.3],
    hint: "bajando, donde la escalera se hunde en las nubes.",
    hintEn: "going down, where the stairs sink into the clouds.",
    es: "subí cuarenta escalones y estaba más abajo que al principio. bajé y llegué arriba. dejé de contar. las puertas se abren solo para quien ya no busca la salida.",
    en: "i climbed forty steps and ended up lower than where i started. i went down and reached the top. i stopped counting. the doors only open for whoever stopped looking for the way out.",
  },
  isla: {
    at: [-3.6, 0.7, -1.5],
    hint: "del otro lado de la isla, lejos de la puerta.",
    hintEn: "on the far side of the island, away from the door.",
    es: "la tele nunca se apaga. no tiene enchufe. a veces pasa un canal que no existe, con el noticiero de un día que no ha llegado. la ballena sale a respirar siempre a la misma hora, como si alguien la esperara.",
    en: "the tv never turns off. it has no plug. sometimes it shows a channel that doesn't exist, with the news of a day that hasn't come yet. the whale comes up to breathe at the same hour, as if someone were waiting for it.",
  },
  cementerio: {
    at: [-3.8, 0.6, -1.6],
    hint: "entre las tumbas, detrás de la cripta.",
    hintEn: "among the graves, behind the crypt.",
    es: "ninguna lápida tiene nombre. cada noche alguien prende las velas y nadie lo ha visto llegar. si te quedas quieto un rato, una de las llamas se inclina hacia ti.",
    en: "no headstone has a name. every night someone lights the candles and nobody has seen them arrive. if you stay still for a while, one of the flames leans toward you.",
  },
  niebla: {
    at: [-8, 0.5, -66],
    hint: "cerca de la hoguera, un poco a la izquierda.",
    hintEn: "near the bonfire, a little to the left.",
    es: "no camines hacia los ojos. camina hacia el fuego. lo enorme no muerde: solo mira, y recuerda todo lo que ve. yo ya estoy en su memoria. tú también, desde que entraste.",
    en: "don't walk toward the eyes. walk toward the fire. the huge thing doesn't bite: it only watches, and remembers everything it sees. i'm already in its memory. so are you, since you came in.",
  },
  espectrograma: {
    at: [2.3, 1.1, -21.2],
    hint: "al final, sobre la última losa, lejos del portal.",
    hintEn: "at the end, on the last slab, away from the portal.",
    es: "cada plataforma guarda la nota de alguien que saltó antes. si te caes, el vacío se queda con la tuya. abajo no hay fondo: hay un coro.",
    en: "every platform keeps the note of someone who jumped before. if you fall, the void keeps yours. down there is no bottom: there is a choir.",
  },
  obby: {
    at: [-1.6, 0.5, -38.4],
    hint: "en la losa ancha donde empieza la primera subida.",
    hintEn: "on the wide slab where the first climb begins.",
    es: "conté las caídas hasta que perdí la cuenta. la losa siempre me devolvió. lo raro no es caer: es que alguien, cada vez, vuelva a encender la luz verde.",
    en: "i counted the falls until i lost count. the slab always gave me back. falling isn't the strange part: it's that someone, every time, turns the green light on again.",
  },
  orilla: {
    at: [-8.3, 0.5, -11.3],
    hint: "a la izquierda, casi donde rompen las olas.",
    hintEn: "to the left, almost where the waves break.",
    es: "no se sabe de dónde vino ni por qué estaba aquí. tampoco sabemos cómo terminó así. no sabemos a quiénes abandonó o si aún esperan que conteste sus plegarias.",
    en: "nobody knows where it came from or why it was here. we don't know how it ended up like this either. we don't know who it left behind, or if they still wait for it to answer their prayers.",
  },
  cresta: {
    at: [-2.4, 44, -125],
    hint: "en el mirador, a mitad de camino a la cumbre.",
    hintEn: "at the lookout, halfway to the summit.",
    es: "aquí arriba las nubes son el piso y los colores no se quedan quietos. si miras mucho rato el cielo cambia de idea. alguien construyó esta escalera para no tener que volver a bajar nunca.",
    en: "up here the clouds are the floor and the colors won't stay still. if you stare long enough the sky changes its mind. someone built these stairs so they'd never have to come down again.",
  },
  estudio: {
    at: [-2.8, 0.5, -1.9],
    hint: "en la esquina del fondo, a la izquierda del sampler.",
    hintEn: "in the back corner, left of the sampler.",
    es: "la radio se calla aquí porque le da vergüenza. los loops que dejas no se borran: se quedan sonando bajito cuando no hay nadie. de madrugada se oye uno que nadie grabó.",
    en: "the radio goes quiet here because it's shy. the loops you leave don't get erased: they keep playing softly when nobody's around. late at night you can hear one nobody recorded.",
  },
  navidad: {
    at: [-7.6, 0.5, -23.6],
    hint: "detrás del árbol, del lado del bosque.",
    hintEn: "behind the tree, on the forest side.",
    es: "la abuela decía que una hallaca bien amarrada guarda un deseo adentro. esta mesa lleva años puesta. las hallacas que se cocinan aquí las comen los que ya no están.",
    en: "grandma used to say a well-tied hallaca keeps a wish inside. this table has been set for years. the hallacas cooked here are eaten by the ones who are gone.",
  },
  desierto: {
    at: [-32.8, 0.5, -23.4],
    hint: "lejos, entre las dos pirámides pequeñas.",
    hintEn: "far off, between the two small pyramids.",
    es: "tres pirámides y ninguna tiene puerta. de noche caben tantas estrellas que el cielo pesa. la arena borra las huellas en segundos, como si nadie hubiera caminado nunca por aquí.",
    en: "three pyramids and none of them has a door. at night there are so many stars the sky gets heavy. the sand erases footprints in seconds, as if nobody had ever walked here.",
  },
  bodegon: {
    at: [1.5, 0.5, -10.5],
    hint: "junto a la mesa del fondo, donde está la partida.",
    hintEn: "by the back table, where the game is.",
    es: "la partida lleva años trancada y nadie se levanta de la mesa, aunque las sillas siempre están vacías. la cava nunca se queda sin frías. si oyes una ficha golpear la mesa, alguien acaba de pasar.",
    en: "the game has been locked for years and nobody leaves the table, though the chairs are always empty. the fridge never runs out of cold ones. if you hear a tile slap the table, someone just passed.",
  },
  valle: {
    at: [29.3, 0.7, -40],
    hint: "en la orilla derecha de la laguna, entre los frailejones.",
    hintEn: "on the right shore of the lagoon, among the frailejones.",
    es: "los frailejones crecen un centímetro por año. este tiene más años que el pueblo. la laguna es agua que fue nieve, y la nieve fue nube, y la nube fue alguien llorando en otra sala. por eso nunca se mueve: está esperando.",
    en: "frailejones grow one centimeter a year. this one is older than the town. the lagoon is water that was snow, and the snow was a cloud, and the cloud was someone crying in another room. that's why it never moves: it's waiting.",
  },
  rancho: {
    at: [-13.4, 1.9, -33.4],
    hint: "junto al edificio, del lado izquierdo.",
    hintEn: "by the building, on the left side.",
    es: "iba a ser un hotel. la selva llegó primero. en el tercer piso todavía hay una olla en el fogón y a veces humea. la neblina entra por las ventanas y se sienta en las sillas.",
    en: "it was going to be a hotel. the jungle got there first. on the third floor there's still a pot on the stove and sometimes it steams. the fog comes in through the windows and sits on the chairs.",
  },
  torre: {
    at: [-10, 0.5, -13.1],
    hint: "bajo el techo de la azotea, a la izquierda.",
    hintEn: "under the rooftop's roof, on the left.",
    es: "la torre nunca se terminó, pero la gente subió igual. desde aquí se ve el ávila y caracas abajo, prendida. cada ventana es una sala. algunas tienen la luz encendida aunque nadie viva ahí.",
    en: "the tower was never finished, but people moved in anyway. from here you see the ávila and caracas below, all lit up. every window is a room. some have the light on even though nobody lives there.",
  },
}

export const NOTE_IDS = Object.keys(NOTES)
export const noteKey = (scene: string) => `nota-${scene}`

// Guarda la nota en el diario y da los logros de las notas (la primera, la mitad, todas). true si es nueva
export const readNote = (scene: string, visited: string[]) => {
  if (!unlockRoom(noteKey(scene))) return false
  const n = NOTE_IDS.filter((id) => id === scene || visited.includes(noteKey(id))).length
  if (n >= 1) unlockFeat("nota")
  if (n >= NOTE_IDS.length / 2) unlockFeat("notas-mitad")
  if (n >= NOTE_IDS.length) unlockFeat("notas")
  return true
}
