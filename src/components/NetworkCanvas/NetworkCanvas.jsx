import { useCallback, useEffect, useRef, useState } from 'react'
import { forceCenter, forceCollide, forceLink, forceManyBody, forceRadial, forceSimulation } from 'd3-force'
import { quadtree } from 'd3-quadtree'
import Tooltip from '../Tooltip/Tooltip'
import { buildRouteAnalysis } from '../../utils/routeAnalysis'
import './NetworkCanvas.css'

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const MIN_ZOOM = 0.35
const MAX_ZOOM = 5


// Gently organize airports into degree-based bands: high-degree airports are
// attracted toward the center, while lower-degree airports target wider rings.
// Log scaling keeps a few mega-hubs from compressing every other airport outward.
function createDegreeRadialForce(nodes, width, height) {
  const maxLogDegree = Math.max(1, ...nodes.map((node) => Math.log1p(node.degree || 0)))
  const maxRadius = Math.max(40, Math.min(width, height) * 0.44)

  return forceRadial((node) => {
    const degreeScore = Math.log1p(node.degree || 0) / maxLogDegree
    const radiusFraction = 0.12 + (1 - degreeScore) * 0.76
    return maxRadius * radiusFraction
  }, width / 2, height / 2).strength(0.045)
}

function drawNetwork(context, nodes, links, width, height, dpr, view, routeIds, hoveredId, hubIds, nodeById, startId, endId) {
  if (!context || width < 2 || height < 2) return

  // Clear in device pixels, then draw the entire scene in world coordinates.
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, Math.round(width * dpr), Math.round(height * dpr))
  context.setTransform(dpr * view.k, 0, 0, dpr * view.k, dpr * view.x, dpr * view.y)


  const routeEdges = new Set()
  const routeNodes = new Set(routeIds || [])
  if (routeIds?.length > 1) {
    for (let i = 1; i < routeIds.length; i += 1) {
      const a = routeIds[i - 1]
      const b = routeIds[i]
      routeEdges.add(`${Math.min(a, b)}:${Math.max(a, b)}`)
    }
  }
  context.beginPath()
  for (const link of links) {
    if (!link.source || !link.target) continue
    const key = `${Math.min(link.source.id, link.target.id)}:${Math.max(link.source.id, link.target.id)}`
    if (!routeEdges.has(key)) {
      context.moveTo(link.source.x, link.source.y)
      context.lineTo(link.target.x, link.target.y)
    }
  }
  context.strokeStyle = 'rgba(103, 169, 205, 0.13)'
  context.lineWidth = 0.65 / view.k
  context.stroke()

  if (routeIds?.length > 1) {
    context.beginPath()
    for (let i = 1; i < routeIds.length; i += 1) {
      const a = nodeById.get(routeIds[i - 1])
      const b = nodeById.get(routeIds[i])
      if (!a || !b) continue
      context.moveTo(a.x, a.y)
      context.lineTo(b.x, b.y)
    }
    // Dark under-stroke keeps the selected route legible over dense links.
    context.strokeStyle = 'rgba(7, 17, 29, 0.9)'
    context.lineWidth = 5.2 / view.k
    context.stroke()
    context.beginPath()
    for (let i = 1; i < routeIds.length; i += 1) {
      const a = nodeById.get(routeIds[i - 1])
      const b = nodeById.get(routeIds[i])
      if (!a || !b) continue
      context.moveTo(a.x, a.y)
      context.lineTo(b.x, b.y)
    }
    context.strokeStyle = '#ff4d6d'
    context.lineWidth = 3.2 / view.k
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.stroke()
  }

  const drawAirport = (node) => {
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) return
    const onRoute = routeNodes.has(node.id)
    const isHovered = node.id === hoveredId
    const isHub = hubIds?.has(node.id)
    const isStart = node.id === startId
    const isEnd = node.id === endId
    const isEndpoint = isStart || isEnd
    const radius = isEndpoint ? 5.4 : isHovered ? 5.2 : onRoute ? 3.5 : isHub ? 2.8 : node.degree > 20 ? 2 : 1.35
    context.beginPath()
    context.arc(node.x, node.y, radius, 0, Math.PI * 2)
    context.fillStyle = isStart ? '#45e0a8' : isEnd ? '#a78bfa' : isHovered ? '#ffffff' : onRoute ? '#ff4d6d' : isHub ? '#ffc77b' : '#7cc8e8'
    context.fill()
    if (isEndpoint) {
      // Distinct endpoint rings remain crisp without a permanent animation loop.
      const endpointColor = isStart ? 'rgba(69, 224, 168,' : 'rgba(167, 139, 250,'
      context.beginPath()
      context.arc(node.x, node.y, radius + 3.2 / view.k, 0, Math.PI * 2)
      context.strokeStyle = `${endpointColor} 0.98)`
      context.lineWidth = 1.8 / view.k
      context.stroke()
      context.beginPath()
      context.arc(node.x, node.y, radius + 5.5 / view.k, 0, Math.PI * 2)
      context.strokeStyle = `${endpointColor} 0.48)`
      context.lineWidth = 1 / view.k
      context.stroke()
    } else if (isHovered) {
      context.beginPath()
      context.arc(node.x, node.y, radius + 3 / view.k, 0, Math.PI * 2)
      context.strokeStyle = '#ffffff'
      context.lineWidth = 1.2 / view.k
      context.stroke()
    }
  }

  // Paint ordinary airports first. Then paint every selected-path airport above
  // the graph so dense background nodes can never obscure the highlighted route.
  for (const node of nodes) {
    if (!routeNodes.has(node.id)) drawAirport(node)
  }
  for (const node of nodes) {
    if (routeNodes.has(node.id) && node.id !== startId && node.id !== endId) drawAirport(node)
  }
  // Endpoints are the topmost airport layer and remain visually distinct from hubs.
  if (startId != null) {
    const startNode = nodeById.get(startId)
    if (startNode) drawAirport(startNode)
  }
  if (endId != null && endId !== startId) {
    const endNode = nodeById.get(endId)
    if (endNode) drawAirport(endNode)
  }
}

