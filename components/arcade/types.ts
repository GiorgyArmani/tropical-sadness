// Lo que comparten la ventana del arcade (ArcadeGame) y sus juegos: el tamaño de la pantalla y cómo se habla con un juego
export const W = 160
export const H = 144

export type Input = {
  left: boolean
  right: boolean
  up: boolean
  down: boolean
  fire: boolean
  aim: { x: number; y: number } | null // adónde apunta el mouse o el último toque, en píxeles del juego
}
export type Sound = "shot" | "hit" | "boom" | "lose" | "win"
// Lo que un duelo le da al juego: la semilla de las piezas, las filas que mandó el rival y todavía no suben, y su pozo (una letra
// por casilla, por filas, "." vacía). Con cada pieza fijada, el juego entrega sus jugadas y cuántas de esas filas subieron
export type Versus = { seed: () => number; pending: () => number; foe: () => string; sent: (ops: string, garbage: number) => void }
// Una partida para repetirla en el servidor (server/rooms/ladrillos.js)
export type Run = { seed: number; ops: string }
export type Game = {
  step: (dt: number, input: Input) => void
  draw: (g: CanvasRenderingContext2D) => void
  score: () => number
  over: () => boolean
  status: () => string // lo que va al lado de los puntos (vidas, ronda)
  run?: () => Run // solo los juegos con tabla de puntajes
}
