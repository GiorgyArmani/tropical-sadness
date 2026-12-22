import { createClient } from "@supabase/supabase-js"
import { NextResponse, type NextRequest } from "next/server"
import { replay } from "../../../server/rooms/ladrillos.js"

// Anota una partida de ladrillos en la tabla (lo pide components/arcade/records.ts). El navegador no manda su puntaje: manda
// la semilla y las jugadas, y aquí se repiten para saber cuánto vale. Quién es lo dice Supabase con la sesión de quien llama.
// La tabla (supabase/arcade.sql) solo acepta puntajes con SUPABASE_SERVICE_ROLE_KEY, que nunca llega al navegador

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const MAX_BODY = 500_000 // letras: horas de partida

const no = (status: number) => NextResponse.json({ ok: false }, { status })

export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /i, "")
  if (!token) return no(401)
  if (!SUPABASE_URL || !SERVICE_KEY) return no(503)
  const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { user } = (await sb.auth.getUser(token)).data
  if (!user) return no(401)

  const text = await request.text()
  if (text.length > MAX_BODY) return no(413)
  let body: { seed?: unknown; ops?: unknown } | null = null
  try {
    body = JSON.parse(text)
  } catch {}
  if (!Number.isInteger(body?.seed) || typeof body?.ops !== "string") return no(400)
  const score = replay(body.seed as number, body.ops)
  if (!score) return no(400)

  const { error } = await sb.rpc("arcade_anotar", { g: "ladrillos", s: score, uid: user.id })
  if (error) console.error("[arcade]", error.message)
  return error ? no(502) : NextResponse.json({ ok: true, score })
}
