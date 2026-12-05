"use client"

import { useEffect, useState } from "react"
import PixelIcon from "./PixelIcon"
import { useLang } from "./lang"
import { HALLACA_EVENT, HALLACA_MAKE_EVENT, unlockFeat } from "./useVisited"

// Hacer una hallaca en la mesa de la navidad, paso a paso, como el diálogo de un RPG (el mismo estilo
// que el tutorial). El guiso se elige cocido o crudo, y en los adornos los que se quieran. Al amarrarla
// se cuenta en la mesa de la sala, donde la ven todos (Ascii3D la manda al servidor), y te la llevas en la
// mano a la olla de la fogata para echarla a hervir (Ascii3D avisa con un sonido cuando está lista, y ahí te la comes).
// La primera da un logro y la puedes llevar en la mano del avatar (onEquip, o en el creador, "en la mano")
const ADORNOS: { es: string; en: string }[] = [
  { es: "aceitunas", en: "olives" },
  { es: "pasas", en: "raisins" },
  { es: "alcaparras", en: "capers" },
  { es: "pimentón", en: "bell pepper" },
  { es: "cebolla", en: "onion" },
  { es: "huevo", en: "egg" },
]

const STEPS: { es: string; en: string; pick?: boolean; stew?: boolean }[] = [
  { es: "limpia una hoja de plátano con un paño húmedo, que quede brillante.", en: "wipe a plantain leaf with a damp cloth until it shines." },
  { es: "úntale la masa con onoto en el centro, bien finita y pareja.", en: "spread the annatto dough in the middle, thin and even." },
  { es: "ponle una cucharada de guiso encima de la masa. ¿cocido o crudo?", en: "add a spoonful of stew on top of the dough. cooked or raw?", stew: true },
  { es: "ahora los adornos: elige los que quieras.", en: "now the toppings: pick the ones you like.", pick: true },
  { es: "dobla la hoja sobre sí misma y envuélvela con otra hoja.", en: "fold the leaf over itself and wrap it in another leaf." },
  { es: "amárrala con pabilo, en cruz, bien apretada.", en: "tie it with string, crosswise, nice and tight." },
]

export default function HallacaGame({ nick, holding, onEquip, onClose }: { nick: string; holding: boolean; onEquip: () => void; onClose: () => void }) {
  const en = useLang() === "en"
  const t = (es: string, eng: string) => (en ? eng : es)
  const [step, setStep] = useState(0)
  const [picked, setPicked] = useState<number[]>([])
  const [raw, setRaw] = useState<boolean | null>(null) // el guiso: cocido o crudo (crudo hierve más tiempo)
  const done = step === STEPS.length
  const cur = STEPS[step]
  const next = () => {
    if (done) return onClose()
    if ((cur.pick && !picked.length) || (cur.stew && raw === null)) return
    if (step === STEPS.length - 1) {
      window.dispatchEvent(new CustomEvent(HALLACA_EVENT, { detail: { raw: !!raw } }))
      unlockFeat("hallaca")
    }
    setStep(step + 1)
  }
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))
  const list = picked.map((i) => (en ? ADORNOS[i].en : ADORNOS[i].es)).join(", ")
  // La escena 3D muestra el proceso en la mesa, en primera persona, mientras el diálogo esté abierto
  const mask = picked.reduce((m, i) => m | (1 << i), 0) | (raw ? 64 : 0) // el bit 64: guiso crudo
  useEffect(() => void window.dispatchEvent(new CustomEvent(HALLACA_MAKE_EVENT, { detail: { step, mask } })), [step, mask])
  useEffect(() => () => void window.dispatchEvent(new CustomEvent(HALLACA_MAKE_EVENT, { detail: null })), [])

  return (
    <div
      role="dialog"
      aria-label={t("Hacer una hallaca", "Make a hallaca")}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="ts-os absolute inset-x-2 top-2 z-40 mx-auto max-w-xl sm:top-4"
    >
      <p className="ts-bold ml-3 inline-block border-2 border-b-0 border-white bg-black px-2 pt-0.5 text-[#2ef2c4]">hallacas</p>
      <div className="border-4 border-double border-white bg-black/90 px-4 pb-2 pt-3 text-white shadow-[0_0_0_2px_#000]">
        <p aria-live="polite" className="min-h-[3.9em] leading-snug">
          {done
            ? t(
                `¡amarrada, ${nick}! tu hallaca${list ? ` con ${list}` : ""} ya la tienes en la mano: llévala a la olla de la fogata y échala a hervir. cuando suene, está lista para comer${raw ? " (con guiso crudo tarda un poco más)" : ""}. ${holding ? "" : "¿quieres llevar una siempre en la mano del avatar?"}`,
                `tied, ${nick}! your hallaca${list ? ` with ${list}` : ""} is in your hand: take it to the pot over the fire and drop it in. when you hear it, it's ready to eat${raw ? " (raw stew takes a bit longer)" : ""}. ${holding ? "" : "want your avatar to always carry one?"}`,
              )
            : en
              ? cur.en
              : cur.es}
        </p>
        {cur?.stew && (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {[false, true].map((r) => (
              <button key={String(r)} type="button" aria-pressed={raw === r} onClick={() => setRaw(r)} className={`ts-px-btn h-7 px-2 ${raw === r ? "ts-px-btn--on" : ""}`}>
                {r ? t("guiso crudo", "raw stew") : t("guiso cocido", "cooked stew")}
              </button>
            ))}
          </div>
        )}
        {cur?.pick && (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {ADORNOS.map((a, i) => (
              <button
                key={a.es}
                type="button"
                aria-pressed={picked.includes(i)}
                onClick={() => toggle(i)}
                className={`ts-px-btn h-7 px-2 ${picked.includes(i) ? "ts-px-btn--on" : ""}`}
              >
                {en ? a.en : a.es}
              </button>
            ))}
          </div>
        )}
        <div className="mt-2 flex items-center justify-between text-white/60">
          <span>
            {Math.min(step + 1, STEPS.length)}/{STEPS.length}
          </span>
          <span className="flex items-center gap-3">
            {!done && (
              <button type="button" onClick={onClose} className="underline">
                {t("dejarla", "leave it")}
              </button>
            )}
            {done && !holding && (
              <button type="button" onClick={onEquip} className="ts-px-btn h-7 px-3">
                {t("llevarla en la mano", "carry it")}
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={next}
              disabled={(cur?.pick && !picked.length) || (cur?.stew && raw === null)}
              className="ts-px-btn ts-px-btn--primary h-7 gap-1.5 px-3 text-black disabled:opacity-50"
            >
              {done ? t("■ cerrar", "■ close") : step === STEPS.length - 1 ? t("amarrar", "tie it") : t("seguir", "next")}
              {!done && <PixelIcon name="right" className="h-2.5 w-2.5" />}
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}
