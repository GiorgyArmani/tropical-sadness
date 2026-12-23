"use client"

import { useSyncExternalStore } from "react"

// Las salas 3D descubiertas: cada una es un logro. Al principio no se conoce ninguna dirección; se
// desbloquean al entrar por una puerta del pasillo y quedan en el historial del navegador para volver.
// Se guardan en el dispositivo, como el nick y el avatar
const KEY = "ts-salas"
// La entrada y las salas públicas (el anfiteatro de los eventos, el bodegón, el arcade y el obby) siempre se conocen:
// tienen su botón en la barra (HUBS en TropicalSadnessLanding)
const FREE = ["pasillo", "anfiteatro", "bodegon", "arcade", "obby"]
const listeners = new Set<() => void>()
// La sala se llamaba "sonograma": lo guardado con ese nombre (la sala, su nota, su logro) sigue valiendo
const renamed = (id: string) => id.replace("sonograma", "espectrograma")

// useSyncExternalStore pide la misma lista mientras no cambie: se guarda el texto leído y su lista
let cache: { raw: string | null; ids: string[] } = { raw: null, ids: FREE }
export const readVisited = () => {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return cache.ids // modo privado: lo de esta visita
  }
  if (raw !== cache.raw) {
    let ids: string[] = []
    try {
      const v = JSON.parse(raw ?? "[]")
      if (Array.isArray(v)) ids = v.filter((x) => typeof x === "string").map(renamed)
    } catch {}
    cache = { raw, ids: [...new Set([...FREE, ...ids])] }
  }
  return cache.ids
}

// true si es nueva (para avisar del logro)
export const unlockRoom = (old: string) => {
  const id = renamed(old) // lo que viene de la cuenta
  const ids = readVisited()
  if (ids.includes(id)) return false
  const next = [...ids, id]
  cache = { raw: JSON.stringify(next), ids: next }
  try {
    localStorage.setItem(KEY, cache.raw!)
  } catch {}
  listeners.forEach((l) => l())
  return true
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  const onStorage = (e: StorageEvent) => e.key === KEY && l()
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(l)
    window.removeEventListener("storage", onStorage)
  }
}

// Logros especiales (no son salas): se guardan en la misma lista y viajan igual a la cuenta
export const FEATS = [
  { id: "compartir", es: "compartiste tu primer loop", en: "you shared your first loop" },
  { id: "bailar", es: "bailaste con alguien", en: "you danced with someone" },
  { id: "hallaca", es: "hiciste tu primera hallaca", en: "you made your first hallaca" },
  { id: "espectrograma-pista", es: "tocaste una pista completa en el espectrograma", en: "you played a whole clue in the spectrogram" },
  // Las notas escondidas de las salas (notes.ts)
  { id: "nota", es: "encontraste tu primera nota", en: "you found your first note" },
  { id: "notas-mitad", es: "llenaste medio diario", en: "you filled half your journal" },
  { id: "notas", es: "completaste el diario", en: "you completed the journal" },
]
export const HALLACA_EVENT = "ts-hallaca" // se terminó una hallaca en la mesa de la navidad (Ascii3D la manda a la sala)
// Se está haciendo una hallaca: detail { step, mask } (el paso del diálogo y los adornos elegidos, un bit cada uno), null al cerrar.
// Ascii3D la muestra en la mesa en primera persona
export const HALLACA_MAKE_EVENT = "ts-hallaca-hace"
export const FEAT_EVENT = "ts-logro"
export const unlockFeat = (id: string) => {
  if (unlockRoom(id)) window.dispatchEvent(new CustomEvent(FEAT_EVENT, { detail: id }))
}

export const useVisited = (): string[] => useSyncExternalStore(subscribe, readVisited, () => FREE)
