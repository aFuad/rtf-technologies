/**
 * Every scene colour, in linear RGB: the table in `ux-spec.md`, "Scene
 * colours". Page colours are tokens in `styles/base.css` and never mix with
 * these.
 */
export const PALETTE = {
  ground: [0.003, 0.003, 0.0036],
  roof: [0.03, 0.0215, 0.0125],
  roofEdge: [1, 0.7, 0.33],
  wall: [0.01, 0.0095, 0.01],
  windowWarm: [1, 0.52, 0.18],
  windowPale: [1, 0.74, 0.4],
  street: [1, 0.55, 0.2],
  stone: [1, 0.6, 0.27],
  road: [0.0075, 0.0068, 0.0068],
  lane: [1, 0.74, 0.4],
  headlight: [1, 0.86, 0.62],
  taillight: [1, 0.36, 0.08],
  haze: [0.021, 0.0118, 0.005],
  skyHigh: [0.0032, 0.0032, 0.005],
  skyGlow: [1, 0.56, 0.21],
  gold: [0.8, 0.52, 0.21],
  goldLight: [1, 0.8, 0.48],
  ivory: [0.92, 0.83, 0.66],
  ink: [0.03, 0.022, 0.014],
};

/** Colours of the one picture on the places (`places/atlas.js`), for a canvas. */
export const PICTURE = {
  ink: "#17110A",
  paper: "#EBD9B4",
  paperLight: "#F7ECD2",
  accent: "#D79A3A",
  text: "#8A5A20",
  field: "#4A3216",
  dusk: "#5B3913",
  dawn: "#E2A544",
  hill: "#3A240D",
  notch: "#000",
  board: "#14100B",
  swatches: ["#F7ECD2", "#E6B75C", "#A9702A", "#4C2F12"],
  // Servers: the rack, one unit in it, its slot, its bays, a lamp that is off.
  rack: "#050505",
  unit: "#5E4320",
  slot: "#0B0A09",
  bay: "#0E0B08",
  lampOff: "#2A1A0A",
};
