// Glifos pixel-art de 8×8 de un solo color (flechas, cerrar, posturas). Los íconos a color son OsIcon

const PATHS = {
  play: "M2 0h2v8H2zM4 1h1v6H4zM5 2h1v4H5zM6 3h1v2H6z",
  pause: "M1 1h2v6H1zM5 1h2v6H5z",
  next: "M1 1h1v6H1zM2 2h1v4H2zM3 3h1v2H3zM5 1h2v6H5z",
  prev: "M1 1h2v6H1zM6 1h1v6H6zM5 2h1v4H5zM4 3h1v2H4z",
  left: "M5 0h1v8H5zM4 1h1v6H4zM3 2h1v4H3zM2 3h1v2H2z",
  right: "M2 0h1v8H2zM3 1h1v6H3zM4 2h1v4H4zM5 3h1v2H5z",
  up: "M0 5h8v1H0zM1 4h6v1H1zM2 3h4v1H2zM3 2h2v1H3z",
  down: "M0 2h8v1H0zM1 3h6v1H1zM2 4h4v1H2zM3 5h2v1H3z",
  sound: "M0 3h1v2H0zM1 2h1v4H1zM2 1h2v6H2zM5 2h1v1H5zM5 5h1v1H5zM6 3h1v2H6z",
  mute: "M0 3h1v2H0zM1 2h1v4H1zM2 1h2v6H2zM5 2h1v1H5zM7 2h1v1H7zM6 3h1v2H6zM5 5h1v1H5zM7 5h1v1H7z",
  min: "M1 5h6v2H1z",
  max: "M1 1h6v2H1zM1 3h1v4H1zM6 3h1v4H6zM2 6h4v1H2z",
  close: "M1 1h1v1H1zM6 1h1v1H6zM2 2h1v1H2zM5 2h1v1H5zM3 3h2v2H3zM2 5h1v1H2zM5 5h1v1H5zM1 6h1v1H1zM6 6h1v1H6z",
  chat: "M0 1h8v5H0zM1 6h2v1H1zM1 7h1v1H1z",
  turn: "M2 0h4v1H2zM1 1h1v1H1zM6 1h1v1H6zM0 2h1v4H0zM5 2h3v1H5zM6 3h1v1H6zM7 5h1v1H7zM1 6h1v1H1zM6 6h1v1H6zM2 7h4v1H2z",
  person: "M3 0h2v2H3zM2 2h4v1H2zM1 3h1v1H1zM6 3h1v1H6zM3 3h2v2H3zM2 5h1v3H2zM5 5h1v3H5z",
  run: "M4 0h2v2H4zM2 2h3v1H2zM6 2h1v1H6zM1 3h1v1H1zM4 3h2v1H4zM3 4h2v1H3zM2 5h1v1H2zM5 5h1v1H5zM1 6h1v1H1zM6 6h1v1H6zM0 7h1v1H0z",
  crouch: "M3 1h2v2H3zM2 3h4v1H2zM1 4h1v1H1zM3 4h2v1H3zM2 5h4v1H2zM5 6h1v1H5zM2 7h4v1H2z",
  sit: "M2 1h2v2H2zM2 3h2v3H2zM4 4h1v1H4zM2 6h6v1H2zM7 5h1v1H7z",
  wave: "M2 0h2v2H2zM6 0h1v1H6zM5 1h1v2H5zM1 2h4v1H1zM0 3h1v2H0zM2 3h2v2H2zM1 5h1v3H1zM4 5h1v3H4z",
  dance: "M3 0h2v2H3zM1 0h1v2H1zM2 2h4v1H2zM6 3h1v1H6zM3 3h2v2H3zM2 5h1v2H2zM1 7h1v1H1zM5 5h1v3H5z",
  cheer: "M0 0h1v1H0zM7 0h1v1H7zM1 1h1v2H1zM6 1h1v2H6zM3 1h2v2H3zM2 3h4v1H2zM3 4h2v1H3zM2 5h1v3H2zM5 5h1v3H5z",
  eye: "M2 2h4v1H2zM1 3h1v1H1zM6 3h1v1H6zM3 3h2v2H3zM0 4h1v1H0zM7 4h1v1H7zM1 5h1v1H1zM6 5h1v1H6zM2 6h4v1H2z",
  firework: "M0 0h1v1H0zM3 0h2v2H3zM7 0h1v1H7zM1 1h1v1H1zM6 1h1v1H6zM2 2h1v1H2zM5 2h1v1H5zM0 3h2v2H0zM6 3h2v2H6zM2 5h1v1H2zM5 5h1v1H5zM1 6h1v1H1zM3 6h2v2H3zM6 6h1v1H6zM0 7h1v1H0zM7 7h1v1H7z",
} as const

export type PixelIconName = keyof typeof PATHS

export default function PixelIcon({ name, className = "h-3 w-3" }: { name: PixelIconName; className?: string }) {
  return (
    <svg viewBox="0 0 8 8" className={className} shapeRendering="crispEdges" fill="currentColor" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
