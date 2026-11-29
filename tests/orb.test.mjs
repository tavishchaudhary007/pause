import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  ORB_DEPTH_LAYERS,
  ORB_MAX_DISPLACEMENT,
  buildFibonacciSphereDots,
  buildOrbLayers,
  getOrbFlags,
} = require('../.test-dist/engine/orbPhysics.js');

test('orb sphere dots are unit length and map low speech bands to the equator', () => {
  const dots = buildFibonacciSphereDots(460);
  assert.equal(dots.length, 460);

  for (const dot of dots) {
    const length = Math.hypot(dot.bx, dot.by, dot.bz);
    assert.ok(Math.abs(length - 1) < 1e-6, `dot length ${length}`);
    assert.ok(dot.phase >= 0 && dot.phase < Math.PI * 2);
  }

  const equator = dots.reduce(
    (best, dot) => (Math.abs(dot.latitude) < Math.abs(best.latitude) ? dot : best),
    dots[0]
  );
  const pole = dots.reduce(
    (best, dot) => (Math.abs(dot.latitude) > Math.abs(best.latitude) ? dot : best),
    dots[0]
  );
  assert.equal(equator.bandIndex, 0);
  assert.equal(pole.bandIndex, 15);
});

test('orb dots move independently, stay bounded and settle flat when silent', () => {
  const dots = buildFibonacciSphereDots(160);
  const smooth = new Array(dots.length).fill(0);
  const bands = Array.from({ length: 16 }, (_, i) => 0.15 + 0.7 * Math.abs(Math.sin(i * 1.7)));
  const hearing = getOrbFlags('hearing');

  let layers = [];
  for (let frame = 0; frame < 45; frame += 1) {
    layers = buildOrbLayers(dots, smooth, 0.9, frame / 60, bands, hearing, 208, 3.2);
  }

  assert.equal(layers.length, ORB_DEPTH_LAYERS);
  const drawn = layers.reduce((total, layer) => total + layer.points.length, 0);
  assert.equal(drawn, dots.length);

  // Not one uniform breathing blob: neighbouring dots end up at different radii.
  const distinct = new Set(smooth.map((value) => value.toFixed(4)));
  assert.ok(distinct.size > 100, `only ${distinct.size} distinct displacements`);
  assert.ok(smooth.every((value) => Math.abs(value) <= ORB_MAX_DISPLACEMENT + 1e-6));

  // can't hear: displacement decays to zero instead of pulsing.
  const cantHear = getOrbFlags('cantHear');
  for (let frame = 0; frame < 150; frame += 1) {
    buildOrbLayers(dots, smooth, 0.9, frame / 60, bands, cantHear, 208, 3.2);
  }
  assert.ok(smooth.every((value) => Math.abs(value) < 0.01));
});

test('processing ignores the mic level and uses a travelling wave', () => {
  const dots = buildFibonacciSphereDots(80);
  const processing = getOrbFlags('processing');

  const quiet = new Array(dots.length).fill(0);
  const loud = new Array(dots.length).fill(0);
  for (let frame = 0; frame < 30; frame += 1) {
    buildOrbLayers(dots, quiet, 0, frame / 60, null, processing, 200, 3);
    buildOrbLayers(dots, loud, 1, frame / 60, null, processing, 200, 3);
  }

  assert.deepEqual(quiet.map((v) => v.toFixed(6)), loud.map((v) => v.toFixed(6)));
  assert.ok(new Set(quiet.map((v) => v.toFixed(3))).size > 5);
});
