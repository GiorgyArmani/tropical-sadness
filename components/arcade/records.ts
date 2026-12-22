// La tabla de puntajes del arcade (supabase/arcade.sql): los diez mejores, uno por cuenta
import { account } from "../profile"
import { getClient } from "../supabase"

export type Top = { nick: string; score: number }[]

// null: no se pudo (sin red, sin claves o sin el SQL): la tabla no se muestra
export const readTop = async (game: string): Promise<Top | null> => {
  const sb = await getClient()
  const { data, error } = sb ? await sb.rpc("arcade_top", { g: game }) : { data: null, error: true }
  return error ? null : (data as Top)
}
// Anota el puntaje si hay cuenta. "saved", "anon" (sin cuenta no se guarda) o "error"
export const saveScore = async (game: string, score: number) => {
  if (!(await account())) return "anon"
  const sb = await getClient()
  return !sb || (await sb.rpc("arcade_anotar", { g: game, s: score })).error ? "error" : "saved"
}
