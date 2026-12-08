import type { MetadataRoute } from "next"

// Todo abierto, también a los rastreadores de IA (GPTBot, ClaudeBot, PerplexityBot, Google-Extended): queremos que nos citen
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: "https://tropicalsadness.com/sitemap.xml",
    host: "https://tropicalsadness.com",
  }
}
