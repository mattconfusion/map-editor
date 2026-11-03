/** Grey for a tone in [0, 1] (0 = black, 1 = white), as a hex colour. */
export function grey(tone: number): string {
  const g = Math.round(Math.min(1, Math.max(0, tone)) * 255)
    .toString(16)
    .padStart(2, '0')
  return `#${g}${g}${g}`
}
