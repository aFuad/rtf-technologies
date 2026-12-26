/**
 * The whole city: its meshes, and what follows from the camera's position, its
 * height and the time (`motion.md`, section 4). Nothing is remembered between
 * frames, so the same position always gives the same picture.
 */
import { Group, Scene } from "three";
import { ai } from "../places/ai.js";
import { design } from "../places/design.js";
import { it } from "../places/it.js";
import { createPlaces } from "../places/kit.js";
import { web } from "../places/web.js";
import { bakuShapes, planOldQuarter } from "./baku.js";
import { createBuildings } from "./buildings.js";
import {
  createGround,
  createReflection,
  createShoreline,
  REFLECTION_BELOW,
} from "./ground.js";
import { planCity } from "./plan.js";
import { createSky } from "./sky.js";
import { createTraffic, TRAILS } from "./traffic.js";

/** Between which positions buildings and places grow. */
const BUILDINGS_GROW = [0.15, 0.9];
const PLACES_GROW = [0.3, 0.6];
/** Hillside, far shore and derricks rise while the haze hides it, and sink. */
const HILL_RISES = [0.54, 0.74];
const HILL_SINKS = [4.3, 4.42];
/** In the climb the city sinks flat, and its light becomes the logo's gold. */
const PLACES_SINK = [4.2, 4.72];
const BUILDINGS_SINK = [4.25, 4.85];
const GOLD_COMES = [4.5, 5];
/** From here on the ground alone shows the logo, and no building stands out. */
const BUILDINGS_END = 4.93;
/** The height they sink to. At 0, roofs and streets would lie in one plane. */
const FLAT = 0.015;
/** So low the buildings are in the opening, so that the R stays clear. */
const LOWEST = 0.34;
/** Haze at street level; none above the second height. */
const HAZE_AMOUNT = 0.0095;
const HAZE_HEIGHTS = [22, 90];

/** From 0 to 1 between two limits. */
function between([from, to], value) {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

/** The same with a soft start and end. */
export function soft(limits, value) {
  const x = between(limits, value);
  return x * x * (3 - 2 * x);
}

/** The same, quick at first: a place that has barely risen looks like a bar. */
function quickly(limits, value) {
  return 1 - (1 - between(limits, value)) ** 2;
}

/** How high buildings, places and the hill stand, and how golden all is, 0 to 1. */
export function growthAt(position) {
  return {
    buildings:
      (LOWEST + (1 - LOWEST) * soft(BUILDINGS_GROW, position)) *
      (1 - (1 - FLAT) * soft(BUILDINGS_SINK, position)),
    places: quickly(PLACES_GROW, position) * (1 - soft(PLACES_SINK, position)),
    gild: soft(GOLD_COMES, position),
    hill: quickly(HILL_RISES, position) * (1 - soft(HILL_SINKS, position)),
  };
}

export function createCity() {
  const uniforms = {
    rise: { value: 1 },
    placesRise: { value: 1 },
    hill: { value: 0 },
    gild: { value: 0 }, // 1: the plain golden logo
    progress: { value: 0 }, // the camera's position, 0 to 5
    eyeHeight: { value: 1 },
    time: { value: 0 },
    haze: { value: 0 },
    wet: { value: 1 },
  };
  const scene = new Scene();
  const buildings = createBuildings(
    [...planCity(), ...planOldQuarter()],
    bakuShapes(),
    uniforms,
  );
  const {
    mesh: places,
    extras,
    moveExtras,
    drawPictures,
  } = createPlaces([web, ai, design, it], uniforms);
  const moving = new Group();
  if (extras.length) moving.add(...extras);
  const traffic = createTraffic(uniforms);
  const reflections = [createReflection(buildings), createReflection(places)];
  scene.add(
    buildings,
    places,
    moving,
    ...reflections,
    createSky(uniforms),
    createShoreline(uniforms),
    createGround(uniforms),
    traffic,
  );

  return {
    scene,
    /** Once, before the shaders are prepared. */
    drawPictures,
    /**
     * @param {object} moment
     * @param {number} moment.position
     * @param {number} moment.eyeHeight height of the camera
     * @param {number} moment.time seconds of traffic
     * @param {{ wetRoad: boolean, traffic: number }} moment.quality
     * @param {boolean} [moment.everything] shows also the extras that have
     *   nothing to show now, so that they reach the graphics chip
     */
    update({ position, eyeHeight, time, quality, everything }) {
      const growth = growthAt(position);
      const reflects = quality.wetRoad && eyeHeight < REFLECTION_BELOW;
      uniforms.rise.value = growth.buildings;
      uniforms.placesRise.value = growth.places;
      uniforms.hill.value = growth.hill;
      uniforms.gild.value = growth.gild;
      uniforms.progress.value = position;
      uniforms.eyeHeight.value = eyeHeight;
      uniforms.time.value = time;
      uniforms.haze.value = HAZE_AMOUNT * (1 - soft(HAZE_HEIGHTS, eyeHeight));
      uniforms.wet.value = quality.wetRoad ? 1 : 0;
      buildings.visible = position < BUILDINGS_END;
      traffic.visible = growth.gild < 1;
      places.visible = moving.visible = growth.places > 0;
      if (moving.visible) {
        moveExtras({ position, time, rise: growth.places });
      }
      if (everything) for (const extra of extras) extra.visible = true;
      reflections[0].visible = reflects;
      reflections[1].visible = reflects && places.visible;
      traffic.geometry.instanceCount = Math.round(TRAILS * quality.traffic);
    },
    dispose() {
      uniforms.atlas.value.dispose();
      scene.traverse(({ geometry, material }) => {
        geometry?.dispose();
        material?.dispose();
      });
    },
  };
}
