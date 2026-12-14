// radio.json: el catálogo de la radio en el bucket, cada audio con su duración, título y artista.
// Lo actualizan `npm run radio:manifest` (scripts/radio-manifest.mjs) y el aviso de RustFS al subir algo (sync/route.ts).
// Es JS y no TS para que el script lo pueda importar con node a secas.
import { GetObjectCommand, PutObjectCommand, S3Client, paginateListObjectsV2 } from "@aws-sdk/client-s3"
import { parseStream } from "music-metadata"

export const Bucket = process.env.RADIO_S3_BUCKET || "tropicasad-songs"

// null si faltan las variables RADIO_S3_*
export const radioClient = () => {
  const env = process.env
  if (!env.RADIO_S3_ENDPOINT) return null
  return new S3Client({
    endpoint: env.RADIO_S3_ENDPOINT,
    region: env.RADIO_S3_REGION || "us-east-1",
    forcePathStyle: true, // RustFS sirve los buckets en la ruta, no en subdominios
    credentials: { accessKeyId: env.RADIO_S3_KEY ?? "", secretAccessKey: env.RADIO_S3_SECRET ?? "" },
  })
}

// "Artista - Título.mp3" cuando el archivo no trae etiquetas
const fromName = (key) => {
  const name = key.split("/").pop().replace(/\.[^.]+$/, "")
  const [artist, ...rest] = name.split(" - ")
  return rest.length ? { title: rest.join(" - "), artist } : { title: name, artist: "" }
}

// Lista el bucket, mide solo lo nuevo o cambiado (compara el ETag con el radio.json anterior) y guarda radio.json.
// Cada audio lleva cuándo entró (added) y lo borrado queda marcado con cuándo salió (removed), sin sacarlo de la lista:
// así la programación ya armada (schedule.ts) no cambia hacia atrás y la radio no salta al subir o borrar algo
// Nada de lo anterior se pierde ni cambia de duración: la programación se arma desde ANCHOR con todo lo que hubo, y
// tocar el pasado la corre entera (eso sí resetea la radio)
export async function syncManifest(client, log = console.log) {
  const prevList = []
  const old = new Map() // lo vigente, por key + etag
  const kept = new Set()
  let hadList = false
  try {
    const res = await client.send(new GetObjectCommand({ Bucket, Key: "radio.json" }))
    for (const e of JSON.parse(await res.Body.transformToString())) {
      prevList.push(e)
      if (!e.removed) old.set(e.key + e.etag, e)
    }
    hadList = true
  } catch (e) {
    // Un fallo de red no es "no hay lista": seguir sin ella borraría las fechas y movería toda la programación
    if (e?.name !== "NoSuchKey") throw e
    log("sin radio.json previo: se mide todo")
  }
  const now = Date.now()

  const objects = []
  for await (const page of paginateListObjectsV2({ client }, { Bucket })) {
    for (const o of page.Contents ?? []) if (/\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i.test(o.Key)) objects.push(o)
  }

  const out = []
  let fresh = 0
  const measure = async (o) => {
    const prev = old.get(o.Key + o.ETag)
    if (prev) {
      kept.add(prev)
      return out.push(prev)
    }
    // Lo nuevo, y lo reemplazado con el mismo nombre (la versión vieja queda como borrada), entra ahora.
    // En la primera lista todo está desde siempre
    const added = hadList ? now : undefined
    try {
      const { Body } = await client.send(new GetObjectCommand({ Bucket, Key: o.Key }))
      const meta = await parseStream(Body, { path: o.Key, size: o.Size }, { duration: true })
      Body.destroy?.()
      const dur = meta.format.duration
      if (!dur) throw new Error("sin duración")
      const guess = fromName(o.Key)
      out.push({
        key: o.Key,
        etag: o.ETag,
        dur: Math.round(dur * 1000) / 1000,
        title: meta.common.title || guess.title,
        artist: meta.common.artist || guess.artist,
        ...(added === undefined ? {} : { added }),
      })
    } catch (e) {
      log(`  ✗ ${o.Key}: ${e.message}`)
    }
    if (++fresh % 10 === 0) log(`  ${fresh} medidos`)
  }

  // Seis descargas a la vez
  const queue = [...objects]
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (queue.length) await measure(queue.shift())
    }),
  )

  // Lo que ya no está en el bucket (o se reemplazó) queda, marcado con cuándo salió
  for (const e of prevList) if (e.removed) out.push(e)
  else if (!kept.has(e)) out.push({ ...e, removed: now })

  out.sort((a, b) => a.key.localeCompare(b.key))
  await client.send(new PutObjectCommand({ Bucket, Key: "radio.json", Body: JSON.stringify(out), ContentType: "application/json" }))

  const byFolder = {}
  for (const e of out) if (!e.removed) byFolder[e.key.split("/")[0]] = (byFolder[e.key.split("/")[0]] ?? 0) + 1
  return { total: out.length, audios: objects.length, fresh, byFolder }
}
