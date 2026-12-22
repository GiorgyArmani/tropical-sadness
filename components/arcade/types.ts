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
// Lo que un duelo le da al juego: mandarle filas al rival, recoger las que él mandó, mostrarle el pozo propio y ver el suyo
// (los pozos: una letra por casilla, por filas, "." vacía)
export type Versus = { attack: (n: number) => void; take: () => number; pending: () => number; show: (board: string) => void; foe: () => string }
export type Game = {
  step: (dt: number, input: Input) => void
  draw: (g: CanvasRenderingContext2D) => void
  score: () => number
  over: () => boolean
  status: () => string // lo que va al lado de los puntos (vidas, ronda)
}
