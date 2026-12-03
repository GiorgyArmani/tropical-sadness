"use client"

import { useSyncExternalStore } from "react"

// El idioma de los diálogos clave (tutorial, entrada, logros, cuenta, errores): español o inglés. La
// primera vez sale del idioma del navegador; el botón ES/EN lo cambia y queda guardado en el dispositivo.
// El resto de la interfaz sigue en español
export type Lang = "es" | "en"
const KEY = "ts-lang"
const listeners = new Set<() => void>()

const read = (): Lang => {
  try {
    const v = localStorage.getItem(KEY)
    if (v === "es" || v === "en") return v
  } catch {}
  return navigator.language.toLowerCase().startsWith("es") ? "es" : "en"
}

export const setLang = (l: Lang) => {
  try {
    localStorage.setItem(KEY, l)
  } catch {}
  listeners.forEach((fn) => fn())
}

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  const onStorage = (e: StorageEvent) => e.key === KEY && fn()
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(fn)
    window.removeEventListener("storage", onStorage)
  }
}

// En el servidor, español (el sitio está escrito en español)
export const useLang = (): Lang => useSyncExternalStore(subscribe, read, () => "es")
