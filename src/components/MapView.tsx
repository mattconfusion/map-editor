import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as RPointerEvent } from 'react'
import { useStore } from '../store'
import type { HillObject, MapObject, Pt, Rect } from '../model/types'
import { createHill } from '../model/hills'
import { createScatter, createStamp } from '../model/scatter'
import { createBridge, findCrossings, nearestCrossing } from '../model/bridges'
import { createArrow, createCompass, createLabel, createScaleBar } from '../model/annotation'
import { metersPerPx } from '../model/units'
import { hitPriority, hitShape } from './hit'
import { isTypingTarget } from '../util/typing'
import { getSprite } from '../assets/sprites'
import { boundaries, canvasPx, findObject, insertNode, minNodes, removeNode, sectionRect } from '../model/project'
import { newId, newSeed } from '../util/prng'
import { flatten, isClosed, nearestSegment, outlineD, pathD } from '../render/geometry'
import { GUIDE_COLOR, LINE_PRESETS, renderContent } from '../render/svg'

type Drag =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { kind: 'node'; id: string; index: number }
  | { kind: 'move'; id: string; start: Pt; orig: Pt[]; holes: Pt[][] }
  | { kind: 'brush' }
  | { kind: 'secline'; axis: 'v' | 'h'; index: number }

const SNAP_PX = 8
const MIN_GAP = 0.01

/** Small arrows pointing downhill from the crest, shown while a hill is selected. */
function downhillArrows(o: HillObject, zoom: number) {
  const s = flatten(o.points, o.smooth, 10, o.closed)
  const sign = o.downhill === 'left' ? 1 : -1
  const count = Math.min(6, Math.max(2, Math.floor(s.length / 8)))
  const len = 16 / zoom
  const head = 4 / zoom
  const d: string[] = []
  for (let k = 0; k < count; k++) {
    const i = Math.min(s.length - 2, Math.round(((k + 0.5) / count) * (s.length - 1)))
    const a = s[i].p
    const b = s[i + 1].p
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const t = { x: (b.x - a.x) / l, y: (b.y - a.y) / l }
    const n = { x: sign * t.y, y: sign * -t.x }
    const tip = { x: a.x + n.x * len, y: a.y + n.y * len }
    d.push(
      `M${a.x} ${a.y}L${tip.x} ${tip.y}` +
        `M${tip.x - n.x * head + t.x * head * 0.6} ${tip.y - n.y * head + t.y * head * 0.6}L${tip.x} ${tip.y}` +
        `L${tip.x - n.x * head - t.x * head * 0.6} ${tip.y - n.y * head - t.y * head * 0.6}`,
    )
  }
  return <path d={d.join('')} fill="none" stroke={GUIDE_COLOR} strokeWidth={1.5 / zoom} pointerEvents="none" />
}

