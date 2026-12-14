// node --test app/api/radio/manifest.test.mjs
import { test } from "node:test"
import assert from "node:assert/strict"
import { PassThrough } from "node:stream"
import { S3Client } from "@aws-sdk/client-s3"
import { syncManifest } from "./manifest.mjs"

// Un WAV mudo de `sec` segundos (8 kHz, 8 bits, mono): music-metadata le saca la duración
const wav = (sec) => {
  const n = 8000 * sec
  const b = Buffer.alloc(44 + n, 128)
  b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28)
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40)
  return b
}

// Un bucket en memoria que responde a lo que usa syncManifest (S3Client de verdad: el paginador lo pide)
const bucket = (files, json, failRead = false) => Object.assign(new S3Client({ region: "x", credentials: { accessKeyId: "x", secretAccessKey: "x" } }), {
  files,
  json,
  async send(cmd) {
    const name = cmd.constructor.name
    const { Key } = cmd.input
    if (name === "ListObjectsV2Command") return { Contents: Object.entries(this.files).map(([k, f]) => ({ Key: k, ETag: f.etag, Size: f.data.length })) }
    if (name === "PutObjectCommand") return void (this.json = cmd.input.Body)
    if (Key === "radio.json") {
      if (failRead) throw Object.assign(new Error("timeout"), { name: "TimeoutError" })
      if (!this.json) throw Object.assign(new Error("no"), { name: "NoSuchKey" })
      return { Body: { transformToString: async () => this.json } }
    }
    const body = new PassThrough() // como el Body de S3 (Readable.from no le sirve a music-metadata)
    body.end(this.files[Key].data)
    return { Body: body }
  },
})

test("subir, reemplazar y borrar no toca lo anterior", async () => {
  const b = bucket({ "songs192kbps/a.wav": { etag: "1", data: wav(2) }, "songs192kbps/b.wav": { etag: "1", data: wav(3) } })
  await syncManifest(b, () => {})
  const first = JSON.parse(b.json)
  assert.ok(first.every((e) => e.added === undefined)) // la primera lista: desde siempre

  b.files["songs192kbps/c.wav"] = { etag: "1", data: wav(1) } // nuevo
  b.files["songs192kbps/a.wav"] = { etag: "2", data: wav(4) } // reemplazado, otra duración
  delete b.files["songs192kbps/b.wav"] // borrado
  await syncManifest(b, () => {})
  const l = JSON.parse(b.json)
  const a = l.filter((e) => e.key.endsWith("a.wav"))
  // La versión vieja sigue con su duración, marcada como salida; la nueva entra ahora
  assert.deepEqual(a.map((e) => [e.dur, !!e.removed, e.added !== undefined]).sort(), [[2, true, false], [4, false, true]])
  assert.ok(l.find((e) => e.key.endsWith("b.wav")).removed)
  assert.ok(l.find((e) => e.key.endsWith("c.wav")).added)

  // Otra pasada sin cambios deja la lista igual
  await syncManifest(b, () => {})
  assert.deepEqual(JSON.parse(b.json), l)
})

test("si no se puede leer radio.json, no lo pisa", async () => {
  const b = bucket({ "songs192kbps/a.wav": { etag: "1", data: wav(2) } }, "[]", true)
  await assert.rejects(syncManifest(b, () => {}), /timeout/)
  assert.equal(b.json, "[]")
})
