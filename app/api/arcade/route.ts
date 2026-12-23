import { createClient } from "@supabase/supabase-js"
import { NextResponse, type NextRequest } from "next/server"
import { dayOf, replayObby, timeScore } from "../../../components/ascii3d/obby"
import { replay } from "../../../server/rooms/ladrillos.js"

// Anota una partida de ladrillos o una carrera del obby en su tabla (lo pide components/arcade/records.ts). El navegador no
// manda su puntaje: manda la semilla y las jugadas (en el obby, sus movimientos), y aquí se repiten para saber cuánto vale. Quién es lo dice Supabase con la sesión de quien llama.
// La tabla (supabase/arcade.sql) solo acepta puntajes con SUPABASE_SERVICE_ROLE_KEY, que nunca llega al navegador

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const MAX_BODY = 2_000_000 // letras: horas de ladrillos, más de una hora de obby

const EARLY = 10 * 60_000 // ms que puede ir adelantado el reloj de quien juega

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
  let body: Record<string, unknown> | null = null
  try {
    body = JSON.parse(text)
  } catch {}
  const game = body?.game === "obby" ? "obby" : "ladrillos"
  let score: number | null
  let day: number | undefined // la tabla del obby es una por día
  if (game === "obby") {
    const run = replayObby(body!)
    // Vale la de hoy, o la de ayer: quien llega sin cuenta puede crearla y anotarla después
    const now = Date.now()
    if (!run || (body!.t0 as number) + run.ms > now + EARLY || dayOf(now) - run.day > 1) return no(400)
    score = timeScore(run.ms)
    day = run.day
  } else {
    if (!Number.isInteger(body?.seed) || typeof body?.ops !== "string") return no(400)
    score = replay(body.seed as number, body.ops)
  }
  if (!score) return no(400)

  const { error } = await sb.rpc("arcade_anotar", { g: game, s: score, uid: user.id, d: day })
  if (error) console.error("[arcade]", error.message)
  return error ? no(502) : NextResponse.json({ ok: true, score })
}
