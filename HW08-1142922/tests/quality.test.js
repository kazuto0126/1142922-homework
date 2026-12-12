import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tierSettings } from '../js/core/autoQuality.js';

test('light shafts on every tier (cheap enough; the resolution governor backs off if a GPU struggles)', () => {
  assert.equal(tierSettings('full').godRays, true);
  assert.equal(tierSettings('reduced').godRays, true);
  assert.equal(tierSettings('smooth').godRays, true);
});
