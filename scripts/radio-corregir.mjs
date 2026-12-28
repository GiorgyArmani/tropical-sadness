// Pasa a radio.json (en el bucket) los artistas y títulos de radio-correcciones.json que tengan "ok": true.
// No toca los mp3: la corrección dura mientras no se vuelva a subir el archivo.
// npm run radio:corregir                 solo muestra lo que cambiaría
// npm run radio:corregir -- --aplicar    lo guarda (antes deja una copia de radio.json en la carpeta temporal)
import { readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"
import { Bucket, radioClient } from "../app/api/radio/manifest.mjs"

const client = radioClient()
if (!client) throw new Error("Falta RADIO_S3_ENDPOINT (y RADIO_S3_KEY / RADIO_S3_SECRET) en .env o .env.local")
const fixes = JSON.parse(readFileSync(new URL("./radio-correcciones.json", import.meta.url), "utf8"))
const res = await client.send(new GetObjectCommand({ Bucket, Key: "radio.json" }))
const before = await res.Body.transformToString()
const list = JSON.parse(before)

let changed = 0
let same = 0
for (const f of fixes.filter((f) => f.ok)) {
  const e = list.find((e) => e.key === f.key && !e.removed)
  if (!e) console.log(`  ✗ ya no está: ${f.key}`)
  else if (!f.title) console.log(`  ✗ sin título: ${f.key}`)
  else if (e.artist === f.artist && e.title === f.title) same++
  else if (`${e.artist} | ${e.title}` !== f.antes) console.log(`  ✗ cambió desde que se hizo la lista, se deja: ${f.key} (${e.artist} | ${e.title})`)
  else {
    console.log(`  ${f.antes}  ->  ${f.artist} | ${f.title}`)
    e.artist = f.artist
    e.title = f.title
    changed++
  }
}
console.log(`${changed} por cambiar, ${same} ya estaban, ${fixes.filter((f) => !f.ok).length} sin aprobar ("ok": false)`)

if (process.argv.includes("--aplicar") && changed) {
  const copy = join(tmpdir(), `radio-${Date.now()}.json`)
  writeFileSync(copy, before)
  await client.send(new PutObjectCommand({ Bucket, Key: "radio.json", Body: JSON.stringify(list), ContentType: "application/json" }))
  console.log(`Guardado. Copia del anterior: ${copy}`)
} else if (changed) console.log("No se guardó nada. Para guardarlo: npm run radio:corregir -- --aplicar")
