import type React from "react"
import type { Metadata, Viewport } from "next"
import { Geist, Geist_Mono } from "next/font/google"
import localFont from "next/font/local"
import { Analytics } from "@vercel/analytics/next"
import BootScreen from "@/components/BootScreen"
import "./globals.css"

const _geist = Geist({ subsets: ["latin"] })
const _geistMono = Geist_Mono({ subsets: ["latin"] })
// La letra de tropi.OS: un mapa de bits de 16 px (ver .ts-os en globals.css). Es DotGothic16 recortada al latín,
// a 革命 y a los símbolos de la interfaz: la de Google trae 120 trozos de japonés que inflaban el CSS.
// Un kanji nuevo en la interfaz sale con otra letra hasta rehacer el archivo (pyftsubset sobre la original)
const dot = localFont({ src: "./fonts/DotGothic16-tropi.woff2", weight: "400", variable: "--font-dot" })

const DESCRIPTION =
  "Colectivo de músicos y artistas visuales de Venezuela, México y Argentina: vaporwave, sintetizadores y nostalgia caribeña. Radio Tropicks FM, mixes y espacios 3D."

export const metadata: Metadata = {
  metadataBase: new URL("https://tropicalsadness.com"),
  title: "Tropical Sadness 革命",
  description: DESCRIPTION,
  keywords: ["Tropical Sadness", "tropicalsadness", "vaporwave", "colectivo", "Venezuela", "Tropicks FM", "música electrónica", "arte visual"],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Tropical Sadness 革命",
    title: "Tropical Sadness 革命",
    description: DESCRIPTION,
    locale: "es_VE",
    images: [{ url: "/logo.png", width: 1280, height: 1080, alt: "Tropical Sadness 革命" }],
  },
  twitter: { card: "summary_large_image", title: "Tropical Sadness 革命", description: DESCRIPTION, images: ["/logo.png"] },
  generator: "Next.js",
}

// Le dice a Google (y a las IA) que este dominio es el sitio oficial del mismo colectivo de Bandcamp, SoundCloud, etc.
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "MusicGroup",
      "@id": "https://tropicalsadness.com/#colectivo",
      name: "Tropical Sadness",
      alternateName: ["Tropical Sadness 革命", "tropicalsadness"],
      url: "https://tropicalsadness.com",
      logo: "https://tropicalsadness.com/logo.png",
      description: DESCRIPTION,
      genre: ["Vaporwave", "Electrónica", "Experimental"],
      foundingLocation: { "@type": "Place", name: "Venezuela" },
      sameAs: [
        "https://tropicalsadness.bandcamp.com",
        "https://soundcloud.com/tropicalsadness",
        "https://www.instagram.com/tropical.sadness.crew/",
        "https://www.youtube.com/channel/UCGipiTbdHIXTjG8QdsEPIwQ",
        "https://www.facebook.com/tropicalsadness",
        "https://vk.ru/tropicalsadness",
      ],
    },
    { "@type": "WebSite", url: "https://tropicalsadness.com", name: "Tropical Sadness 革命", inLanguage: "es", publisher: { "@id": "https://tropicalsadness.com/#colectivo" } },
  ],
}

// Sin zoom con los dedos: en el celular pellizcar la página la descuadraba (el zoom del 3D es propio)
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es" className={`${dot.variable} bg-black`}>
      <body className={`font-sans antialiased bg-black`}>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
        {children}
        <BootScreen />
        <Analytics />
      </body>
    </html>
  )
}
