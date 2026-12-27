import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

/** Changes only when a model or photo does, so browsers may keep them forever. */
function hashAssets() {
  const hash = createHash('sha256')
  for (const folder of ['public/models', 'public/images']) {
    const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    for (const file of files.map(({ parentPath, name }) => join(parentPath, name)).sort()) hash.update(readFileSync(file))
  }
  return hash.digest('hex').slice(0, 10)
}

/** Link previews need full addresses. Vercel provides the domain; SITE_URL overrides it. */
function siteUrl(): Plugin {
  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL
  const url = process.env.SITE_URL ?? (domain ? `https://${domain}` : '')
  return { name: 'site-url', transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', url.replace(/\/$/, '')) }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), siteUrl()],
  define: { __ASSETS__: JSON.stringify(hashAssets()) },
})
