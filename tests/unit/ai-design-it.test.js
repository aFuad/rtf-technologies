/** What moves at the three places, and when: `motion.md`, sections 4 and 5. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Matrix4, Vector3 } from "three";
import { ai } from "../../src/scene/places/ai.js";
import { design } from "../../src/scene/places/design.js";
import { it } from "../../src/scene/places/it.js";
import { kit } from "../../src/scene/places/kit.js";

const build = (place) => place.build({ ...kit, texture: null });
/** One value for a whole shape: all its corners have the same. */
const movesOf = ({ attributes: { lies, shown } }) => ({
  lies: Array.from(lies.array.slice(0, 2)),
  shown: shown.array[0] < 0 ? undefined : Array.from(shown.array.slice(1, 3)),
});
const isPicture = ({ attributes }) => attributes.look.array[0] === 1;
const near = (actual, expected, margin = 1e-5) =>
  assert.ok(Math.abs(actual - expected) <= margin, `${actual}, ${expected}`);
const at = (position, time = 0, rise = 1) => ({ position, time, rise });

test("AI: twelve papers are uncovered one after the other from 1.45 to 1.92", () => {
  const { shapes } = build(ai);
  const sorted = shapes.map(movesOf).filter(({ shown }) => shown);
  assert.equal(sorted.length, 12);
  near(sorted[0].shown[0], 1.45);
  near(sorted[11].shown[1], 1.92);
  sorted.slice(1).forEach(({ shown }, i) => {
    near(shown[0], sorted[i].shown[1]);
    near(shown[1] - shown[0], 0.47 / 12);
  });
});

test("AI: all papers lie down from 2.15 to 2.45, the building stays", () => {
  for (const shape of build(ai).shapes) {
    const [from, to] = movesOf(shape).lies;
    if (isPicture(shape)) {
      near(from, 2.15);
      near(to, 2.45);
    } else assert.ok(from > 5);
  }
});

test("AI: one paper at a time, and only near the stop", () => {
  const { extras, update } = build(ai);
  const [loose, shine] = extras;
  for (let time = 0; time < 48; time += 0.05) {
    update(at(2, time));
    assert.ok(!(loose.visible && shine.visible));
    // 1.8 s of flight, then 2.2 s of light.
    if (Math.abs((time % 4) - 1.8) > 0.01 && time % 4 > 0.01) {
      assert.equal(loose.visible, time % 4 < 1.8, `${time}`);
    }
    for (const position of [0, 1.5, 1.899, 2.101, 3, 5]) {
      update(at(position, time));
      assert.ok(!loose.visible && !shine.visible);
    }
  }
});

test("AI: nothing appears or disappears at a stroke", () => {
  const { extras, update } = build(ai);
  const strengths = (position, time) => {
    update(at(position, time));
    return extras.map((e) => (e.visible ? e.material.opacity : 0));
  };
  const compare = (a, b, most) =>
    a.forEach((value, i) => near(value, b[i], most));
  for (let time = 0; time < 9; time += 0.01) {
    compare(strengths(2, time), strengths(2, time + 0.01), 0.05);
  }
  for (const time of [0.9, 2.9]) {
    for (let position = 1.85; position < 2.15; position += 0.001) {
      compare(
        strengths(position, time),
        strengths(position + 0.001, time),
        0.05,
      );
    }
  }
});

test("AI: the light goes from paper to paper, in the order they came", () => {
  const { shapes, extras, update } = build(ai);
  const sorted = shapes.filter((shape) => movesOf(shape).shown);
  sorted.forEach((shape, index) => {
    update(at(2, index * 4 + 2.9));
    shape.computeBoundingBox();
    const paper = shape.boundingBox.getCenter(new Vector3());
    assert.ok(extras[1].position.distanceTo(paper) < 0.1, `${index}`);
  });
});

test("AI: both papers are drawn in the unseen first frames, also before they have a place", () => {
  for (const extra of build(ai).extras)
    assert.equal(extra.frustumCulled, false);
});

