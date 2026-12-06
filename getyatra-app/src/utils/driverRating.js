/**
 * Returns a valid 1.0 - 5.0 rating string for any driver object.
 * Uses persisted/live numeric ratings when valid; otherwise computes a
 * deterministic rating between 4.1 and 4.9 unique to that driver.
 */
export function getDriverDisplayRating(driverObj) {
  if (!driverObj) return '4.5';

  const rawRating =
    driverObj.rating !== undefined && driverObj.rating !== null && driverObj.rating !== ''
      ? Number(driverObj.rating)
      : NaN;

  if (Number.isFinite(rawRating) && rawRating >= 1 && rawRating <= 5) {
    return rawRating.toFixed(1);
  }

  const seedSource = String(
    driverObj._id || driverObj.id || driverObj.email || driverObj.name || 'getyatra-driver'
  );

  let hash = 0;
  for (let i = 0; i < seedSource.length; i += 1) {
    hash = (hash * 31 + seedSource.charCodeAt(i)) % 100000;
  }

  const fallbackRating = 4.1 + (hash % 9) * 0.1;
  return fallbackRating.toFixed(1);
}

export function getDriverRatingCount(driverObj) {
  if (!driverObj) return 0;
  const count = Number(driverObj.ratingCount);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}