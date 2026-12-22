"use client"

// El aviso de que alguien busca rival en ladrillos, para quien está en cualquier sala 3D (el servidor de salas lo manda a
// todas). Se quita solo (vs.ts)
import { useLang } from "../lang"
import { useVs } from "./vs"

export default function DuelNotice({ onGo }: { onGo: () => void }) {
  const en = useLang() === "en"
  const { notice } = useVs()
  if (!notice) return null
  return (
    <div role="status" className="ts-win ts-win--float ts-os absolute left-1/2 top-2 z-30 w-max max-w-[calc(100%-8rem)] -translate-x-1/2 px-2 py-1.5 text-center">
      <p className="break-words">{en ? `${notice} is looking for a rival in ladrillos.` : `${notice} busca rival en ladrillos.`}</p>
      <button type="button" onClick={onGo} className="ts-px-btn ts-px-btn--primary mt-1.5 h-7 px-3">
        {en ? "go to the machine" : "ir a la máquina"}
      </button>
    </div>
  )
}
