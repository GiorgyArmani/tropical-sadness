import { Suspense } from "react"
import TropicalSadnessLanding from "@/components/TropicalSadnessLanding"

export default function Home() {
  return (
    <>
      {/* La portada se dibuja en el navegador: este texto es lo que leen Google, las IA y los lectores de pantalla */}
      <section className="sr-only">
        <h1>Tropical Sadness 革命</h1>
        <p>
          Tropical Sadness es un colectivo de músicos y artistas visuales con base entre Venezuela, México y Argentina. Mezclamos sintetizadores, samples,
          vaporwave, música criolla y electrónica con una estética de crítica social y nostalgia caribeña.
        </p>
        <p>
          En tropi.OS suena la radio Tropicks FM, están nuestros mixes y lanzamientos (Tristeza Tropical Vol. 1, Tropical Sadness Vol. 2 y Vol. 3, Mia), y
          puedes entrar a los <a href="/3d">espacios 3D en ASCII</a> para recorrerlos con otras personas.
        </p>
      </section>
      <Suspense>
        <TropicalSadnessLanding />
      </Suspense>
    </>
  )
}
