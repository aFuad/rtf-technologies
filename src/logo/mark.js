/**
 * The Founder's mark: the one source for the city's plan and for the outline
 * shown while the 3D loads. Never change these numbers (BR-17).
 */

/** As in the logo files: a square of 100, y downwards. */
export const MARK_PATH =
  "M0 0H65A35 35 0 0 1 69.7 69.7L100 100H60L48 40H65V30H20V40H37L25 100H0Z";

/** The bowl of the R is part of this circle. Plan coordinates, y upwards. */
export const BOWL = { x: 65, y: 65, radius: 35 };

/** Angle at which the bowl meets the leg, in radians. */
const BOWL_END = -Math.acos((69.7 - BOWL.x) / BOWL.radius);

/**
 * Corners after the bowl, clockwise, in plan coordinates (y upwards). The T is
 * open at the bottom, so the outline is one closed line.
 */
const CORNERS = [
  [100, 0],
  [60, 0],
  [48, 60],
  [65, 60],
  [65, 70],
  [20, 70],
  [20, 60],
  [37, 60],
  [25, 0],
  [0, 0],
];

/**
 * The bowl from its top to the leg.
 * @param {number} steps
 * @returns {[number, number][]} plan coordinates, y upwards
 */
export function bowlPoints(steps) {
  const start = Math.PI / 2;
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = start + ((BOWL_END - start) * index) / steps;
    return [
      BOWL.x + BOWL.radius * Math.cos(angle),
      BOWL.y + BOWL.radius * Math.sin(angle),
    ];
  });
}

/**
 * The whole outline as one polygon.
 * @param {number} [bowlSteps]
 * @returns {[number, number][]} plan coordinates, y upwards
 */
export function markOutline(bowlSteps = 16) {
  return [[0, 100], ...bowlPoints(bowlSteps), ...CORNERS];
}
