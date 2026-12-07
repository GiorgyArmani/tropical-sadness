"use client"

import { useRef, useState, type FormEvent } from "react"
import OsIcon, { type OsIconName } from "./OsIcon"
import PixelIcon from "./PixelIcon"
import { useLang } from "./lang"

// La barra de dirección del navegador: dice dónde se está y se puede escribir a dónde ir
// (tropi://isla, tropi://3d/pasillo…). Enter o "ir" viajan; Escape deja la dirección como estaba.
// El historial: las salas descubiertas (null = todavía no) para volver con un toque
export default function AddressBar({
  address,
  icon,
  onGo,
  history,
  feats,
}: {
  address: string
  icon: OsIconName
  onGo: (typed: string) => void
  history: (string | null)[]
  feats: { name: string; done: boolean }[] // los logros especiales (no son salas)
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const en = useLang() === "en"
  const known = history.filter((h) => h !== null)
  // Lo que se está escribiendo, y sobre qué dirección: si se viaja por otro lado (una puerta), se descarta
  const [draft, setDraft] = useState<{ at: string; text: string } | null>(null)
  const text = draft?.at === address ? draft.text : address

  const submit = (e: FormEvent) => {
    e.preventDefault()
    onGo(text)
    setDraft(null)
    inputRef.current?.blur() // el teclado vuelve a mover la escena
  }

  return (
    <form
      data-tour="direccion"
      onSubmit={submit}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      className="relative flex min-w-0 flex-1 items-center gap-1"
    >
      <span aria-hidden="true" className="hidden pl-1 sm:inline">
        dirección
      </span>
      <div className="ts-field flex h-7 min-w-0 flex-1 items-center gap-1.5">
        <OsIcon name={icon} />
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setDraft({ at: address, text: e.target.value })}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return
            setDraft(null)
            e.currentTarget.blur()
          }}
          aria-label="Dirección"
          inputMode="url"
          enterKeyHint="go"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent outline-none selection:bg-[#2a1670] selection:text-white"
        />
      </div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        data-tour="logros"
        aria-label={en ? `Achievements: ${known.length} of ${history.length} rooms discovered` : `Logros: ${known.length} de ${history.length} salas descubiertas`}
        title={en ? "Achievements" : "Logros"}
        className="ts-px-btn h-7 w-7"
      >
        <PixelIcon name="down" className="h-2.5 w-2.5" />
      </button>
      <button type="submit" className="ts-px-btn h-7 px-2">
        ir
      </button>
      {open && (
        <ul className="ts-win ts-os absolute right-0 top-full z-40 mt-1 w-[min(16rem,calc(100vw-1rem))] p-1">
          <li className="ts-bold px-1 pb-1">
            {en ? "achievements" : "logros"} · {known.length}/{history.length} {en ? "rooms" : "salas"}
          </li>
          {history.map((h, i) =>
            h ? (
              <li key={h}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    setDraft(null)
                    onGo(h)
                  }}
                  className="w-full truncate px-1 py-0.5 text-left hover:bg-[#2a1670] hover:text-white focus-visible:bg-[#2a1670] focus-visible:text-white"
                >
                  {h}
                </button>
              </li>
            ) : (
              <li key={i} className="px-1 py-0.5 opacity-50">
                tropi://3d/??? <span className="sr-only">{en ? "undiscovered room" : "sala sin descubrir"}</span>
              </li>
            ),
          )}
          {known.length < history.length && <li className="px-1 pt-1 opacity-70">{en ? "the rest are behind the hallway doors" : "las demás están detrás de las puertas del pasillo"}</li>}
          <li className="ts-bold px-1 pb-1 pt-2">{en ? "special" : "especiales"}</li>
          {feats.map((f) => (
            <li key={f.name} className={`px-1 py-0.5 ${f.done ? "" : "opacity-50"}`}>
              {f.done ? `■ ${f.name}` : "???"}
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
