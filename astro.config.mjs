// @ts-check
import { defineConfig } from 'astro/config'
import vercel from '@astrojs/vercel'
import react from '@astrojs/react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  adapter: vercel({
    webAnalytics: { enabled: true },
    maxDuration: 60,
    includeFiles: ['al2023.tar.br','chromium.br','fonts.tar.br','swiftshader.tar.br']
      .map(file => 'node_modules/@sparticuz/chromium/bin/' + file),
  }),
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },
})
