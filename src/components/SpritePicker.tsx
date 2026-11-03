import { useStore } from '../store'
import { CATEGORIES, spritesIn } from '../assets/sprites'

/** Thumbnails of every sprite, grouped by category. Sprites are black on white, so they sit on a white tile. */
export function SpritePicker({ value, onChange, categories = CATEGORIES }: { value: string; onChange: (id: string) => void; categories?: readonly string[] }) {
  useStore((s) => s.assetsVersion) // redraw when sprites load or change
  return (
    <div>
      {categories.map((cat) => {
        const list = spritesIn(cat)
        if (!list.length) return null
        return (
          <div key={cat}>
            <div className="sprite-group">{cat}</div>
            <div className="sprite-grid">
              {list.map((s) => (
                <button key={s.id} className={s.id === value ? 'on' : ''} title={s.name} onClick={() => onChange(s.id)}>
                  <svg viewBox={`-1 -1 ${s.box.w + 2} ${s.box.h + 2}`} width="100%" height="100%" dangerouslySetInnerHTML={{ __html: s.markup }} />
                </button>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
