"use client"

import { useState, type FormEvent } from "react"
import { RADIO_NAME, useOnAir } from "./MusicBar"
import { NICK_LEN, cleanNick } from "./ChatRoom"
import OsIcon from "./OsIcon"
import { setLang, useLang } from "./lang"
import { ACCOUNT_STATUS, ACCOUNT_STATUS_EN, changeNick, sendReset, signIn } from "./profile"
import { HAS_SUPABASE } from "./supabase"

// Pantalla de entrada, como el inicio de sesión de Windows: eliges tu nombre para el chat y te
// conectas a la radio, que ya está sonando. Quien ya tiene cuenta entra con su email y contraseña: su
// nick y su avatar bajan solos (profile.ts) y la pantalla se cierra al llegar el nick
export default function RadioGate({ onLogin }: { onLogin: () => void }) {
  const [draft, setDraft] = useState("")
  const [login, setLogin] = useState(false)
  const [email, setEmail] = useState("")
  const [pass, setPass] = useState("")
  const [status, setStatus] = useState<keyof typeof ACCOUNT_STATUS | "named" | null>(null)
  const lang = useLang()
  const t = (es: string, en: string) => (lang === "en" ? en : es)
  const air = useOnAir()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (status === "sending") return
    if (!login) {
      const n = cleanNick(draft)
      if (!n) return
      onLogin() // la radio arranca dentro del click; el nombre se comprueba después
      setStatus("sending")
      // Libre: queda guardado y la pantalla se cierra sola. Con dueño: se elige otro
      if ((await changeNick(n)) === "taken") setStatus("taken")
      return
    }
    onLogin() // dentro del click: así el navegador deja arrancar la radio
    setStatus("sending")
    const r = await signIn(email.trim(), pass)
    if (r !== "in") return setStatus(r)
    // Adentro. Si la cuenta tiene nick, la pantalla se cierra sola; si no, se elige uno
    setLogin(false)
    setStatus("named")
  }
  const forgot = async () => {
    if (status === "sending") return
    if (!email.trim()) return setStatus("email")
    setStatus("sending")
    setStatus(await sendReset(email.trim()))
  }
  const toggle = () => {
    setLogin(!login)
    setStatus(null)
  }

  return (
    <div className="ts-dither fixed inset-0 z-50 flex items-center justify-center px-4">
      <form onSubmit={submit} aria-label={`Conectarse a ${RADIO_NAME}`} className="ts-win ts-win--float ts-os w-full max-w-sm">
        <p className="ts-win-title ts-bold">
          <OsIcon name="key" />
          <span className="min-w-0 flex-1 truncate">{t("entrar a tropi.OS", "enter tropi.OS")}</span>
          {/* El idioma de los diálogos (lang.ts) */}
          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "es" : "en")}
            aria-label={t("Cambiar a inglés", "Switch to Spanish")}
            className="ts-win-ctl w-auto px-1 text-[12px]"
          >
            {lang === "en" ? "ES" : "EN"}
          </button>
        </p>

        <div className="flex gap-3 px-2 pb-2 pt-3">
          <OsIcon name="radio" className="mt-0.5 h-8 w-8" />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <p className="ts-lcd px-2 py-1.5 leading-tight" title={[air?.title, air?.artist].filter(Boolean).join(" · ")}>
              <span className="flex items-center gap-2 text-white">
                <span className="ts-onair h-2 w-2 bg-[#ff3b3b]" aria-hidden="true" />
                {RADIO_NAME} · al aire
              </span>
              <span className="mt-1 block truncate">{air ? air.title || " " : t("sintonizando…", "tuning in…")}</span>
              <span className="block truncate">{air?.artist || " "}</span>
            </p>

            {login ? (
              <>
                <input
                  type="email"
                  name="email"
                  required
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@email.com"
                  aria-label={t("Tu email", "Your email")}
                  className="ts-field w-full min-w-0"
                />
                <input
                  type="password"
                  name="password"
                  required
                  autoComplete="current-password"
                  value={pass}
                  onChange={(e) => setPass(e.target.value)}
                  placeholder={t("contraseña", "password")}
                  aria-label={t("Contraseña", "Password")}
                  className="ts-field -mt-1.5 w-full min-w-0"
                />
              </>
            ) : (
              <>
                <label htmlFor="ts-gate-nick" className="leading-tight">
                  {t("elige un nombre para el chat", "pick a name for the chat")}
                </label>
                <input
                  id="ts-gate-nick"
                  value={draft}
                  onChange={(e) => setDraft(cleanNick(e.target.value))}
                  maxLength={NICK_LEN}
                  autoComplete="off"
                  autoFocus
                  placeholder={t("nombre", "name")}
                  className="ts-field -mt-1.5 w-full min-w-0"
                />
              </>
            )}

            {/* Sin cuenta también se entra; la cuenta se ofrece por lo que da, no se exige */}
            {HAS_SUPABASE && !login && !status && (
              <p className="leading-tight opacity-80">
                {t(
                  "con una cuenta guardas tu avatar y las salas que descubras, en cualquier dispositivo.",
                  "with an account you keep your avatar and the rooms you discover, on any device.",
                )}
              </p>
            )}

            {status && (
              <p role="status" className="leading-tight">
                {status === "named"
                  ? t("entraste. tu cuenta no tiene nombre todavía: elige uno.", "you're in. your account has no name yet: pick one.")
                  : (lang === "en" ? ACCOUNT_STATUS_EN : ACCOUNT_STATUS)[status]}
              </p>
            )}

            <div className="flex items-center justify-between gap-2">
              {HAS_SUPABASE ? (
                <span className="flex flex-col items-start">
                  <button type="button" onClick={toggle} className="underline">
                    {login ? t("entrar sin cuenta", "continue without an account") : t("ya tengo cuenta", "i have an account")}
                  </button>
                  {login && (
                    <button type="button" onClick={forgot} className="underline">
                      {t("olvidé mi contraseña", "i forgot my password")}
                    </button>
                  )}
                </span>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={login ? status === "sending" : !draft}
                className="ts-px-btn ts-px-btn--primary h-7 min-w-24 px-3"
              >
                {login ? t("entrar", "sign in") : t("conectar", "connect")}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  )
}
