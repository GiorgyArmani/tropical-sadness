"use client"

// Los logros como álbum de cromos: cada sala descubierta da su barajita (número, dibujo ASCII y nombre);
// las que faltan salen boca abajo. Debajo, los logros especiales. Va en la pestaña "logros" del avatar
import { useEffect, useRef, useState } from "react"
import { SCENES_3D } from "./ascii3d/scenes"
import { FEATS } from "./useVisited"
import { NOTES, noteKey } from "./notes"

// El dibujo de cada cromo, solo ASCII (la fuente DotGothic16 viene recortada), y el color de su tinta.
// Máximo ~22 columnas: es lo que cabe en el cromo chico de un teléfono. Ojo: una \ justo antes del ` cierra mal la cadena
const raw = (s: TemplateStringsArray) => String.raw(s).slice(1)
const ART: Record<string, { ink: string; art: string }> = {
  pasillo: { ink: "#d8d2ff", art: raw`
 ___________________
|\  _   _   _   _  /|
| \|#| |#| |#| |.|/ |
|  |#| |#| |#| |:|  |
|  |_| |_| |_| |_|  |
| /   .   .   .   \ |
|/_________________\|` },
  escalera: { ink: "#e6f0ff", art: raw`
              ___|
          ___|   |
  ~   ___|  .    |
   __|   ~       |
 _|    ~    ~    |
|  ~~   ~~~   ~~ |
~~~~~~~~~~~~~~~~~~~` },
  // la ballena que sale a respirar
  isla: { ink: "#7fe0c8", art: raw`
        .  :  .
     .  : .: :  .
         ':'       __
   .---'' ''---._ /  >
  (o              _ <
   '-..__  __..-'  \_>
~~~~~~~~ ~~~~ ~~~~~~~~` },
  cementerio: { ink: "#f4f1e8", art: raw`
    *       .     *
   _+_     _i_   _+_
  |   |   |   | |   |
  |RIP|   |R.I| | + |
  |   |   |   | |   |
 ''''''''''''''''''''
  ' ,  ''  , ' ''  ,` },
  niebla: { ink: "#c9d3dc", art: raw`
 ~  ~ ~  ~  ~ ~  ~
   ~  ~   ~   ~  ~
 ~   .-"""-.   ~
    (   O   )  ~
 ~   '-...-'   ~ ~
  ~ ~  ~   ~  ~  ~
 ~  ~   ~ ~   ~  ~` },
  orilla: { ink: "#e9e2cf", art: raw`
     .-.
    [ * ]
      |       ,__
      |     _/   \_
      |   _/       \
~~~~~~|~~~~~~~~~~~~~~
 ~~ ~~|~~ ~~ ~~ ~~ ~~
   ~~  ~~~   ~~   ~~` },
  cresta: { ink: "#f2f6ff", art: raw`
          _|
         |>
        /\
       /  \/\
   /\_/      \
  /           \_
 /  .   .  .    \
~~~~ ~~~~~~ ~~~~~~` },
  estudio: { ink: "#ffd6f2", art: raw`
  .-----.     .-----.
  | [o] | === | [o] |
  '-----'     '-----'
 .-------------------.
 |::|::|::|::|::|::|:|
 |__|__|__|__|__|__|_|
 '-------------------'` },
  navidad: { ink: "#a8ffcf", art: raw`
  ~ ~ *  ~ ~ ~ *  ~
     *    .
     /\       _____
    /o \     /     \
   / o  \   /  ___  \
  /_o__o_\  | |_|_| |
     ||     |_______|` },
  desierto: { ink: "#ffe8c2", art: raw`
  .    *    .   *  .
      .  (  )   .
   /\        /\
  /  \  /\  /  \
 /    \/  \/    \
/  ,     ,   ,   \
~~~~~~~~~~~~~~~~~~~~` },
  valle: { ink: "#dff7e6", art: raw`
     /\     *   .
    /  \  /\
   /    \/  \  /\
  /  ~~~     \/  \
 /  ~ Y  Y ~~     \
/ Y  ~~~  Y   Y  ~ \
 ~~   ~~~~   ~~~  ~~` },
  rancho: { ink: "#cfe8d6", art: raw`
 ~  ~  ~  ~  ~  ~
 _____ _____ _____
|=|=|=|=|@|=|=|=|=|
|=|_|=|=|=|=|_|=|=|
|_|=|=|_|=|=|=|_|=|
|=|=|_|=|=|@|=|=|_|
|_|_|_|_|_|_|_|_|_|` },
  torre: { ink: "#ffdcc9", art: raw`
     /\/\/\/\
     |#|#|#|
     |#|.|#|
     |#|#|#|  ..
     |.|#|#| ....
  .. |#|#|.| .....
...:.|#|#|#|.:.:....` },
}

