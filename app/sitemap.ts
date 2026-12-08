import type { MetadataRoute } from "next"

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://tropicalsadness.com", changeFrequency: "weekly", priority: 1 },
    { url: "https://tropicalsadness.com/3d", changeFrequency: "weekly", priority: 0.8 },
  ]
}
