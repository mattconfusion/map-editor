/**
 * Computer Modern (the CMU Unicode fonts, SIL Open Font License) is bundled in `public/fonts`. In the editor
 * the browser loads it from `index.css`. An exported SVG or PNG cannot reach out to a web server for a
 * font, so the faces a map actually uses are embedded in the file as data URIs.
 */
export interface FontFile {
  family: string
  weight: 400 | 700
  style: 'normal' | 'italic'
  file: string
}

export const FONT_FILES: FontFile[] = [
  { family: 'CMU Serif', weight: 400, style: 'normal', file: 'cmu-serif-500-roman.woff2' },
  { family: 'CMU Serif', weight: 400, style: 'italic', file: 'cmu-serif-500-italic.woff2' },
  { family: 'CMU Serif', weight: 700, style: 'normal', file: 'cmu-serif-700-roman.woff2' },
  { family: 'CMU Serif', weight: 700, style: 'italic', file: 'cmu-serif-700-italic.woff2' },
  { family: 'CMU Sans Serif', weight: 400, style: 'normal', file: 'cmu-sans-serif-500-roman.woff2' },
  { family: 'CMU Sans Serif', weight: 400, style: 'italic', file: 'cmu-sans-serif-500-italic.woff2' },
  { family: 'CMU Sans Serif', weight: 700, style: 'normal', file: 'cmu-sans-serif-700-roman.woff2' },
  { family: 'CMU Typewriter Text', weight: 400, style: 'normal', file: 'cmu-typewriter-text-500-roman.woff2' },
  { family: 'CMU Typewriter Text', weight: 700, style: 'normal', file: 'cmu-typewriter-text-700-roman.woff2' },
]

const FAMILIES = [...new Set(FONT_FILES.map((f) => f.family))]
const data = new Map<string, string>()
let loading: Promise<void> | null = null

/** Store a font file's data URI. The loader uses this; tests can too. */
export const registerFontData = (file: string, dataUri: string) => void data.set(file, dataUri)

function toDataUri(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:font/woff2;base64,${btoa(bin)}`
}

/** Fetch the bundled fonts (once). Resolves quietly if they cannot be fetched; labels then fall back to installed fonts. */
export function loadFonts(): Promise<void> {
  loading ??= (async () => {
    const base = `${import.meta.env.BASE_URL}fonts/`
    await Promise.all(
      FONT_FILES.map(async (f) => {
        if (data.has(f.file)) return
        try {
          const res = await fetch(base + f.file)
          if (res.ok) data.set(f.file, toDataUri(await res.arrayBuffer()))
        } catch {
          /* offline or missing: fall back to whatever is installed */
        }
      }),
    )
  })()
  return loading
}

/** The closest bundled face to what was asked for: exact, else the same weight, else the same style, else regular. */
function pick(family: string, bold: boolean, italic: boolean): FontFile | undefined {
  const faces = FONT_FILES.filter((f) => f.family === family)
  const w = bold ? 700 : 400
  const st = italic ? 'italic' : 'normal'
  return (
    faces.find((f) => f.weight === w && f.style === st) ??
    faces.find((f) => f.weight === w) ??
    faces.find((f) => f.style === st) ??
    faces[0]
  )
}

/**
 * `@font-face` rules for the bundled fonts used by the `<text>` elements in `markup`, with the font data
 * inlined. Empty when no bundled font is used or the files have not been loaded.
 */
export function fontFaceCss(markup: string): string {
  const rules = new Map<string, string>()
  for (const m of markup.matchAll(/<text\b[^>]*>/g)) {
    const tag = m[0]
    const family = FAMILIES.find((f) => tag.includes(`'${f}'`))
    if (!family) continue
    const bold = tag.includes('font-weight="bold"')
    const italic = tag.includes('font-style="italic"')
    const face = pick(family, bold, italic)
    const uri = face && data.get(face.file)
    if (!face || !uri) continue
    // declared with the weight and style that were asked for, so a missing italic is not synthesised on top
    const key = `${family}|${bold}|${italic}`
    rules.set(
      key,
      `@font-face{font-family:'${family}';font-weight:${bold ? 700 : 400};font-style:${italic ? 'italic' : 'normal'};src:url(${uri}) format('woff2')}`,
    )
  }
  return [...rules.values()].join('')
}
