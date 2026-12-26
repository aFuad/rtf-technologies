/**
 * Which stop's picture stands behind the page without 3D. The trial has no
 * still pictures: the opening has the mark's outline, the others plain ground.
 * Task S3 adds the pictures here.
 *
 * @param {object} page
 * @param {boolean} page.long the long page, with flights
 * @param {number} page.progress
 * @param {number} page.scrolled in small window heights
 * @param {import("../stops.js").Place[]} page.places
 * @returns {number} the position whose picture is shown
 */
export function pictureAt({ long, progress, scrolled, places }) {
  // Half-way through a flight; without flights, when the next section's upper
  // edge passes the middle of the window.
  if (long) return Math.round(progress);
  const next = places.findIndex(({ top }) => top > scrolled + 0.5);
  return (next === -1 ? places.length : next) - 1;
}
