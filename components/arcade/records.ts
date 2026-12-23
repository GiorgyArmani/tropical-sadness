// Las tablas del arcade y del obby (supabase/arcade.sql): los diez mejores, uno por cuenta
import { account } from "../profile"
import { getClient } from "../supabase"
import type { ObbyRun } from "../ascii3d/obby"
import type { Run } from "./types"

export type Top = { nick: string; score: number }[]

// null: no se pudo (sin red, sin claves o sin el SQL): la tabla no se muestra
export const readTop = async (game: string): Promise<Top | null> => {
  const sb = await getClient()
  const { data, error } = sb ? await sb.rpc("arcade_top", { g: game }) : { data: null, error: true }
  return error ? null : (data as Top)
}
// Anota una partida si hay cuenta: la web la repite para saber cuánto vale (app/api/arcade). "saved", "anon" (sin cuenta no
// se guarda) o "error"
export const saveScore = async (run: Run | ({ game: "obby" } & ObbyRun)) => {
  if (!(await account())) return "anon"
  const sb = await getClient()
  const session = sb ? (await sb.auth.getSession()).data.session : null
  if (!session) return "error"
  const res = await fetch("/api/arcade", {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify(run),
  })
  return res.ok ? "saved" : "error"
}
