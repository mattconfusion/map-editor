import { useStore } from '../store'
import { defaultLayers } from '../model/project'
import { newId } from '../util/prng'

export function LayersPanel() {
  const project = useStore((s) => s.project)
  const activeLayerId = useStore((s) => s.activeLayerId)
  const selection = useStore((s) => s.selection)
  const { edit, set } = useStore.getState()

  const patchLayer = (id: string, fn: (l: (typeof project.layers)[number]) => void) =>
    edit((d) => {
      const l = d.layers.find((x) => x.id === id)
      if (l) fn(l)
    })

  const move = (id: string, delta: number) =>
    edit((d) => {
      const i = d.layers.findIndex((l) => l.id === id)
      const j = i + delta
      if (j < 0 || j >= d.layers.length) return
      ;[d.layers[i], d.layers[j]] = [d.layers[j], d.layers[i]]
    })

  // layers are listed top-most first, like most editors
  const layers = [...project.layers].reverse()

  return (
    <div className="panel-body">
      <section>
        <h3>Layers</h3>
        <button
          onClick={() => {
            const id = newId()
            edit((d) => { d.layers.push({ ...defaultLayers()[0], id, name: `Layer ${d.layers.length + 1}` }) })
            set({ activeLayerId: id })
          }}
        >
          Add layer
        </button>
        <ul className="layers">
          {layers.map((l) => (
            <li key={l.id} className={l.id === activeLayerId ? 'active' : ''}>
              <div className="layer-head" onClick={() => set({ activeLayerId: l.id })}>
                <button title="Visible" onClick={(e) => { e.stopPropagation(); patchLayer(l.id, (x) => { x.visible = !x.visible }) }}>
                  {l.visible ? '👁' : '—'}
                </button>
                <button title="Locked" onClick={(e) => { e.stopPropagation(); patchLayer(l.id, (x) => { x.locked = !x.locked }) }}>
                  {l.locked ? '🔒' : '🔓'}
                </button>
                <input
                  value={l.name}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => patchLayer(l.id, (x) => { x.name = e.target.value })}
                />
                <button title="Move up" onClick={(e) => { e.stopPropagation(); move(l.id, 1) }}>↑</button>
                <button title="Move down" onClick={(e) => { e.stopPropagation(); move(l.id, -1) }}>↓</button>
                <button
                  title="Delete layer"
                  disabled={project.layers.length < 2}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (l.objects.length && !confirm(`Delete “${l.name}” and its ${l.objects.length} objects?`)) return
                    edit((d) => { d.layers = d.layers.filter((x) => x.id !== l.id) })
                    if (activeLayerId === l.id) set({ activeLayerId: project.layers.find((x) => x.id !== l.id)!.id })
                  }}
                >
                  ✕
                </button>
              </div>
              <ul>
                {l.objects.map((o) => (
                  <li key={o.id} className={o.id === selection ? 'sel' : ''} onClick={() => set({ selection: o.id, tab: 'object' })}>
                    {o.name}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
