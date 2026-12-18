import { haversineDistanceKm } from '../../utils/distance'
import { useEffect, useRef, useState } from 'react'
import './Tooltip.css'

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

function segmentIntersectsRect(a, b, rect) {
  // Liang–Barsky segment clipping avoids false positives from diagonal lines.
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const p = [-dx, dx, -dy, dy]
  const q = [a.x - rect.left, rect.right - a.x, a.y - rect.top, rect.bottom - a.y]
  for (let i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return false
      continue
    }
    const t = q[i] / p[i]
    if (p[i] < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 > t1) return false
  }
  return true
}

export default function Tooltip({ airport, position, mode = 'primary', route = [], nodes = [], routePoints = [], bounds, pinned = false, isHub = false }) {
  const tooltipRef = useRef(null)
  const [offset, setOffset] = useState({ x: 14, y: 14 })
  const [size, setSize] = useState({ width: 260, height: 150 })

  useEffect(() => {
    const element = tooltipRef.current
    if (!element) return undefined
    const measure = () => {
      const rect = element.getBoundingClientRect()
      setSize((current) => current.width === rect.width && current.height === rect.height
        ? current
        : { width: rect.width, height: rect.height })
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    observer?.observe(element)
    return () => observer?.disconnect()
  }, [airport, mode, route.length])

  useEffect(() => {
    if (!position || !bounds) return
    const gap = 14
    const w = Math.min(size.width, Math.max(100, bounds.width - 16))
    const h = Math.min(size.height, Math.max(80, bounds.height - 16))
    const candidates = [
      { x: gap, y: gap }, { x: -w - gap, y: gap },
      { x: gap, y: -h - gap }, { x: -w - gap, y: -h - gap },
      { x: -w / 2, y: gap }, { x: -w / 2, y: -h - gap },
      { x: gap, y: -h / 2 }, { x: -w - gap, y: -h / 2 },
    ]
    let best = candidates[0]
    let bestScore = Infinity
    for (const candidate of candidates) {
      const left = clamp(position.x + candidate.x, 8, Math.max(8, bounds.width - w - 8))
      const top = clamp(position.y + candidate.y, 8, Math.max(8, bounds.height - h - 8))
      const rect = { left, top, right: left + w, bottom: top + h }
      let score = 0
      for (let i = 1; i < routePoints.length; i += 1) {
        if (segmentIntersectsRect(routePoints[i - 1], routePoints[i], rect)) score += 10
      }
      for (const point of routePoints) {
        if (point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom) score += 5
      }
      // Prefer a nearby, unclipped placement when route clearance is equal.
      score += Math.hypot(candidate.x, candidate.y) * 0.001
      if (score < bestScore) {
        bestScore = score
        best = { x: left - position.x, y: top - position.y }
      }
    }
    setOffset((current) => current.x === best.x && current.y === best.y ? current : best)
  }, [position?.x, position?.y, size.width, size.height, routePoints, bounds?.width, bounds?.height])

  if (!airport || !position) return null
  const names = new Map((nodes || []).map((node) => [node.id, node]))
  const destination = route.length ? names.get(route[route.length - 1]) : null
  const totalDistanceKm = route.slice(1).reduce((total, id, index) => {
    const previous = names.get(route[index])
    const current = names.get(id)
    return previous && current ? total + haversineDistanceKm(previous, current) : total
  }, 0)
  const routeLabel = route.map((id) => names.get(id)?.iata || names.get(id)?.name || String(id))
  const modeLabel = mode === 'shortest' ? 'Shortest route to hub' : mode === 'longest' ? 'Longest route found' : null
  return (
    <div
      ref={tooltipRef}
      className={`airport-tooltip${pinned ? ' is-pinned' : ''}`}
      style={{ left: position.x + offset.x, top: position.y + offset.y, transform: 'none' }}
      role="status"
    >
      <strong>{airport.name}{pinned ? ' · pinned' : ''}</strong>
      <span>{airport.city}, {airport.country}</span>
      <small>{airport.iata || airport.icao || 'No airport code'} · {airport.latitude.toFixed(2)}°, {airport.longitude.toFixed(2)}°</small>
      {isHub && <small className="airport-tooltip-hub">Automatically detected main hub</small>}
      {modeLabel && (
        <div className="airport-tooltip-route">
          <b>{modeLabel}</b>
          {route.length ? (
            <>
              <span>{route.length - 1} {route.length - 1 === 1 ? 'stop' : 'stops'} · Hub: {destination?.name || 'Unknown'}</span>
              <span>{totalDistanceKm.toLocaleString(undefined, { maximumFractionDigits: 0 })} km total distance</span>
              <small>{routeLabel.join(' → ')}</small>
            </>
          ) : <span>No connected hub route found.</span>}
        </div>
      )}
      {pinned && <small className="airport-tooltip-pin-hint">Click another airport or empty space to change selection.</small>}
    </div>
  )
}
