import { haversineDistanceKm } from './distance'
import { csvParseRows } from 'd3-dsv'

const missing = (value) => !value || value === '\\N' ? null : value

export function parseAirports(csv) {
  return csvParseRows(csv)
    .map((row) => ({
      id: Number(row[0]),
      name: row[1],
      city: row[2],
      country: row[3],
      iata: missing(row[4]),
      icao: missing(row[5]),
      latitude: Number(row[6]),
      longitude: Number(row[7]),
      altitude: Number(row[8]),
    }))
    .filter((airport) => Number.isFinite(airport.id)
      && Number.isFinite(airport.latitude)
      && Number.isFinite(airport.longitude)
      && Math.abs(airport.latitude) <= 90
      && Math.abs(airport.longitude) <= 180)
}

export function parseRoutes(csv, airports) {
  const airportById = new Map(airports.map((airport) => [airport.id, airport]))
  const airportIds = new Set(airportById.keys())
  return csvParseRows(csv)
    .map((row) => ({
      airline: missing(row[0]),
      source: missing(row[3]) === null ? null : Number(row[3]),
      target: missing(row[5]) === null ? null : Number(row[5]),
      aircraft: missing(row[8]),
    }))
    .filter((route) => Number.isFinite(route.source)
      && Number.isFinite(route.target)
      && airportIds.has(route.source)
      && airportIds.has(route.target))
    .map((route) => ({
      ...route,
      distanceKm: haversineDistanceKm(airportById.get(route.source), airportById.get(route.target)),
    }))
}

// Remove only airports with zero route incidence. This is deliberately not a
// hub-reachability filter: small or disconnected subnetworks remain intact.
export function removeIsolatedAirports(nodes, links) {
  const degreeById = new Map(nodes.map((airport) => [airport.id, 0]))

  for (const route of links) {
    if (degreeById.has(route.source)) {
      degreeById.set(route.source, degreeById.get(route.source) + 1)
    }
    if (degreeById.has(route.target)) {
      degreeById.set(route.target, degreeById.get(route.target) + 1)
    }
  }

  const connectedNodes = nodes
    .filter((airport) => (degreeById.get(airport.id) || 0) > 0)
    .map((airport) => ({ ...airport, degree: degreeById.get(airport.id) || 0 }))
  const connectedIds = new Set(connectedNodes.map((airport) => airport.id))
  const connectedLinks = links.filter((route) =>
    connectedIds.has(route.source) && connectedIds.has(route.target))

  return { nodes: connectedNodes, links: connectedLinks }
}

export async function loadOpenFlights(signal) {
  const base = 'https://raw.githubusercontent.com/jpatokal/openflights/master/data'
  const [airportsResponse, routesResponse] = await Promise.all([
    fetch(`${base}/airports.dat`, { signal }),
    fetch(`${base}/routes.dat`, { signal }),
  ])

  if (!airportsResponse.ok || !routesResponse.ok) {
    throw new Error('OpenFlights data could not be downloaded. Please try again.')
  }

  const [airportsCsv, routesCsv] = await Promise.all([
    airportsResponse.text(),
    routesResponse.text(),
  ])
  const airports = parseAirports(airportsCsv)
  const routes = parseRoutes(routesCsv, airports)
  return removeIsolatedAirports(airports, routes)
}
