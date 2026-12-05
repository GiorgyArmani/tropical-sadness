import { NextResponse, type NextRequest } from "next/server"
import { radioClient, syncManifest } from "../manifest.mjs"

// RustFS avisa aquí (Eventos del Bucket -> webhook) cada vez que se sube o se borra algo en el bucket de la radio.
// El aviso solo dispara la sincronización: se vuelve a listar todo y se mide lo nuevo, así no importa qué archivo fue.
// Lo protege RADIO_SYNC_TOKEN: RustFS lo manda como Authorization (o en ?token= si el webhook no deja poner encabezados)

export const maxDuration = 300 // subir un álbum entero = varias descargas para medir

export async function POST(request: NextRequest) {
  const token = process.env.RADIO_SYNC_TOKEN
  const auth = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? request.nextUrl.searchParams.get("token")
  if (!token || auth !== token) return NextResponse.json({ ok: false }, { status: 401 })

  // Guardar radio.json también genera un aviso: si solo trae ese archivo se ignora, si no sería un ciclo sin fin
  const event = await request.json().catch(() => null)
  const keys: string[] = (event?.Records ?? []).map((r: { s3?: { object?: { key?: string } } }) =>
    decodeURIComponent(r.s3?.object?.key ?? "").replace(/\+/g, " "),
  )
  if (keys.length && keys.every((k) => k === "radio.json")) return NextResponse.json({ ok: true, skipped: true })

  const client = radioClient()
  if (!client) return NextResponse.json({ ok: false }, { status: 503 })
  try {
    const r = await syncManifest(client, (m: string) => console.log("[radio sync]", m))
    console.log("[radio sync]", r)
    return NextResponse.json({ ok: true, ...r })
  } catch (e) {
    console.error("[radio sync]", e)
    return NextResponse.json({ ok: false }, { status: 502 })
  }
}
