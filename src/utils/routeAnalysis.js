// Build once per dataset. Routes are treated as traversable in either direction
// because this view describes network connectivity, not a particular flight schedule.
export function buildRouteAnalysis(nodes, links) {
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const adjacency = new Map(nodes.map((node) => [node.id, new Set()]))

  for (const link of links) {
    if (!nodeById.has(link.source) || !nodeById.has(link.target) || link.source === link.target) continue
    adjacency.get(link.source).add(link.target)
    adjacency.get(link.target).add(link.source)
  }

  const degree = new Map(nodes.map((node) => [node.id, adjacency.get(node.id).size]))
  // Use the top 1% as a data-driven starting point, but include ties at the
  // cutoff. This avoids arbitrarily excluding airports with identical hub-level
  // connectivity. The exact same set is used for styling and route termination.
  const ranked = [...nodes].sort((a, b) => degree.get(b.id) - degree.get(a.id))
  const hubCount = Math.max(1, Math.ceil(nodes.length * 0.01))
  const hubCutoff = degree.get(ranked[Math.min(hubCount - 1, ranked.length - 1)]?.id) || 0
  const hubs = new Set(ranked.filter((node) => degree.get(node.id) >= hubCutoff && degree.get(node.id) > 0).map((node) => node.id))

  // One multi-source BFS computes shortest routes from every airport to its
  // nearest hub. This is linear in the graph size and avoids work on hover.
  const nextTowardHub = new Map()
  const hubFor = new Map()
  const queue = []
  for (const hubId of hubs) {
    nextTowardHub.set(hubId, null)
    hubFor.set(hubId, hubId)
    queue.push(hubId)
  }
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head]
    for (const neighbor of adjacency.get(current) || []) {
      if (nextTowardHub.has(neighbor)) continue
      nextTowardHub.set(neighbor, current)
      hubFor.set(neighbor, hubFor.get(current))
      queue.push(neighbor)
    }
  }

  const shortestPath = (startId) => {
    if (!nextTowardHub.has(startId)) return []
    const path = [startId]
    let current = startId
    while (nextTowardHub.get(current) !== null) {
      current = nextTowardHub.get(current)
      path.push(current)
    }
    return path
  }

  // Bounded depth-first search for a long simple path. It visits only distinct
  // non-hub airports, ends at a hub, and stops after a strict expansion budget.
  // Results are cached by starting airport so pointer movement stays cheap.
  const longestCache = new Map()
  const longestPath = (startId) => {
    if (longestCache.has(startId)) return longestCache.get(startId)
    if (hubs.has(startId)) return [startId]
    const fallback = shortestPath(startId)
    const MAX_EXPANSIONS = 1000
    const MAX_DEPTH = 55
    let expansions = 0
    let best = fallback
    const stack = [{ id: startId, path: [startId], visited: new Set([startId]) }]

    while (stack.length && expansions < MAX_EXPANSIONS) {
      const state = stack.pop()
      expansions += 1
      const neighbors = [...(adjacency.get(state.id) || [])]
        .filter((id) => !state.visited.has(id))
        .sort((a, b) => degree.get(b) - degree.get(a))

      // Hubs can terminate a candidate path, but are never pushed onto the
      // search stack. Keep exploring non-hub neighbors to maximize coverage.
      const hubNeighbors = neighbors.filter((id) => hubs.has(id))
      if (hubNeighbors.length) {
        for (const hubId of hubNeighbors) {
          const candidate = [...state.path, hubId]
          if (candidate.length > best.length) best = candidate
        }
      }
      if (state.path.length >= MAX_DEPTH) continue

      // Reverse push keeps the highest-degree candidate at the top of the stack.
      const next = neighbors.filter((id) => !hubs.has(id)).slice(0, 5)
      for (let i = next.length - 1; i >= 0 && stack.length < 500; i -= 1) {
        const id = next[i]
        const visited = new Set(state.visited)
        visited.add(id)
        stack.push({ id, path: [...state.path, id], visited })
      }
    }
    longestCache.set(startId, best)
    return best
  }

  return { hubs, degree, shortestPath, longestPath, hubFor, nodeById, hubCutoff }
}