export default function NetworkCanvas({ data, width, height }) {
  const canvasRef = useRef(null)
  const simulationRef = useRef(null)
  const dimensionsRef = useRef({ width, height })
  const viewRef = useRef({ x: 0, y: 0, k: 1 })
  const renderRef = useRef(() => {})
  const dragRef = useRef(null)
  const routeAnalysisRef = useRef(null)
  const airportTreeRef = useRef(null)
  const routeRef = useRef([])
  const hoverRef = useRef(null)
  const pinnedRef = useRef(null)
  const modeRef = useRef('primary')
  const [mode, setMode] = useState('primary')
  const [hover, setHover] = useState(null)
  const [zoom, setZoom] = useState(1)
  const [isDragging, setIsDragging] = useState(false)

  const updateView = useCallback((nextView) => {
    viewRef.current = nextView
    setZoom(nextView.k)
    // Zoom is a view transform only; don't restart the force simulation for
    // every wheel event. Keeping physics independent makes navigation smooth.
    renderRef.current()
  }, [])

  const zoomAtCenter = useCallback((factor) => {
    const view = viewRef.current
    const nextK = clamp(view.k * factor, MIN_ZOOM, MAX_ZOOM)
    const cx = width / 2
    const cy = height / 2
    const worldX = (cx - view.x) / view.k
    const worldY = (cy - view.y) / view.k
    updateView({ x: cx - worldX * nextK, y: cy - worldY * nextK, k: nextK })
  }, [height, updateView, width])

  useEffect(() => {
    dimensionsRef.current = { width, height }
    const simulation = simulationRef.current
    if (simulation) {
      simulation.force('center', forceCenter(width / 2, height / 2))
      simulation.force('radial', createDegreeRadialForce(simulation.nodes(), width, height))
      simulation.alpha(0.18).restart()
    }
  }, [width, height])

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || !data?.nodes?.length) return undefined

    const { nodes, links } = data
    routeAnalysisRef.current = buildRouteAnalysis(nodes, links)
    airportTreeRef.current = quadtree(nodes, (node) => node.x, (node) => node.y)
    routeRef.current = []
    hoverRef.current = null
    pinnedRef.current = null
    const { width: initialWidth, height: initialHeight } = dimensionsRef.current
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(initialWidth * dpr)
    canvas.height = Math.round(initialHeight * dpr)

    nodes.forEach((node) => {
      node.x = clamp(((node.longitude + 180) / 360) * initialWidth, 12, initialWidth - 12)
      node.y = clamp(((90 - node.latitude) / 180) * initialHeight, 12, initialHeight - 12)
      node.degree = node.degree || 0
    })
    const degreeById = new Map(nodes.map((node) => [node.id, 0]))
    links.forEach((link) => {
      degreeById.set(link.source, (degreeById.get(link.source) || 0) + 1)
      degreeById.set(link.target, (degreeById.get(link.target) || 0) + 1)
    })
    nodes.forEach((node) => { node.degree = degreeById.get(node.id) || 0 })

    const simulationLinks = links.map((link) => ({ ...link }))
    const simulation = forceSimulation(nodes)
      .force('link', forceLink(simulationLinks).id((node) => node.id).distance(22).strength(0.035))
      .force('charge', forceManyBody().strength(-7).distanceMax(180))
      .force('collide', forceCollide().radius(2.4).strength(0.35).iterations(1))
      .force('center', forceCenter(initialWidth / 2, initialHeight / 2))
      .force('radial', createDegreeRadialForce(nodes, initialWidth, initialHeight))
      .alpha(0.9)
      .alphaDecay(0.025)
    simulationRef.current = simulation

    const render = () => {
      const size = dimensionsRef.current
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      if (canvas.width !== Math.round(size.width * ratio) || canvas.height !== Math.round(size.height * ratio)) {
        canvas.width = Math.round(size.width * ratio)
        canvas.height = Math.round(size.height * ratio)
      }
      const activeRoute = routeRef.current
      drawNetwork(context, nodes, simulationLinks, size.width, size.height, ratio, viewRef.current, activeRoute, hoverRef.current?.airport?.id, routeAnalysisRef.current?.hubs, routeAnalysisRef.current?.nodeById, activeRoute[0], activeRoute.length > 1 ? activeRoute[activeRoute.length - 1] : null)
    }
    renderRef.current = render
    simulation.on('tick', () => {
      // Rebuild the spatial index only when simulation positions change, not
      // on every pointer event. Hover lookup then becomes a cheap tree query.
      airportTreeRef.current = quadtree(nodes, (node) => node.x, (node) => node.y)
      render()
    })
    render()

    return () => {
      simulation.on('tick', null)
      airportTreeRef.current = null
      simulation.stop()
      if (simulationRef.current === simulation) simulationRef.current = null
      renderRef.current = () => {}
    }
  }, [data])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    let animationFrame = null

    const findAirportAt = (clientX, clientY) => {
      const bounds = canvas.getBoundingClientRect()
      const x = clientX - bounds.left
      const y = clientY - bounds.top
      const view = viewRef.current
      const worldX = (x - view.x) / view.k
      const worldY = (y - view.y) / view.k
      return airportTreeRef.current?.find(worldX, worldY, 13 / view.k) || null
    }

    const setActiveAirport = (airport, position, pinned = false) => {
      const target = airport ? { airport, position } : null
      if (pinned) {
        // The selected airport is the sole source of the persistent route.
        // Pointer hover must never replace or clear this route.
        pinnedRef.current = target
        const selected = target?.airport
        const analysis = routeAnalysisRef.current
        routeRef.current = selected && analysis && modeRef.current !== 'primary'
          ? (modeRef.current === 'shortest' ? analysis.shortestPath(selected.id) : analysis.longestPath(selected.id))
          : []
        hoverRef.current = target
      } else {
        hoverRef.current = target || pinnedRef.current
      }
      setHover(hoverRef.current)
      renderRef.current()
    }

    const handlePointerDown = (event) => {
      if (event.button !== 0) return
      canvas.setPointerCapture?.(event.pointerId)
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: viewRef.current.x,
        originY: viewRef.current.y,
        moved: false,
      }
      setIsDragging(false)
    }

    const handlePointerMove = (event) => {
      const bounds = canvas.getBoundingClientRect()
      const x = event.clientX - bounds.left
      const y = event.clientY - bounds.top
      const drag = dragRef.current

      if (drag && drag.pointerId === event.pointerId) {
        const dx = event.clientX - drag.startX
        const dy = event.clientY - drag.startY
        if (!drag.moved && Math.hypot(dx, dy) > 3) {
          drag.moved = true
          setIsDragging(true)
        }
        if (drag.moved) {
          viewRef.current = { ...viewRef.current, x: drag.originX + dx, y: drag.originY + dy }
          renderRef.current()
        }
        return
      }

      if (animationFrame !== null) return
      animationFrame = window.requestAnimationFrame(() => {
        animationFrame = null
        const nearest = findAirportAt(event.clientX, event.clientY)
        setActiveAirport(nearest, nearest ? { x, y } : null)
      })
    }

    const finishDrag = (event) => {
      const drag = dragRef.current
      if (drag?.pointerId !== event.pointerId) return
      dragRef.current = null
      setIsDragging(false)
      if (!drag.moved) {
        const bounds = canvas.getBoundingClientRect()
        const x = event.clientX - bounds.left
        const y = event.clientY - bounds.top
        const airport = findAirportAt(event.clientX, event.clientY)
        // In the default network view, make the first click immediately show
        // a useful path. Subsequent clicks preserve the chosen route mode.
        if (airport && modeRef.current === 'primary') {
          modeRef.current = 'shortest'
          setMode('shortest')
        }
        // Clicking an empty area clears the pinned selection; clicking an airport pins it.
        setActiveAirport(airport, airport ? { x, y } : null, true)
      }
      if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    }

    const handleWheel = (event) => {
      event.preventDefault()
      const bounds = canvas.getBoundingClientRect()
      const px = event.clientX - bounds.left
      const py = event.clientY - bounds.top
      const view = viewRef.current
      const nextK = clamp(view.k * Math.exp(-event.deltaY * 0.0015), MIN_ZOOM, MAX_ZOOM)
      const worldX = (px - view.x) / view.k
      const worldY = (py - view.y) / view.k
      updateView({ x: px - worldX * nextK, y: py - worldY * nextK, k: nextK })
      hoverRef.current = pinnedRef.current
      setHover(pinnedRef.current)
      renderRef.current()
    }

    const handlePointerLeave = (event) => {
      // The tooltip is an interactive overlay so its long route list can scroll.
      // Moving from the canvas into that overlay should not clear the hovered airport.
      if (event.relatedTarget instanceof Element && event.relatedTarget.closest('.airport-tooltip')) return
      if (!dragRef.current) {
        hoverRef.current = pinnedRef.current
        setHover(pinnedRef.current)
        renderRef.current()
      }
    }

    canvas.addEventListener('pointerdown', handlePointerDown)
    canvas.addEventListener('pointermove', handlePointerMove, { passive: true })
    canvas.addEventListener('pointerup', finishDrag)
    canvas.addEventListener('pointercancel', finishDrag)
    canvas.addEventListener('wheel', handleWheel, { passive: false })
    canvas.addEventListener('pointerleave', handlePointerLeave)
    return () => {
      canvas.removeEventListener('pointerdown', handlePointerDown)
      canvas.removeEventListener('pointermove', handlePointerMove)
      canvas.removeEventListener('pointerup', finishDrag)
      canvas.removeEventListener('pointercancel', finishDrag)
      canvas.removeEventListener('wheel', handleWheel)
      canvas.removeEventListener('pointerleave', handlePointerLeave)
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame)
    }
  }, [updateView])

  const resetView = () => updateView({ x: 0, y: 0, k: 1 })
  const selectMode = (nextMode) => {
    modeRef.current = nextMode
    setMode(nextMode)
    const airport = pinnedRef.current?.airport
    const analysis = routeAnalysisRef.current
    routeRef.current = airport && analysis && nextMode !== 'primary'
      ? (nextMode === 'shortest' ? analysis.shortestPath(airport.id) : analysis.longestPath(airport.id))
      : []
    if (!hoverRef.current && pinnedRef.current) {
      hoverRef.current = pinnedRef.current
      setHover(pinnedRef.current)
    }
    renderRef.current()
  }

  const routeScreenPoints = routeRef.current.map((id) => {
    const node = routeAnalysisRef.current?.nodeById.get(id)
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) return null
    const view = viewRef.current
    return { x: node.x * view.k + view.x, y: node.y * view.k + view.y }
  }).filter(Boolean)

  return (
    <div className="network-canvas-shell">
      <canvas
        ref={canvasRef}
        className={`network-canvas${isDragging ? ' is-dragging' : ''}`}
        aria-label="Interactive force-directed network of airports and airline routes. Drag to pan and use the mouse wheel or zoom controls to zoom."
      >
        Airport network visualization. Drag to move around and use the mouse wheel to zoom.
      </canvas>
      <div className="network-mode-controls" role="group" aria-label="Route display mode">
        <button type="button" className={mode === 'primary' ? 'is-active' : ''} aria-pressed={mode === 'primary'} onClick={() => selectMode('primary')}>Primary</button>
        <button type="button" className={mode === 'shortest' ? 'is-active' : ''} aria-pressed={mode === 'shortest'} onClick={() => selectMode('shortest')}>Shortest</button>
        <button type="button" className={mode === 'longest' ? 'is-active' : ''} aria-pressed={mode === 'longest'} onClick={() => selectMode('longest')}>Longest</button>
      </div>
      <div className="network-map-controls" aria-label="Map navigation controls">
        <button type="button" onClick={() => zoomAtCenter(1.25)} aria-label="Zoom in" title="Zoom in">+</button>
        <span className="network-map-zoom-level">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => zoomAtCenter(0.8)} aria-label="Zoom out" title="Zoom out">−</button>
        <button type="button" className="network-map-reset" onClick={resetView} title="Reset view">Reset</button>
      </div>
      <div className="network-map-hint" aria-hidden="true">Click an airport to select a persistent path · Click empty space to clear · Drag to move</div>
      <Tooltip airport={hover?.airport} position={hover?.position} mode={mode} route={routeRef.current} nodes={data?.nodes} routePoints={routeScreenPoints} bounds={{ width, height }} pinned={Boolean(pinnedRef.current?.airport?.id === hover?.airport?.id)} isHub={Boolean(routeAnalysisRef.current?.hubs.has(hover?.airport?.id))} />
    </div>
  )
}
