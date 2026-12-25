"use client"

// El creador de avatares, como el inventario de un RPG: a la izquierda (arriba en el celular) la figura en
// ASCII, girando, con sus casillas de equipo a los lados y los puntos de partida abajo; al lado, la mochila
// de la casilla elegida (su paleta, sus piezas y un recuadro de descripción) o la cuenta. Lo armado se guarda en el dispositivo y en la cuenta, que
// se crea acá mismo con email y contraseña (sin cuenta no se guarda): con ella se recupera en otro
// dispositivo. Es lo que ven los demás en las salas.

import { useEffect, useState, type FormEvent } from "react"
import dynamic from "next/dynamic"
import ItemIcon from "./ItemIcon"
import OsIcon, { type OsIconName } from "./OsIcon"
import PixelIcon from "./PixelIcon"
import { useLang } from "./lang"
import { useDragWindow } from "./useDragWindow"
import { ACCOUNT_STATUS, ACCOUNT_STATUS_EN, account, changeNick, sendReset, setPassword, setPromo, signIn, signOut, signUp } from "./profile"
import { AUTH_EVENT, HAS_SUPABASE } from "./supabase"
import { NICK_LEN, cleanNick } from "./ChatRoom"
import { LOOK_COLORS, LOOK_EXTRAS, LOOK_PARTS, LOOK_PRESETS, lookOf, presetLook, randomLook, type Look } from "./ascii3d/engine/avatars"
import { useVisited } from "./useVisited"
import { giftOf } from "./inmailData"
import Cromos from "./Cromos"

// El motor pesa y solo corre en el navegador: se baja recién al abrir el creador
const AvatarPreview = dynamic(() => import("./ascii3d/AvatarPreview"), { ssr: false })