export function MapView() {
  const project = useStore((s) => s.project)
  const tool = useStore((s) => s.tool)
  const selection = useStore((s) => s.selection)
  const node = useStore((s) => s.node)
  const snap = useStore((s) => s.snap)
  const preview = useStore((s) => s.preview)
  const activeSection = useStore((s) => s.activeSection)
  const focus = useStore((s) => s.focus)
  const scatterMode = useStore((s) => s.scatterMode)
  const brushRadius = useStore((s) => s.brushRadius)
  const scatterSmooth = useStore((s) => s.scatterSmooth)
  const stampSprite = useStore((s) => s.stampSprite)
  const assetsVersion = useStore((s) => s.assetsVersion)
  const { edit, checkpoint, set } = useStore.getState()

  const wrap = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 })
  const [drawing, setDrawing] = useState<Pt[]>([])
  const [cursor, setCursor] = useState<Pt | null>(null)
  const [space, setSpace] = useState(false)

  const brushTool = tool === 'scatter' && scatterMode === 'brush'
  const stampTool = tool === 'stamp'
  const bridgeTool = tool === 'bridge'
  const labelMode = useStore((s) => s.labelMode)
  const pointTool = (tool === 'label' && labelMode === 'point') || tool === 'marks'
  const drawingTool = tool === 'line' || tool === 'hill' || tool === 'arrow' || tool === 'clearing' || (tool === 'label' && labelMode === 'path') || (tool === 'scatter' && scatterMode === 'area')
  const brushPts = useRef<Pt[]>([])
  const { w: W, h: H } = canvasPx(project.canvas)
  const u = project.styleSheet.unit

  const markup = useMemo(
    () => renderContent(project, { mode: 'editor', sectionLines: true, sectionLabels: true, frame: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, assetsVersion],
  )

  // where a bridge could go, shown while the Bridge tool is active
  const crossings = useMemo(() => (bridgeTool ? findCrossings(project) : []), [bridgeTool, project])

  useEffect(() => {
    const el = wrap.current!
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fit = useCallback(
    (rect: Rect) => {
      if (!size.w) return
      const pad = 48
      const zoom = Math.min((size.w - pad * 2) / rect.w, (size.h - pad * 2) / rect.h)
      setView({ zoom, x: (size.w - rect.w * zoom) / 2 - rect.x * zoom, y: (size.h - rect.h * zoom) / 2 - rect.y * zoom })
    },
    [size.w, size.h],
  )

  const sizeReady = size.w > 0
  useEffect(() => {
    if (sizeReady) fit(focus.rect ?? { x: 0, y: 0, w: W, h: H })
    // fit only when asked (focus) or when the container first gets a size
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus.nonce, sizeReady])

  // wheel zoom around the cursor; needs a non-passive listener to prevent page scroll
  useEffect(() => {
    const el = wrap.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      setView((v) => {
        const zoom = Math.min(40, Math.max(0.02, v.zoom * Math.exp(-e.deltaY * 0.0015)))
        const k = zoom / v.zoom
        return { zoom, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) {
        setSpace(true)
        e.preventDefault()
      }
    }
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  const finishDrawing = useCallback(
    (pts: Pt[], brush = false) => {
      setDrawing([])
      brushPts.current = []
      const st = useStore.getState()
      const current = st.tool

      if (current === 'clearing') {
        const target = st.clearingFor
        set({ tool: 'select', clearingFor: null })
        if (pts.length < 3 || !target) return
        edit((d) => {
          const f = findObject(d, target)
          if (f && f.object.type === 'Scatter') f.object.holes.push(pts)
        })
        return
      }

      const layer = st.project.layers.find((l) => l.id === st.activeLayerId)
      if (!layer || layer.locked) return
      const index = layer.objects.length + 1
      let obj: MapObject
      if (current === 'arrow' || current === 'label') {
        if (pts.length < 2) return
        obj = current === 'arrow' ? createArrow(st.arrowKind, pts, index) : createLabel(st.labelPreset, pts, index)
      } else if (current === 'scatter') {
        if (pts.length < (brush ? 1 : 3)) return
        obj = createScatter(st.scatterPreset, brush ? 'brush' : 'polygon', pts, newSeed(), index, st.brushRadius, st.scatterSmooth)
      } else {
        if (pts.length < 2) return
        if (current === 'hill') {
          obj = createHill(st.hillPreset, pts, newSeed(), index)
        } else {
          const preset = st.linePreset
          obj = {
            id: newId(),
            type: 'Line',
            name: `${LINE_PRESETS[preset].label} ${index}`,
            seed: newSeed(),
            preset,
            points: pts,
            smooth: true,
            widthScale: 1,
            // rivers start narrow at the source and widen downstream, with a sparse dotted bank
            widths: pts.map((_, i) => (preset === 'river' ? 0.7 + (0.6 * i) / Math.max(1, pts.length - 1) : 1)),
            startCap: 'butt',
            endCap: 'butt',
            ...(preset === 'river' ? { bank: { stipple: 'both' as const, density: 0.5, band: 4 } } : {}),
          }
        }
      }
      edit((d) => d.layers.find((l) => l.id === st.activeLayerId)!.objects.push(obj))
      set({ selection: obj.id, tool: 'select', tab: 'object' })
    },
    [edit, set],
  )

  // Enter finishes, Escape cancels a line being drawn
  useEffect(() => {
    if (!drawing.length) return
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      if (e.key === 'Enter') finishDrawing(drawing)
      if (e.key === 'Escape') setDrawing([])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawing, finishDrawing])
  useEffect(() => {
    if (!drawingTool && !brushTool) setDrawing([])
  }, [tool, drawingTool, brushTool])

  const toDoc = (e: { clientX: number; clientY: number }): Pt => {
    const r = wrap.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left - view.x) / view.zoom, y: (e.clientY - r.top - view.y) / view.zoom }
  }

  const snapPt = (p: Pt): Pt => {
    if (!snap) return p
    const { xs, ys } = boundaries(project)
    const tol = SNAP_PX / view.zoom
    const cx = xs.slice(0, -1).map((x, i) => (x + xs[i + 1]) / 2)
    const cy = ys.slice(0, -1).map((y, i) => (y + ys[i + 1]) / 2)
    const near = (v: number, c: number[]) => c.find((t) => Math.abs(t - v) <= tol)
    return { x: near(p.x, [...xs, ...cx]) ?? p.x, y: near(p.y, [...ys, ...cy]) ?? p.y }
  }

  const startDrag = (e: RPointerEvent, d: Drag) => {
    e.stopPropagation()
    svg.current!.setPointerCapture(e.pointerId)
    if (d.kind !== 'pan') checkpoint()
    drag.current = d
  }

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    const panning = tool === 'pan' || space || e.button === 1
    if (panning) {
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }
      return
    }
    if (e.button !== 0) return
    if (brushTool) {
      e.currentTarget.setPointerCapture(e.pointerId)
      brushPts.current = [snapPt(toDoc(e))]
      setDrawing(brushPts.current)
      drag.current = { kind: 'brush' }
      return
    }
    if (pointTool) {
      const st = useStore.getState()
      const layer = st.project.layers.find((l) => l.id === st.activeLayerId)
      if (!layer || layer.locked) return
      const at = snapPt(toDoc(e))
      const index = layer.objects.length + 1
      const obj =
        st.tool === 'label'
          ? createLabel(st.labelPreset, [at], index)
          : st.markKind === 'scalebar'
            ? createScaleBar(at, st.project, index)
            : createCompass(st.markKind, at, index)
      edit((d) => d.layers.find((l) => l.id === layer.id)!.objects.push(obj))
      // switch to Select so the new object can be edited straight away
      set({ selection: obj.id, tool: 'select', tab: 'object' })
      return
    }
    if (bridgeTool) {
      const st = useStore.getState()
      const at = snapPt(toDoc(e))
      // snap to a crossing close to the click, taking its angle and span from the road and river
      const crossing = nearestCrossing(st.project, at, 40 * u)
      const variant = st.bridgeVariant === 'auto' ? undefined : st.bridgeVariant
      const target = st.project.layers.find((l) => l.id === (crossing?.layerId ?? st.activeLayerId))
      const layer = target && !target.locked ? target : st.project.layers.find((l) => l.id === st.activeLayerId)
      if (!layer || layer.locked) return
      const index = st.project.layers.reduce((n, l) => n + l.objects.length, 0) + 1
      const bridge = crossing
        ? createBridge(crossing.point, crossing.angle, crossing.length, crossing.width, variant ?? crossing.variant, index)
        : createBridge(at, 0, 22, 9, variant ?? 'wooden', index)
      edit((d) => d.layers.find((l) => l.id === layer.id)!.objects.push(bridge))
      set({ selection: bridge.id, tab: 'object' })
      return
    }
    if (stampTool) {
      const st = useStore.getState()
      const layer = st.project.layers.find((l) => l.id === st.activeLayerId)
      if (!layer || layer.locked) return
      const stamp = createStamp(st.stampSprite, snapPt(toDoc(e)), newSeed(), layer.objects.length + 1)
      if (st.stampFence !== 'none') {
        stamp.fence.enabled = true
        stamp.fence.style = st.stampFence
      }
      edit((d) => d.layers.find((l) => l.id === st.activeLayerId)!.objects.push(stamp))
      set({ selection: stamp.id, tab: 'object' })
      return
    }
    if (drawingTool) {
      if (e.detail >= 2) return finishDrawing(drawing)
      setDrawing([...drawing, snapPt(toDoc(e))])
      return
    }
    set({ selection: null })
  }

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current
    const p = toDoc(e)
    if (drawingTool || stampTool || bridgeTool) setCursor(snapPt(p))
    if (!d) return
    if (d.kind === 'brush') {
      const last = brushPts.current[brushPts.current.length - 1]
      if (Math.hypot(p.x - last.x, p.y - last.y) > useStore.getState().brushRadius * u * 0.35) {
        brushPts.current = [...brushPts.current, p]
        setDrawing(brushPts.current)
      }
    } else if (d.kind === 'pan') {
      setView((v) => ({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy }))
    } else if (d.kind === 'node') {
      const q = snapPt(p)
      edit((draft) => {
        const f = findObject(draft, d.id)
        if (f) f.object.points[d.index] = q
      }, { history: false })
    } else if (d.kind === 'move') {
      const dx = p.x - d.start.x
      const dy = p.y - d.start.y
      edit((draft) => {
        const f = findObject(draft, d.id)
        if (!f) return
        f.object.points = d.orig.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }))
        if (f.object.type === 'Scatter') f.object.holes = d.holes.map((h) => h.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })))
      }, { history: false })
    } else if (d.kind === 'secline') {
      edit((draft) => {
        const arr = d.axis === 'v' ? draft.sections.vertical : draft.sections.horizontal
        const frac = d.axis === 'v' ? p.x / W : p.y / H
        const lo = (arr[d.index - 1] ?? 0) + MIN_GAP
        const hi = (arr[d.index + 1] ?? 1) - MIN_GAP
        arr[d.index] = Math.min(hi, Math.max(lo, frac))
      }, { history: false })
    }
  }

  const onPointerUp = () => {
    const wasBrush = drag.current?.kind === 'brush'
    drag.current = null
    if (wasBrush) finishDrawing(brushPts.current, true)
  }

  const selected = findObject(project, selection)
  const hit = (obj: MapObject, locked: boolean) => {
    const common = {
      className: locked ? 'hit locked' : 'hit',
      onPointerDown: (e: RPointerEvent) => {
        if (tool !== 'select' || locked || e.button !== 0) return
        set({ selection: obj.id, tab: 'object' })
        startDrag(e, {
          kind: 'move',
          id: obj.id,
          start: toDoc(e),
          orig: obj.points,
          holes: obj.type === 'Scatter' ? obj.holes : [],
        })
      },
      onDoubleClick: (e: React.MouseEvent) => {
        if (tool !== 'select' || locked || obj.type === 'Stamp' || obj.type === 'Bridge' || obj.type === 'Compass' || obj.type === 'ScaleBar') return
        if (obj.type === 'Label' && obj.points.length < 2) return
        // a closed outline also has the segment from its last node back to its first
        const pts = isClosed(obj) ? [...obj.points, obj.points[0]] : obj.points
        const near = nearestSegment(pts, toDoc(e))
        if (!near) return
        edit((d) => {
          const f = findObject(d, obj.id)
          if (f) insertNode(f.object, near.index + 1, near.point)
        })
      },
    }
    const shape = hitShape(obj, { u, zoom: view.zoom, metersPerPx: metersPerPx(project.canvas) })
    const cls = `${common.className}${shape.fill ? ' fill' : ''}`
    if (shape.kind === 'circle') return <circle key={obj.id} {...common} className={cls} cx={shape.cx} cy={shape.cy} r={shape.r} />
    if (shape.kind === 'rect')
      return (
        <rect
          key={obj.id}
          {...common}
          className={cls}
          x={shape.x}
          y={shape.y}
          width={shape.w}
          height={shape.h}
          transform={shape.angle ? `rotate(${shape.angle} ${shape.ax} ${shape.ay})` : undefined}
        />
      )
    return <path key={obj.id} {...common} className={cls} d={shape.d} strokeWidth={shape.width} />
  }

  const s = project.sections
  const showHandles = tool === 'select' && s.mode === 'custom' && s.display !== 'off' && !preview
  const handleR = 5 / view.zoom
  const sr = activeSection ? sectionRect(project, activeSection.col, activeSection.row) : null
  const cls = tool === 'pan' || space ? 'pan' : drawingTool || brushTool || stampTool || bridgeTool || pointTool ? 'draw' : ''

  return (
    <div className={`mapview ${cls}`} ref={wrap}>
      <svg
        ref={svg}
        width={size.w}
        height={size.h}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setCursor(null)}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <rect className="page" width={W} height={H} />
          <g dangerouslySetInnerHTML={{ __html: markup }} />
          {!preview && (
            <g className="overlay">
              {sr && <rect x={sr.x} y={sr.y} width={sr.w} height={sr.h} fill={GUIDE_COLOR} fillOpacity={0.07} pointerEvents="none" />}
              {project.layers
                .flatMap((l) => (l.visible ? l.objects.map((o) => ({ o, locked: l.locked })) : []))
                .sort((a, b) => hitPriority(a.o) - hitPriority(b.o))
                .map(({ o, locked }) => hit(o, locked))}
              {selected && tool === 'select' && (
                <g>
                  {selected.object.type === 'Scatter' && selected.object.shape === 'brush' && (
                    <path
                      d={outlineD(selected.object)}
                      fill="none"
                      stroke={GUIDE_COLOR}
                      strokeOpacity={0.12}
                      strokeWidth={2 * selected.object.radius * u}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pointerEvents="none"
                    />
                  )}
                  {selected.object.type === 'Scatter' &&
                    selected.object.holes.map((h, i) => (
                      <path
                        key={i}
                        d={pathD(h, !!(selected.object as { smooth?: boolean }).smooth, undefined, true)}
                        fill={GUIDE_COLOR}
                        fillOpacity={0.1}
                        stroke={GUIDE_COLOR}
                        strokeDasharray={`${4 / view.zoom} ${3 / view.zoom}`}
                        strokeWidth={1.5 / view.zoom}
                        pointerEvents="none"
                      />
                    ))}
                  {outlineD(selected.object) && (
                    <path
                      d={outlineD(selected.object)}
                      fill="none"
                      stroke={GUIDE_COLOR}
                      strokeWidth={1.5 / view.zoom}
                      pointerEvents="none"
                    />
                  )}
                  {selected.object.type === 'Hill' && downhillArrows(selected.object, view.zoom)}
                  {selected.object.type === 'Bridge' && (
                    <rect
                      x={selected.object.points[0].x - (selected.object.length * u) / 2}
                      y={selected.object.points[0].y - (selected.object.width * u) / 2}
                      width={selected.object.length * u}
                      height={selected.object.width * u}
                      transform={`rotate(${selected.object.angle} ${selected.object.points[0].x} ${selected.object.points[0].y})`}
                      fill="none"
                      stroke={GUIDE_COLOR}
                      strokeWidth={1.5 / view.zoom}
                      strokeDasharray={`${4 / view.zoom} ${3 / view.zoom}`}
                      pointerEvents="none"
                    />
                  )}
                  {!selected.layer.locked &&
                    selected.object.points.map((pt, i) => (
                      <circle
                        key={i}
                        className={selected.object.id === selection && node === i ? 'node on' : 'node'}
                        cx={pt.x}
                        cy={pt.y}
                        r={handleR}
                        strokeWidth={1.5 / view.zoom}
                        onPointerDown={(e) => {
                          if (e.button === 0) {
                            set({ node: i })
                            startDrag(e, { kind: 'node', id: selected.object.id, index: i })
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation()
                          if (selected.object.points.length <= minNodes(selected.object)) return
                          edit((d) => {
                            const f = findObject(d, selected.object.id)
                            if (f) removeNode(f.object, i)
                          })
                        }}
                      />
                    ))}
                </g>
              )}
              {showHandles && (
                <g>
                  {s.vertical.map((v, i) => (
                    <g key={`v${i}`} onPointerDown={(e) => e.button === 0 && startDrag(e, { kind: 'secline', axis: 'v', index: i })}>
                      <line className="sec-hit ew" x1={v * W} x2={v * W} y1={0} y2={H} strokeWidth={12 / view.zoom} />
                      <circle className="node" cx={v * W} cy={H / 2} r={handleR * 1.3} strokeWidth={1.5 / view.zoom} />
                    </g>
                  ))}
                  {s.horizontal.map((v, i) => (
                    <g key={`h${i}`} onPointerDown={(e) => e.button === 0 && startDrag(e, { kind: 'secline', axis: 'h', index: i })}>
                      <line className="sec-hit ns" x1={0} x2={W} y1={v * H} y2={v * H} strokeWidth={12 / view.zoom} />
                      <circle className="node" cx={W / 2} cy={v * H} r={handleR * 1.3} strokeWidth={1.5 / view.zoom} />
                    </g>
                  ))}
                </g>
              )}
              {bridgeTool &&
                crossings.map((c, i) => {
                  const near = cursor !== null && Math.hypot(c.point.x - cursor.x, c.point.y - cursor.y) < 40 * u
                  return (
                    <circle
                      key={i}
                      cx={c.point.x}
                      cy={c.point.y}
                      r={(near ? 9 : 6) / view.zoom}
                      fill={near ? GUIDE_COLOR : 'none'}
                      fillOpacity={0.25}
                      stroke={GUIDE_COLOR}
                      strokeWidth={1.5 / view.zoom}
                      pointerEvents="none"
                    />
                  )
                })}
              {(drawingTool || brushTool) && drawing.length > 0 && (
                <g pointerEvents="none">
                  {brushTool && (
                    <path
                      d={pathD(drawing, false)}
                      fill="none"
                      stroke={GUIDE_COLOR}
                      strokeOpacity={0.15}
                      strokeWidth={2 * brushRadius * u}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  <path
                    d={pathD(cursor && !brushTool ? [...drawing, cursor] : drawing, tool === 'line' || tool === 'hill' || ((tool === 'scatter' || tool === 'clearing') && scatterSmooth))}
                    fill="none"
                    stroke={GUIDE_COLOR}
                    strokeWidth={Math.max(1.5 / view.zoom, brushTool ? 0 : u)}
                    strokeDasharray={`${4 / view.zoom} ${3 / view.zoom}`}
                  />
                  {!brushTool &&
                    drawing.map((pt, i) => (
                      <circle key={i} className="node" cx={pt.x} cy={pt.y} r={handleR} strokeWidth={1.5 / view.zoom} />
                    ))}
                </g>
              )}
              {stampTool && cursor && (() => {
                const sprite = getSprite(stampSprite)
                if (!sprite) return null
                const k = (sprite.size * u) / sprite.box.h
                return (
                  <g pointerEvents="none" opacity={0.55} transform={`translate(${cursor.x} ${cursor.y}) scale(${k})`}>
                    <g transform={`translate(${-sprite.anchor.x} ${-sprite.anchor.y})`} dangerouslySetInnerHTML={{ __html: sprite.markup }} />
                  </g>
                )
              })()}
            </g>
          )}
        </g>
      </svg>
      <div className="zoombar">
        <button onClick={() => useStore.getState().focusRect(null)} title="Fit canvas">Fit</button>
        <span>{Math.round(view.zoom * 100)}%</span>
      </div>
    </div>
  )
}
