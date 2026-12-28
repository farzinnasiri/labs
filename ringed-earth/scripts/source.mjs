import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import sharp from 'sharp'

mkdirSync('.work', { recursive: true })
export function source(id) {
  const file = '.work/' + id + '.jpg'
  if (!existsSync(file)) execFileSync('curl', [
    '-sSfL', '-A', 'RingedEarth/1.0',
    'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/' + id + '.jpg',
    '-o', file,
  ])
  return sharp(file)
}

