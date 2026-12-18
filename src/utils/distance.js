// Great-circle distance between two airports, using their latitude/longitude.
// Returns kilometres (Earth mean radius: 6,371.0088 km).
export function haversineDistanceKm(a, b) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180
  const latitude1 = toRadians(a.latitude)
  const latitude2 = toRadians(b.latitude)
  const deltaLatitude = latitude2 - latitude1
  const deltaLongitude = toRadians(b.longitude - a.longitude)

  const haversine = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(deltaLongitude / 2) ** 2

  return 6371.0088 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}
