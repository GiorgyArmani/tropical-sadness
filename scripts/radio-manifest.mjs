// Arma radio.json en el bucket de la radio a mano (normalmente lo hace solo el aviso de RustFS, ver app/api/radio/sync).
// npm run radio:manifest
import { radioClient, syncManifest } from "../app/api/radio/manifest.mjs"

const client = radioClient()
if (!client) throw new Error("Falta RADIO_S3_ENDPOINT (y RADIO_S3_KEY / RADIO_S3_SECRET) en .env o .env.local")
const r = await syncManifest(client)
console.log(`radio.json: ${r.total} de ${r.audios} audios (${r.fresh} nuevos)`, r.byFolder)
