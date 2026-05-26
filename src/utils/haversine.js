/**
 * Haversine formula — returns distance in meters between two lat/lng points
 */
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // meters
}

/**
 * Distance to segment — returns the shortest distance in meters from a point (lat, lon)
 * to a line segment defined by (lat1, lon1) and (lat2, lon2).
 */
function distanceToSegment(lat, lon, lat1, lon1, lat2, lon2) {
  const p = { x: lon, y: lat };
  const v = { x: lon1, y: lat1 };
  const w = { x: lon2, y: lat2 };

  const l2 = Math.pow(v.x - w.x, 2) + Math.pow(v.y - w.y, 2);
  if (l2 === 0) return haversine(lat, lon, lat1, lon1);

  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));

  const projection = {
    x: v.x + t * (w.x - v.x),
    y: v.y + t * (w.y - v.y)
  };

  return haversine(lat, lon, projection.y, projection.x);
}

module.exports = { haversine, distanceToSegment };
