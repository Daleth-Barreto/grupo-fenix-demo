import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { build } from 'vite'

const revision = 'ef4f9ab1d4c19b60ccaa42e52c294a11c410366f'
const vendor = process.env.VERCEL
  ? mkdtempSync(resolve(tmpdir(), 'fenix-seatjs-'))
  : resolve('node_modules/.fenix-seatjs')
// Vercel can restore node_modules without nested .git directories. Never let
// Git discover the parent repository when preparing the pinned dependency.
const gitDir = resolve(vendor, '.git')
const git = (...args) => execFileSync('git', ['--git-dir', gitDir, '--work-tree', vendor, ...args], { encoding: 'utf8' }).trim()
const fresh = !existsSync(resolve(gitDir, 'HEAD'))
if (fresh) execFileSync('git', ['init', vendor])
if (fresh || !existsSync(resolve(vendor, 'packages/core/src/index.ts')) || git('rev-parse', 'HEAD') !== revision) {
  git('fetch', '--depth=1', 'https://github.com/awecode/seatjs.git', revision)
  git('checkout', '--detach', revision)
}

const core = resolve(vendor, 'packages/core/src/index.ts')
const root = resolve('src/seatjs')
const compile = async (entry, ssr) => {
  const result = await build({
    root, configFile: false, envFile: false,
    plugins: [{
      name: 'fenix-seatjs-row-overview',
      enforce: 'pre',
      transform(code, id) {
        // El contenedor de la app permite desplazar el lienzo ancho en teléfonos.
        if (id.includes('/designer/src/styles.css')) return code.replace('@media (max-width: 767px)', '@media print')
        if (!id.endsWith('/core/src/seatmap.ts')) return
        // El resumen por bloques usa el nombre de sección como clave. Las filas
        // independientes de Wix carecen de ese nombre y necesitan el dibujo real.
        const condition = 'this.#floorSeats.length >= LOD_SEATS && this.#floorSections.length > 0'
        if (!code.includes(condition)) throw Error('Revisa la vista general de SeatJS al actualizar el SDK.')
        return code.replace(condition, condition + ' && this.#floorSections.every(section => section.label)')
      },
    }],
    resolve: { alias: { '@seatjs/core': core, '@seatjs/designer': resolve(vendor, 'packages/designer/src/index.ts') } },
    esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
    build: {
      write: false, ssr,
      lib: { entry, formats: ['es'] },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  })
  return result[0].output.find(file => file.type === 'chunk').code
}

export { compile, core, root, vendor }
