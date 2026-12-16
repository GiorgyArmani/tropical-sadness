// La cabeza del avatar de /3d sale de un modelo de verdad: este script lee un VRM (VRoid), toma la piel de la
// cabeza y el cuello y la guarda como un volumen de distancias (a cada punto de una rejilla, cuánto falta para
// tocar la piel; negativo adentro). El motor lee ese volumen en vez de armar la cabeza con elipses.
// npm run avatar:head  (o: node scripts/bake-avatar-head.mjs "public/models/otro.vrm")
import { readFileSync, writeFileSync } from "node:fs"
import { basename } from "node:path"

const src = process.argv[2] ?? "public/models/giorgy armani.vrm"
const out = "components/ascii3d/engine/avatarHead.ts"
const HEIGHT = 1.657 // el alto de la piel del avatar (hasta la coronilla): el modelo se lleva a esa escala
const STEP = 0.006 // la rejilla, en metros
const RANGE = 0.04 // las distancias se guardan entre -RANGE y RANGE (un byte)
const MIN = [0, 1.33, -0.126] // solo la mitad x >= 0: la cabeza es simétrica y el motor ya espeja
const MAX = [0.132, 1.672, 0.126]
const COLS = 8 // el volumen va en una imagen plana: las rebanadas en z, una al lado de la otra

const buf = readFileSync(src)
const jsonLen = buf.readUInt32LE(12)
const gltf = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen))
const bin = 20 + jsonLen + 8
const accessor = (i) => {
  const a = gltf.accessors[i]
  const bv = gltf.bufferViews[a.bufferView]
  return { a, at: bin + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), stride: bv.byteStride ?? 0 }
}
const positions = (i) => {
  const { a, at, stride } = accessor(i)
  const p = new Float32Array(a.count * 3)
  for (let k = 0; k < a.count; k++) for (let j = 0; j < 3; j++) p[k * 3 + j] = buf.readFloatLE(at + k * (stride || 12) + j * 4)
  return p
}
const indices = (i) => {
  const { a, at } = accessor(i)
  const read = { 5121: (o) => buf.readUInt8(o), 5123: (o) => buf.readUInt16LE(o), 5125: (o) => buf.readUInt32LE(o) }[a.componentType]
  const size = { 5121: 1, 5123: 2, 5125: 4 }[a.componentType]
  return Array.from({ length: a.count }, (_, k) => read(at + k * size))
}

// La piel (cara y cuerpo). Los ojos van aparte en el modelo: su blanco tapa el hueco de la cuenca
const raw = []
let top = 0
for (const mesh of gltf.meshes)
  for (const pr of mesh.primitives) {
    const name = gltf.materials[pr.material].name
    if (!/SKIN|EyeWhite/.test(name)) continue
    const p = positions(pr.attributes.POSITION)
    const ix = indices(pr.indices)
    for (let k = 0; k < ix.length; k += 3) raw.push([0, 1, 2].map((j) => [p[ix[k + j] * 3], p[ix[k + j] * 3 + 1], p[ix[k + j] * 3 + 2]]))
    if (/SKIN/.test(name)) for (let k = 1; k < p.length; k += 3) top = Math.max(top, p[k])
  }
const K = HEIGHT / top
// (del cuello para arriba, con margen: el borde abierto de abajo queda lejos del volumen)
const tris = raw.map((t) => t.map((v) => v.map((c) => c * K))).filter((t) => Math.max(t[0][1], t[1][1], t[2][1]) > MIN[1] - 0.15)
console.log(`${basename(src)}: escala x${K.toFixed(4)}, ${tris.length} triángulos de cabeza y cuello`)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a) => Math.sqrt(dot(a, a))

