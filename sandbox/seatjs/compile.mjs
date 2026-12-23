import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'

const revision = 'ef4f9ab1d4c19b60ccaa42e52c294a11c410366f'
const vendor = resolve('node_modules/.fenix-seatjs')
const git = (...args) => execFileSync('git', ['-C', vendor, ...args], { encoding: 'utf8' }).trim()
if (!existsSync(vendor)) execFileSync('git', ['init', vendor])
if (!existsSync(resolve(vendor, 'packages/core/src/index.ts')) || git('rev-parse', 'HEAD') !== revision) {
  git('fetch', '--depth=1', 'https://github.com/awecode/seatjs.git', revision)
  git('checkout', '--detach', revision)
}

const core = resolve(vendor, 'packages/core/src/index.ts')
const root = resolve('sandbox/seatjs')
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
