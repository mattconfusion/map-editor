import type { Pt } from '../model/types'

/** Spatial hash of points for "is anything within r of here" queries. */
export class PointGrid<T extends Pt> {
  private cells = new Map<string, T[]>()
  private cell: number
  constructor(cell: number) {
    this.cell = cell
  }
  add(p: T) {
    const k = `${Math.floor(p.x / this.cell)},${Math.floor(p.y / this.cell)}`
    const bucket = this.cells.get(k)
    if (bucket) bucket.push(p)
    else this.cells.set(k, [p])
  }
  /** first point within r that satisfies `accept`, or null */
  find(x: number, y: number, r: number, accept: (p: T) => boolean = () => true): T | null {
    const cx = Math.floor(x / this.cell)
    const cy = Math.floor(y / this.cell)
    const reach = Math.ceil(r / this.cell)
    for (let i = -reach; i <= reach; i++)
      for (let j = -reach; j <= reach; j++)
        for (const q of this.cells.get(`${cx + i},${cy + j}`) ?? [])
          if (Math.hypot(q.x - x, q.y - y) < r && accept(q)) return q
    return null
  }
}