export default function Cromos({ visited, en }: { visited: string[]; en: boolean }) {
  const [peek, setPeek] = useState<string | null>(null)
  // El cromo abierto en grande; <dialog> va en la capa superior, así no lo recorta el panel del avatar
  const [big, setBig] = useState<number | null>(null)
  const dlg = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (big !== null) dlg.current?.showModal()
  }, [big])
  // Dos páginas: el álbum de cromos y el diario con las notas escondidas de las salas
  const [page, setPage] = useState<"cromos" | "diario">("cromos")
  const notes = SCENES_3D.filter((s) => NOTES[s.id])
  const read = notes.filter((s) => visited.includes(noteKey(s.id))).length
  const got = SCENES_3D.filter((s) => visited.includes(s.id)).length
  const card = (s: (typeof SCENES_3D)[number], i: number) => {
    const on = visited.includes(s.id)
    const name = en ? s.en.name : s.name
    // El blurb sin su "espacio 04 ·": el número ya va en el cromo
    const text = (en ? s.en.blurb : s.blurb).replace(/^[^·]*·\s*/, "")
    const show = () => setPeek(on ? `${name}: ${text}` : en ? "find it behind a hallway door." : "encuéntrala detrás de alguna puerta del pasillo.")
    const a = ART[s.id] ?? { ink: "#ececec", art: "?" }
    return (
      <button
        key={s.id}
        type="button"
        onClick={() => (on ? setBig(i) : show())}
        onMouseEnter={show}
        onMouseLeave={() => setPeek(null)}
        onFocus={show}
        onBlur={() => setPeek(null)}
        aria-label={on ? `${en ? "card" : "cromo"} ${i + 1}: ${name}` : `${en ? "card" : "cromo"} ${i + 1}: ${en ? "locked" : "bloqueado"}`}
        style={on ? { borderColor: a.ink } : undefined}
        className={`flex aspect-[5/7] flex-col border-2 bg-black p-1 text-left text-[#ececec] focus-visible:outline focus-visible:outline-1 focus-visible:outline-dotted focus-visible:outline-white ${on ? "" : "border-[#3a3a3a]"}`}
      >
        <span className="flex justify-between text-[10px] leading-none opacity-80">
          <span>#{String(i + 1).padStart(2, "0")}</span>
          <span>{on ? "*" : ""}</span>
        </span>
        {on ? (
          <pre aria-hidden="true" style={{ color: a.ink }} className="flex flex-1 items-center justify-center overflow-hidden text-[7px] leading-[1.05] sm:text-[8px]">
            {a.art}
          </pre>
        ) : (
          <span aria-hidden="true" className="flex flex-1 items-center justify-center bg-[repeating-linear-gradient(45deg,#1a1a1a_0_4px,#101010_4px_8px)] text-2xl opacity-60">
            ?
          </span>
        )}
        <span className="truncate text-center text-[10px] leading-tight">{on ? name : "???"}</span>
      </button>
    )
  }
  const tab = (k: typeof page, label: string, n: string) => (
    <button type="button" aria-pressed={page === k} onClick={() => setPage(k)} className={`ts-px-btn h-7 flex-1 px-2 ${page === k ? "ts-px-btn--on" : ""}`}>
      {label} <span className="opacity-70">{n}</span>
    </button>
  )
  return (
    <>
      <div className="flex gap-1">
        {tab("cromos", en ? "cards" : "cromos", `${got}/${SCENES_3D.length}`)}
        {tab("diario", en ? "journal" : "diario", `${read}/${notes.length}`)}
      </div>
      {page === "diario" ? (
        <ol className="grid gap-2">
          {notes.map((s) => {
            const n = NOTES[s.id]
            const name = en ? s.en.name : s.name
            if (visited.includes(noteKey(s.id)))
              return (
                <li key={s.id} className="ts-well bg-black px-2 py-1.5 leading-snug text-[#ececec]">
                  <span className="ts-bold block text-[11px]" style={{ color: ART[s.id]?.ink }}>
                    {name}
                  </span>
                  {en ? n.en : n.es}
                </li>
              )
            // Sin leer: la pista, si ya se conoce la sala; si no, primero hay que encontrarla
            return (
              <li key={s.id} className="px-2 py-1 leading-tight opacity-60">
                <span className="ts-bold">{visited.includes(s.id) ? name : "???"}</span> ·{" "}
                {visited.includes(s.id) ? (en ? n.hintEn : n.hint) : en ? "find the room first." : "primero encuentra la sala."}
              </li>
            )
          })}
        </ol>
      ) : (
        <>
      <div role="group" aria-label={en ? "room cards" : "cromos de las salas"} className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {SCENES_3D.map(card)}
      </div>
      <p role="status" className="ts-well min-h-9 bg-black px-2 py-1 text-center text-[11px] leading-tight text-[#ececec]">
        {peek ??
          (got === SCENES_3D.length
            ? en
              ? "album complete! tap any card to see it big."
              : "¡álbum completo! toca cualquier cromo para verlo en grande."
            : en
              ? `${SCENES_3D.length - got} to go: every hallway door hides a room, and walking in wins you its card. tap one you have to see it big.`
              : `te faltan ${SCENES_3D.length - got}: cada puerta del pasillo esconde una sala y al entrar ganas su cromo. toca uno que tengas para verlo en grande.`)}
      </p>
        </>
      )}
      {big !== null &&
        (() => {
          const s = SCENES_3D[big]
          const a = ART[s.id] ?? { ink: "#ececec", art: "?" }
          return (
            <dialog
              ref={dlg}
              onClose={() => setBig(null)}
              onClick={() => dlg.current?.close()}
              aria-label={en ? s.en.name : s.name}
              className="m-auto w-[min(92vw,380px)] border-2 bg-black p-3 text-[#ececec] backdrop:bg-black/70"
              style={{ borderColor: a.ink }}
            >
              <span className="flex justify-between text-xs leading-none opacity-80">
                <span>#{String(big + 1).padStart(2, "0")}</span>
                <span>*</span>
              </span>
              <pre aria-hidden="true" style={{ color: a.ink }} className="my-4 flex justify-center text-[13px] leading-[1.1] sm:text-[15px]">
                {a.art}
              </pre>
              <p className="ts-bold text-center">{en ? s.en.name : s.name}</p>
              <p className="mt-1 text-center text-[11px] leading-snug opacity-80">{(en ? s.en.blurb : s.blurb).replace(/^[^·]*·\s*/, "")}</p>
              <p className="mt-2 text-center text-[10px] opacity-50">{en ? "tap to close" : "toca para cerrar"}</p>
            </dialog>
          )
        })()}
      <p className="ts-bold">{en ? "special" : "especiales"}</p>
      <ul className="grid gap-0.5">
        {FEATS.map((f) => (
          <li key={f.id} className={visited.includes(f.id) ? "" : "opacity-50"}>
            {visited.includes(f.id) ? `■ ${en ? f.en : f.es}` : "???"}
          </li>
        ))}
      </ul>
    </>
  )
}
