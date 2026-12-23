import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compile, core, root, vendor } from './compile.mjs'

mkdirSync('public/seatjs', { recursive: true })
mkdirSync('src/generated', { recursive: true })
copyFileSync(resolve(vendor, 'LICENSE'), 'public/seatjs/license.txt')
copyFileSync(resolve(root, 'puebla.json'), 'public/seatjs/puebla.json')
writeFileSync('public/seatjs/main.js', await compile(resolve(root, 'main.js'), false))
writeFileSync('src/generated/seatjs.mjs', await compile(core, true))
