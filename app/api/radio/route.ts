import { NextResponse } from "next/server"
import { GetObjectCommand, type S3Client } from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { Bucket, radioClient } from "./manifest.mjs"
import { KIND_BY_FOLDER, onAir, type Track } from "./schedule"

// Lo que está al aire en Tropicks FM. El catálogo (con la duración de cada archivo) es radio.json en el bucket,
// lo mantiene al día el aviso de RustFS (sync/route.ts) o `npm run radio:manifest`. El bucket es privado: se entrega
// una URL firmada del archivo que suena.

const s3 = radioClient()

type Entry = { key: string; dur: number; title?: string; artist?: string; added?: number; removed?: number }

let cache: { at: number; tracks: Track[] } | null = null
const loadTracks = async (client: S3Client) => {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return cache.tracks
  const res = await client.send(new GetObjectCommand({ Bucket, Key: "radio.json" }))
  const list: Entry[] = JSON.parse((await res.Body?.transformToString()) ?? "[]")
  const tracks = list.flatMap((e): Track[] => {
    const kind = KIND_BY_FOLDER[e.key.split("/")[0]]
    return kind && e.dur > 0 ? [{ key: e.key, kind, dur: e.dur, title: e.title ?? "", artist: e.artist ?? "", added: e.added, removed: e.removed }] : []
  })
  cache = { at: Date.now(), tracks }
  return tracks
}

const noStore = { "Cache-Control": "no-store" }

export async function GET() {
  if (!s3) return NextResponse.json({ ok: false }, { status: 503, headers: noStore })
  try {
    const now = Date.now()
    const air = onAir(await loadTracks(s3), now)
    if (!air) return NextResponse.json({ ok: false }, { status: 503, headers: noStore })
    const { key, kind, title, artist } = air.track
    const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket, Key: key }), { expiresIn: 6 * 3600 })
    // Como en la radio de verdad, el visor solo nombra las canciones; lo demás muestra solo la emisora
    const named = kind === "song"
    return NextResponse.json(
      // id: el archivo, para que web-scrobbler reconozca el mismo tema la próxima vez (ver MusicBar)
      { url, kind, id: named ? key : "", title: named ? title : "", artist: named ? artist : "", start: air.start, end: air.end, now },
      { headers: noStore },
    )
  } catch (e) {
    console.error("[radio]", e)
    return NextResponse.json({ ok: false }, { status: 502, headers: noStore })
  }
}