const PART_LABELS: Record<keyof typeof LOOK_PARTS, string> = {
  body: "cuerpo",
  hair: "cabello",
  dress: "ropa",
  wings: "alas y abrigo",
  crown: "cabeza",
  tail: "cola",
  hand: "en la mano",
  face: "cara",
}
const COLOR_LABELS: Record<keyof typeof LOOK_COLORS, string> = {
  skin: "piel",
  cloth: "tela",
  hairColor: "pelo",
  glow: "brillo",
}
// El ícono de cada punto de partida (por su nombre en LOOK_PRESETS); el nombre queda como etiqueta del botón
const PRESET_ICONS: Record<string, OsIconName> = {
  ángel: "angel",
  demonio: "demon",
  espectro: "ghost",
  urbano: "street",
  caído: "fallen",
}
type Part = keyof typeof LOOK_PARTS
// Las casillas de equipo a los lados de la figura, como en el inventario de un RPG
const SLOTS_LEFT: Part[] = ["crown", "hair", "dress", "body"]
const SLOTS_RIGHT: Part[] = ["wings", "hand", "face", "tail"]
// El color que se elige junto con cada parte (la paleta va arriba de sus casillas)
const PART_COLOR: Partial<Record<Part, keyof typeof LOOK_COLORS>> = { body: "skin", hair: "hairColor", dress: "cloth", wings: "glow" }
// Los atributos de cada pestaña (LOOK_EXTRAS): no son piezas de la mochila, se pasan con < y >
const PART_EXTRAS: Partial<Record<Part, (keyof typeof LOOK_EXTRAS)[]>> = { face: ["eyes", "gaze", "beard", "mark", "blush"], hair: ["streak"], dress: ["neck", "legs"] }
const EXTRA_LABELS: Record<keyof typeof LOOK_EXTRAS, string> = { eyes: "ojos", gaze: "mirada", beard: "barba", mark: "marca", blush: "rubor", streak: "mechas", neck: "cuello", legs: "piernas" }
// En estas la primera opción es "nada": su casilla se ve vacía
const EMPTY_FIRST: Part[] = ["wings", "crown", "tail", "hand", "face"]
// La rejilla siempre trae casillas de sobra, como una mochila; en el celular, solo dos filas
const GRID = 18
const GRID_PHONE = 12
// De dónde sale cada cosa para la mano (por su índice en LOOK_PARTS.hand): el logro o la sala que la da
const HAND_FROM: Record<number, { id: string; hint: string }> = {
  1: { id: "hallaca", hint: "haz una hallaca en la mesa de la navidad para llevarla en la mano." },
  2: { id: "cementerio", hint: "hay una vela esperándote en el cementerio. encuéntralo." },
  3: { id: "isla", hint: "en la isla caen cocos. encuéntrala." },
  4: { id: "orilla", hint: "un farol alumbra la orilla. encuéntrala." },
  5: { id: "rancho", hint: "algo humea en la neblina de rancho grande. encuéntralo." },
  6: { id: "bodegon", hint: "en la cava del bodegón siempre hay frías. encuéntralo." },
  7: { id: "regalo-caja", hint: "es un regalo: búscalo en tu inmail." },
}
const css = (c: readonly number[]) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`

export default function AvatarCreator({
  nick,
  initial,
  onSave,
  onClose,
  onTry,
  toAccount,
  onboarding,
}: {
  nick: string
  initial: Look | null
  onSave: (look: Look) => void
  onClose: () => void
  onTry: (look: Look) => void // sin cuenta: se usa en esta visita, sin guardarse
  toAccount?: boolean // abrir directo en la pestaña de la cuenta (desde el aviso de una sala nueva)
  onboarding?: boolean // la primera vez: "listo" sin cuenta lleva a crearla antes de cerrar
}) {
  const [look, setLook] = useState<Look>(() => initial ?? lookOf(nick))
  const win = useDragWindow()
  const set = <K extends keyof Look>(k: K, v: number) => setLook((l) => ({ ...l, [k]: v }))
  // Lo de la mano se gana: la hallaca haciendo una en la navidad, lo demás descubriendo su sala.
  // Lo que todavía no se ganó sale como "???" en el inventario, y al tocarlo dice dónde buscarlo
  const visited = useVisited()
  const [handHint, setHandHint] = useState(0)
  // Los regalos del inmail (la túnica 革命, la máscara de conejo, el sombrero) se abren al reclamarlos (inmailData.ts)
  const locked = (k: keyof typeof LOOK_PARTS, i: number) => {
    const gift = giftOf(k, i)
    return k === "hand" ? i > 0 && !visited.includes(HAND_FROM[i].id) : !!gift && !visited.includes(gift)
  }

  // Lo que se está editando: una casilla de equipo, la cuenta o los logros (cromos)
  const [sel, setSel] = useState<Part | "cuenta" | "logros">(toAccount ? "cuenta" : "hair")
  // El nombre de la pieza bajo el cursor va al recuadro de descripción, como en un RPG
  const [peek, setPeek] = useState<string | null>(null)
  const [bust, setBust] = useState(false) // la figura de cerca: cara y hombros
  // La cuenta va en el idioma elegido (lang.ts); el resto del creador, en español
  const lang = useLang()
  const t = (es: string, en: string) => (lang === "en" ? en : es)
  const STATUS = lang === "en" ? ACCOUNT_STATUS_EN : ACCOUNT_STATUS
  const pick = (k: Part | "cuenta" | "logros") => {
    setSel(k)
    setHandHint(0)
    setPeek(null)
  }
  const slot = (k: Part) => {
    const i = look[k] ?? 0
    const empty = i === 0 && EMPTY_FIRST.includes(k)
    return (
      <button
        key={k}
        type="button"
        aria-pressed={sel === k}
        aria-label={`${PART_LABELS[k]}: ${LOOK_PARTS[k][i]}`}
        title={PART_LABELS[k]}
        onClick={() => pick(k)}
        className={`ts-px-btn h-9 w-9 sm:h-11 sm:w-11 ${sel === k ? "ts-px-btn--on" : ""}`}
      >
        <ItemIcon part={k} index={i} className={`h-6 w-6 sm:h-7 sm:w-7 ${empty ? "opacity-30" : ""}`} />
      </button>
    )
  }

  // La cuenta: el avatar se guarda en ella, y con el email y la contraseña se recupera en otro dispositivo
  const [acct, setAcct] = useState<{ email: string; promo: boolean } | null>(null)
  const [entering, setEntering] = useState(false) // el formulario entra a una cuenta que ya existe, o crea una
  const [typed, setTyped] = useState("")
  const [pass, setPass] = useState("")
  const [fresh, setFresh] = useState("") // la contraseña nueva, ya con la cuenta abierta
  const [promo, setPromoBox] = useState(false)
  const [status, setStatus] = useState<keyof typeof STATUS | null>(null)
  const [sent, setSent] = useState(false) // cuenta creada: falta confirmarla desde el correo
  const [gear, setGear] = useState(false) // con cuenta, los ajustes (nombre, contraseña, correos) van detrás del engranaje
  const logout = async () => {
    if (status === "sending") return
    setStatus("sending")
    await signOut()
    window.location.reload()
  }
  useEffect(() => {
    const load = () =>
      void account().then((a) => {
        setAcct(a)
        // Ya se entró: los avisos de "abre el correo" dejaron de valer
        if (a) setStatus((s) => (s === "confirm" || s === "unconfirmed" || s === "reset" ? null : s))
      })
    load()
    // Supabase pide no llamarlo desde adentro del aviso: se espera a que termine
    const onAuth = () => setTimeout(load, 0)
    window.addEventListener(AUTH_EVENT, onAuth)
    return () => window.removeEventListener(AUTH_EVENT, onAuth)
  }, [])
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (status === "sending") return
    setStatus("sending")
    if (entering) {
      const r = await signIn(typed.trim(), pass)
      // Ya adentro, el avatar de la cuenta baja solo (profile.ts): la ventana se cierra para verlo
      if (r === "in") onClose()
      else setStatus(r)
      return
    }
    const r = await signUp(typed.trim(), pass, promo)
    // Lo armado se guarda ya: cuando el correo confirme la cuenta, sube con ella
    if (r === "in" || r === "confirm") onSave(look)
    if (r === "in") return onClose()
    if (r === "confirm") setSent(true)
    setStatus(r)
  }
  const forgot = async () => {
    if (status === "sending") return
    if (!typed.trim()) return setStatus("email")
    setStatus("sending")
    setStatus(await sendReset(typed.trim()))
  }
  const changePass = async (e: FormEvent) => {
    e.preventDefault()
    if (status === "sending") return
    setStatus("sending")
    const r = await setPassword(fresh)
    if (r === "saved") setFresh("")
    setStatus(r)
  }
  // El nombre se cambia si está libre (los de las cuentas tienen dueño: supabase/nombres.sql)
  const [name, setName] = useState(nick)
  const rename = async (e: FormEvent) => {
    e.preventDefault()
    const n = cleanNick(name)
    if (status === "sending" || !n || n === nick) return
    setStatus("sending")
    setStatus((await changeNick(n)) === "taken" ? "taken" : null)
  }
  // La casilla cambia al tocarla; si no se pudo guardar, vuelve a como estaba
  const togglePromo = async (on: boolean) => {
    setAcct((a) => a && { ...a, promo: on })
    if (!(await setPromo(on))) setAcct((a) => a && { ...a, promo: !on })
  }
  // Sin cuenta el avatar se usa igual, pero solo en esta visita: al volver, hay que armarlo de nuevo
  // (o crear la cuenta, que lo guarda)
  const done = async () => {
    const guest = HAS_SUPABASE && !sent && !(await account())
    // La primera vez, el primer "listo" lleva a la cuenta; un segundo "listo" ahí sigue sin ella
    if (guest && onboarding && sel !== "cuenta") return pick("cuenta")
    if (guest) onTry(look)
    else onSave(look)
    onClose()
  }

  // Escape cierra sin guardar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ts-avatar-title"
      className="ts-dither fixed inset-x-0 top-0 z-50 flex h-dvh items-center justify-center p-2 sm:p-6"
    >
      <div style={win.style} className="ts-win ts-win--float ts-os flex max-h-full w-full max-w-3xl flex-col">
        <div {...win.handle} className="ts-win-title ts-bold cursor-move touch-none select-none">
          <OsIcon name="avatar" />
          <h2 id="ts-avatar-title" className="min-w-0 flex-1 truncate">
            tu avatar
          </h2>
          <button type="button" onClick={onClose} aria-label="Cerrar sin guardar" className="ts-win-ctl">
            <PixelIcon name="close" className="h-2 w-2" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-[3px] pt-[3px] sm:flex-row">
          {/* La figura con su equipo a los lados, y abajo los puntos de partida */}
          {/* En logros no se viste: la figura se esconde (sin desmontarla, para no recompilar al volver) */}
          <div className={`flex shrink-0 flex-col gap-[3px] sm:w-[46%] ${sel === "logros" ? "hidden" : ""}`}>
            <div className="ts-well relative bg-black sm:flex-1">
              <AvatarPreview look={look} bust={bust} className="h-[30dvh] w-full sm:h-full sm:min-h-[400px] sm:short:min-h-[58dvh]" />
              <button type="button" aria-pressed={bust} onClick={() => setBust((b) => !b)} className={`ts-px-btn absolute bottom-1 left-1/2 h-7 -translate-x-1/2 px-2 ${bust ? "ts-px-btn--on" : ""}`}>
                {bust ? t("cuerpo", "body") : t("cara", "face")}
              </button>
              <div className="absolute inset-y-0 left-1 flex flex-col justify-center gap-1.5">{SLOTS_LEFT.map(slot)}</div>
              <div className="absolute inset-y-0 right-1 flex flex-col justify-center gap-1.5">{SLOTS_RIGHT.map(slot)}</div>
            </div>
            <div role="group" aria-label="empezar como" className="flex items-center gap-1.5 px-1">
              <span className="mr-auto text-[11px] leading-tight">empezar como</span>
              {LOOK_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setLook((l) => presetLook(p, l.body))}
                  aria-label={p.name}
                  title={p.name}
                  className="ts-px-btn h-8 w-8"
                >
                  <OsIcon name={PRESET_ICONS[p.name] ?? "avatar"} className="h-6 w-6" />
                </button>
              ))}
              <button type="button" onClick={() => setLook(randomLook())} aria-label="azar" title="azar" className="ts-px-btn h-8 w-8">
                <OsIcon name="dice" className="h-6 w-6" />
              </button>
            </div>
          </div>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* En el celular el panel mide siempre lo mismo: la ventana no salta al cambiar de casilla */}
            <div
              role="region"
              aria-label={sel === "cuenta" ? t("cuenta", "account") : sel === "logros" ? t("logros", "achievements") : PART_LABELS[sel]}
              className="ts-scroll flex h-56 min-h-0 flex-col gap-2 overflow-y-auto p-3 sm:h-auto sm:flex-1"
            >
              {sel === "logros" && <Cromos visited={visited} en={lang === "en"} />}
              {sel !== "cuenta" && sel !== "logros" &&
                (() => {
                  const k = sel
                  const c = PART_COLOR[k]
                  const items = LOOK_PARTS[k] as readonly string[]
                  const hint = k === "hand" && handHint ? HAND_FROM[handHint].hint : k !== "hand" && giftOf(k, handHint) ? "es un regalo: búscalo en tu inmail." : null
                  return (
                    <>
                      <p className="flex items-baseline justify-between">
                        <span className="ts-bold">{PART_LABELS[k]}</span>
                        <span className="truncate pl-2 text-[11px] opacity-70">{items[look[k] ?? 0]}</span>
                      </p>
                      {/* La paleta arriba de las piezas, como en Los Sims */}
                      {c && (
                        // (el nombre en su columna y los colores en casillas parejas: una fila en la compu, achicándose si
                        // hace falta, y dos en el teléfono, para que el dedo acierte. Sueltos, los que no cabían caían debajo del nombre)
                        <div role="group" aria-label={COLOR_LABELS[c]} className="grid grid-cols-[auto_1fr] items-start gap-x-2">
                          <span className="text-[11px] leading-5" aria-hidden="true">
                            {COLOR_LABELS[c]}
                          </span>
                          <div
                            style={{ "--n": LOOK_COLORS[c].length, "--half": Math.ceil(LOOK_COLORS[c].length / 2) } as React.CSSProperties}
                            className="grid grid-cols-[repeat(var(--half),minmax(0,1.25rem))] gap-1.5 p-0.5 sm:grid-cols-[repeat(var(--n),minmax(0,1.25rem))] sm:gap-1"
                          >
                          {LOOK_COLORS[c].map((sw, i) => (
                            <button
                              key={sw.name}
                              type="button"
                              onClick={() => set(c, i)}
                              onMouseEnter={() => setPeek(sw.name)}
                              onMouseLeave={() => setPeek(null)}
                              aria-label={`${COLOR_LABELS[c]} ${sw.name}`}
                              aria-pressed={look[c] === i}
                              title={sw.name}
                              style={{ background: css(sw.rgb) }}
                              className={`aspect-square w-full outline-offset-1 ${look[c] === i ? "outline outline-2 outline-[var(--os-text)]" : "outline outline-1 outline-[var(--os-shadow)]"}`}
                            />
                          ))}
                          </div>
                        </div>
                      )}
                      {/* El cuerpo no es una pieza: es la complexión, una barra de delgada a robusta, y lo demás lo ponen los accesorios */}
                      {k === "body" && (
                        <label className="grid gap-1">
                          <span className="text-[11px]">complexión</span>
                          <input
                            type="range"
                            min={0}
                            max={items.length - 1}
                            step={1}
                            value={look.body}
                            onChange={(e) => set("body", Number(e.target.value))}
                            aria-valuetext={items[look.body]}
                            className="ts-range w-full"
                          />
                          <span className="flex justify-between text-[11px] opacity-70" aria-hidden="true">
                            <span>{items[0]}</span>
                            <span>{items[items.length - 1]}</span>
                          </span>
                        </label>
                      )}
                      {/* La mochila: casillas oscuras; la pieza puesta queda enmarcada en amarillo */}
                      {k !== "body" && <div role="group" aria-label={PART_LABELS[k]} className="ts-well grid grid-cols-6 gap-px bg-[var(--os-shadow)]">
                        {Array.from({ length: GRID }, (_, i) => {
                          const name = items[i]
                          if (name === undefined)
                            return <div key={i} aria-hidden="true" className={`aspect-square bg-black ${i >= GRID_PHONE ? "hidden sm:block" : ""}`} />
                          const on = (look[k] ?? 0) === i
                          const lock = locked(k, i)
                          return (
                            <button
                              key={name}
                              type="button"
                              aria-pressed={on}
                              aria-label={lock ? `${PART_LABELS[k]}: bloqueado` : `${PART_LABELS[k]}: ${name}`}
                              onClick={() => (lock ? setHandHint(i) : (set(k, i), setHandHint(0)))}
                              onMouseEnter={() => setPeek(lock ? "???" : name)}
                              onMouseLeave={() => setPeek(null)}
                              onFocus={() => setPeek(lock ? "???" : name)}
                              onBlur={() => setPeek(null)}
                              className={`flex aspect-square items-center justify-center bg-black text-[#ececec] hover:bg-[#1c1c1c] focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-4 focus-visible:outline-dotted focus-visible:outline-white ${on ? "outline outline-2 -outline-offset-2 outline-[#ffd600]" : ""}`}
                            >
                              {lock ? <span className="ts-bold text-lg opacity-50">?</span> : <ItemIcon part={k} index={i} className="h-7 w-7" />}
                            </button>
                          )
                        })}
                      </div>}
                      {PART_EXTRAS[k]?.map((x) => {
                        const list = LOOK_EXTRAS[x]
                        const v = look[x] ?? 0
                        return (
                          <div key={x} role="group" aria-label={EXTRA_LABELS[x]} className="flex items-center gap-1 text-[11px]">
                            <span className="w-12 shrink-0" aria-hidden="true">
                              {EXTRA_LABELS[x]}
                            </span>
                            <button type="button" onClick={() => set(x, (v + list.length - 1) % list.length)} aria-label={`${EXTRA_LABELS[x]}: anterior`} className="ts-px-btn h-6 w-6 shrink-0">
                              {"<"}
                            </button>
                            <span aria-live="polite" className="ts-well min-w-0 flex-1 truncate bg-black px-1 py-0.5 text-center text-[#ececec]">
                              {list[v]}
                            </span>
                            <button type="button" onClick={() => set(x, (v + 1) % list.length)} aria-label={`${EXTRA_LABELS[x]}: siguiente`} className="ts-px-btn h-6 w-6 shrink-0">
                              {">"}
                            </button>
                          </div>
                        )
                      })}
                      {/* El recuadro de descripción: lo que se señala, la pista de lo bloqueado o lo que lleva puesto */}
                      <p role="status" className="ts-well min-h-9 bg-black px-2 py-1 text-center text-[11px] leading-tight text-[#ececec]">
                        {peek ?? hint ?? items[look[k] ?? 0]}
                      </p>
                    </>
                  )
                })()}

              {/* Arriba va la explicación, o lo que respondió la cuenta: así se ve sin desplazarse */}
              {sel === "cuenta" &&
                (acct ? (
                  <div className="grid gap-2">
                    <p role="status" className="leading-tight">
                      {status
                        ? STATUS[status]
                        : t(
                            `tu avatar está guardado en ${acct.email}. entra con tu email y tu contraseña en otro dispositivo y lo tendrás contigo.`,
                            `your avatar is saved in ${acct.email}. sign in with your email and password on another device and it'll be there.`,
                          )}
                    </p>
                    <div className="flex gap-1">
                      <button type="button" aria-expanded={gear} onClick={() => setGear((g) => !g)} className={`ts-px-btn h-7 gap-1.5 px-2 ${gear ? "ts-px-btn--on" : ""}`}>
                        <OsIcon name="gear" />
                        {t("ajustes", "settings")}
                      </button>
                      <button type="button" onClick={logout} disabled={status === "sending"} className="ts-px-btn ml-auto h-7 px-3">
                        {t("cerrar sesión", "sign out")}
                      </button>
                    </div>
                    {gear && (
                    <>
                    <label className="flex items-center gap-2 leading-tight">
                      <input type="checkbox" checked={acct.promo} onChange={(e) => togglePromo(e.target.checked)} className="h-4 w-4 shrink-0 accent-[#8a2bb0]" />
                      {t("recibir novedades por correo", "get news by email")}
                    </label>
                    <form onSubmit={changePass} className="flex gap-1">
                      <input
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={fresh}
                        onChange={(e) => setFresh(e.target.value)}
                        placeholder={t("contraseña nueva", "new password")}
                        aria-label={t("Contraseña nueva", "New password")}
                        className="ts-field h-7 min-w-0 flex-1"
                      />
                      <button type="submit" disabled={status === "sending"} className="ts-px-btn h-7 px-3">
                        {t("cambiar", "change")}
                      </button>
                    </form>
                    </>
                    )}
                  </div>
                ) : (
                  <form onSubmit={submit} className="grid gap-2">
                    <p className="leading-tight">
                      <span role="status">
                        {status
                          ? STATUS[status]
                          : entering
                            ? t("entra a tu cuenta y recupera tu avatar.", "sign in to your account and get your avatar back.")
                            : t(
                                "crea tu cuenta y guarda tu avatar, tus logros y los coleccionables que vienen.",
                                "create your account and keep your avatar, your achievements and the collectibles on the way.",
                              )}
                      </span>{" "}
                      <button
                        type="button"
                        onClick={() => {
                          setEntering(!entering)
                          setStatus(null)
                        }}
                        className="underline"
                      >
                        {entering ? t("crear una cuenta", "create an account") : t("ya tengo cuenta", "i have an account")}
                      </button>
                    </p>
                    <input
                      type="email"
                      name="email"
                      required
                      autoComplete="email"
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      placeholder="tu@email.com"
                      aria-label={t("Tu email", "Your email")}
                      className="ts-field h-7 min-w-0"
                    />
                    <div className="flex gap-1">
                      <input
                        type="password"
                        name="password"
                        required
                        minLength={entering ? undefined : 8}
                        autoComplete={entering ? "current-password" : "new-password"}
                        value={pass}
                        onChange={(e) => setPass(e.target.value)}
                        placeholder={entering ? t("contraseña", "password") : t("contraseña (8 o más)", "password (8 or more)")}
                        aria-label={t("Contraseña", "Password")}
                        className="ts-field h-7 min-w-0 flex-1"
                      />
                      <button type="submit" disabled={status === "sending"} className="ts-px-btn h-7 px-3">
                        {entering ? t("entrar", "sign in") : t("crear cuenta", "create account")}
                      </button>
                    </div>
                    {/* Aceptar los correos es aparte y opcional: la cuenta se crea igual sin marcarla */}
                    {!entering && (
                      <label className="flex items-start gap-2 leading-tight">
                        <input type="checkbox" checked={promo} onChange={(e) => setPromoBox(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#8a2bb0]" />
                        {t("quiero recibir novedades por correo: lanzamientos, coleccionables y eventos.", "i want news by email: releases, collectibles and events.")}
                      </label>
                    )}
                    {entering && (
                      <button type="button" onClick={forgot} className="justify-self-start underline">
                        {t("olvidé mi contraseña", "i forgot my password")}
                      </button>
                    )}
                  </form>
                ))}
              {/* El nombre, con o sin cuenta (con cuenta, entre los ajustes): si tiene dueño, el aviso sale arriba */}
              {sel === "cuenta" && (!acct || gear) && (
                <form onSubmit={rename} className="mt-2 flex gap-1">
                  <input
                    value={name}
                    onChange={(e) => setName(cleanNick(e.target.value))}
                    maxLength={NICK_LEN}
                    autoComplete="off"
                    placeholder={t("nombre", "name")}
                    aria-label={t("Tu nombre", "Your name")}
                    className="ts-field h-7 min-w-0 flex-1"
                  />
                  <button type="submit" disabled={status === "sending" || !name || name === nick} className="ts-px-btn h-7 px-3">
                    {t("cambiar", "change")}
                  </button>
                </form>
              )}
            </div>

            {HAS_SUPABASE && !acct && !sent && (
              <p className="shrink-0 px-3 leading-tight opacity-80">
                {t("sin cuenta, tu avatar dura solo esta visita.", "without an account, your avatar only lasts this visit.")}{" "}
                {sel !== "cuenta" && (
                  <button type="button" onClick={() => pick("cuenta")} className="underline">
                    {t("guárdalo con una cuenta", "save it with an account")}
                  </button>
                )}
              </p>
            )}
            <div className="flex shrink-0 justify-end gap-2 p-3 pt-1">
              <button type="button" aria-pressed={sel === "cuenta"} onClick={() => pick("cuenta")} className={`ts-px-btn h-7 px-3 ${sel === "cuenta" ? "ts-px-btn--on" : ""}`}>
                {t("cuenta", "account")}
              </button>
              <button type="button" aria-pressed={sel === "logros"} onClick={() => pick("logros")} className={`ts-px-btn h-7 px-3 ${sel === "logros" ? "ts-px-btn--on" : ""}`}>
                {t("logros", "achievements")}
              </button>
              <button type="button" onClick={onClose} className="ts-px-btn ml-auto h-7 px-3 sm:min-w-24">
                cancelar
              </button>
              <button type="button" onClick={done} className="ts-px-btn ts-px-btn--primary h-7 px-3 sm:min-w-24">
                listo
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