// Distancia de un punto a un triángulo (Ericson, Real-Time Collision Detection)
const distTri = (p, [a, b, c]) => {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a)
  const d1 = dot(ab, ap), d2 = dot(ac, ap)
  if (d1 <= 0 && d2 <= 0) return len(ap)
  const bp = sub(p, b)
  const d3 = dot(ab, bp), d4 = dot(ac, bp)
  if (d3 >= 0 && d4 <= d3) return len(bp)
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return len(sub(ap, ab.map((x) => (x * d1) / (d1 - d3))))
  const cp = sub(p, c)
  const d5 = dot(ab, cp), d6 = dot(ac, cp)
  if (d6 >= 0 && d5 <= d6) return len(cp)
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return len(sub(ap, ac.map((x) => (x * d2) / (d2 - d6))))
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6))
    return len(sub(bp, sub(c, b).map((x) => x * w)))
  }
  const n = cross(ab, ac)
  return Math.abs(dot(ap, n)) / len(n)
}
// Cuánto envuelve la malla al punto (1 adentro, 0 afuera): vale aunque la malla tenga huecos, como las
// cuencas de los ojos o el corte del cuello. Ángulo sólido de cada triángulo (van Oosterom y Strackee)
const winding = (p) => {
  let w = 0
  for (const t of tris) {
    const a = sub(t[0], p), b = sub(t[1], p), c = sub(t[2], p)
    const la = len(a), lb = len(b), lc = len(c)
    w += 2 * Math.atan2(dot(a, cross(b, c)), la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb)
  }
  return w / (4 * Math.PI)
}
const inside = Math.sign(winding([0, 1.54, 0])) // el sentido de los triángulos, medido en el centro de la cabeza

// Los triángulos, repartidos en casilleros de RANGE: la distancia solo mira los vecinos
const bins = new Map()
const key = (i, j, k) => `${i},${j},${k}`
for (const t of tris) {
  const lo = [0, 1, 2].map((j) => Math.floor(Math.min(t[0][j], t[1][j], t[2][j]) / RANGE) - 1)
  const hi = [0, 1, 2].map((j) => Math.floor(Math.max(t[0][j], t[1][j], t[2][j]) / RANGE) + 1)
  for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) {
    const id = key(i, j, k)
    if (!bins.has(id)) bins.set(id, [])
    bins.get(id).push(t)
  }
}
const signed = (p) => {
  let d = RANGE
  for (const t of bins.get(key(...p.map((c) => Math.floor(c / RANGE)))) ?? []) d = Math.min(d, distTri(p, t))
  return winding(p) * inside > 0.5 ? -d : d
}

const n = [0, 1, 2].map((j) => Math.round((MAX[j] - MIN[j]) / STEP) + 1)
const rows = Math.ceil(n[2] / COLS)
const data = new Uint8Array(COLS * n[0] * rows * n[1]).fill(255)
let odd = 0
for (let k = 0; k < n[2]; k++) {
  for (let j = 0; j < n[1]; j++)
    for (let i = 0; i < n[0]; i++) {
      const p = [MIN[0] + i * STEP, MIN[1] + j * STEP, MIN[2] + k * STEP]
      const d = signed(p)
      // (la otra mitad debería dar lo mismo: se cuenta cuánto se aparta)
      if (i > 0 && (i + j + k) % 37 === 0 && Math.abs(signed([-p[0], p[1], p[2]]) - d) > 0.004) odd++
      data[((Math.floor(k / COLS) * n[1] + j) * COLS + (k % COLS)) * n[0] + i] = Math.round(255 * Math.min(Math.max(0.5 + d / (2 * RANGE), 0), 1))
    }
  process.stdout.write(`\rrebanada ${k + 1} de ${n[2]}`)
}
console.log(`\n${n.join(" x ")} puntos, ${data.length} bytes; puntos de prueba donde las dos mitades difieren más de 4 mm: ${odd}`)

// El corte por el medio de la cabeza (x = 0), para ver de un vistazo que salió una cabeza: la cara mira a la izquierda
for (let j = n[1] - 1; j >= 0; j -= 2) {
  let line = ""
  for (let k = 0; k < n[2]; k++) line += data[((Math.floor(k / COLS) * n[1] + j) * COLS + (k % COLS)) * n[0]] < 128 ? "#" : "."
  console.log(line)
}

writeFileSync(
  out,
  `// Generado por scripts/bake-avatar-head.mjs desde ${basename(src)}: no editar a mano (npm run avatar:head)
// La piel de la cabeza y el cuello del modelo como volumen de distancias: nx x ny x nz puntos cada step metros
// desde min (solo la mitad x >= 0), un byte por punto (0 = range adentro, 255 = range afuera), las rebanadas
// en z en una imagen de cols columnas. Lo lee avatars.ts
export const AVATAR_HEAD = {
  nx: ${n[0]},
  ny: ${n[1]},
  nz: ${n[2]},
  cols: ${COLS},
  min: [${MIN.join(", ")}],
  step: ${STEP},
  range: ${RANGE},
  data: "${Buffer.from(data).toString("base64")}",
}
`,
)
console.log(`escrito ${out}`)