test("design: the line is drawn from 2.5 to 2.9, then its handles grow", () => {
  const { shapes, extras, update } = build(design);
  const drawn = shapes.map(movesOf).filter(({ shown }) => shown);
  assert.equal(drawn.length, 1);
  near(drawn[0].shown[0], 2.5);
  near(drawn[0].shown[1], 2.9);
  const [handles] = extras;
  const sizes = [2.5, 2.9, 2.91, 2.935, 2.96, 2.97, 3, 4].map((position) => {
    update(at(position));
    return handles.visible ? handles.scale.x : 0;
  });
  assert.deepEqual(sizes.slice(0, 2), [0, 0]);
  assert.deepEqual(sizes.slice(-3), [1, 1, 1]);
  near(sizes[3], 0.5);
  assert.ok(sizes.every((size, i) => !i || size >= sizes[i - 1]));
});

test("design: the handles sit at the end of the line, however high it stands", () => {
  const { shapes, extras, update } = build(design);
  const line = shapes.find((shape) => movesOf(shape).shown);
  const { position, shown } = line.attributes;
  const end = new Vector3();
  let count = 0;
  for (let i = 0; i < position.count; i++) {
    if (shown.getX(i) !== 1) continue;
    end.add(new Vector3().fromBufferAttribute(position, i));
    count++;
  }
  end.divideScalar(count);
  for (const rise of [1, 0.4]) {
    update(at(3, 0, rise));
    near(extras[0].position.x, end.x, 0.1);
    near(extras[0].position.y, end.y * rise, 0.1);
    near(extras[0].position.z, end.z, 0.1);
  }
});

test("IT: two points on each link, there from 3.2 to 4.45", () => {
  const { extras, update } = build(it);
  const [points] = extras;
  assert.equal(points.count, 22);
  const matrix = new Matrix4();
  const sizeAt = (position) => {
    update(at(position, 1));
    if (!points.visible) return 0;
    points.getMatrixAt(0, matrix);
    return matrix.getMaxScaleOnAxis();
  };
  for (const position of [0, 3, 3.2, 4.45, 5]) {
    assert.equal(sizeAt(position), 0);
  }
  for (const position of [3.45, 4, 4.2]) near(sizeAt(position), 1);
  near(sizeAt(3.325), 0.5);
  near(sizeAt(4.325), 0.5);
});

test("IT: the points stay on the links, also while the city sinks", () => {
  const { shapes, extras, update } = build(it);
  const [points] = extras;
  const glowing = shapes.filter((s) => s.attributes.look.array[0] === 2);
  const corners = glowing.flatMap(({ attributes: { position } }) =>
    Array.from({ length: position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(position, i),
    ),
  );
  const matrix = new Matrix4();
  for (const rise of [1, 0.5]) {
    update(at(4, 7.3, rise));
    for (let i = 0; i < points.count; i++) {
      points.getMatrixAt(i, matrix);
      const point = new Vector3().setFromMatrixPosition(matrix);
      point.y /= rise;
      const distance = Math.min(...corners.map((c) => c.distanceTo(point)));
      assert.ok(distance < 1, `${distance}`);
    }
  }
});

test("the same moment always gives the same picture", () => {
  for (const place of [ai, design, it]) {
    const { extras, update } = build(place);
    const pose = () =>
      extras.map((extra) => {
        if (!extra.visible) return "hidden";
        extra.updateMatrix();
        return [
          ...extra.matrix.elements,
          extra.material.opacity,
          ...(extra.instanceMatrix?.array ?? []),
        ];
      });
    for (const [position, time] of [
      [2, 1],
      [2, 3],
      [2.95, 0],
      [4, 5],
    ]) {
      update(at(position, time));
      const first = pose();
      update(at(2.01, 40.7));
      update(at(4.1, 0.3));
      update(at(2.99, 12));
      update(at(position, time));
      assert.deepEqual(pose(), first);
    }
  }
});
