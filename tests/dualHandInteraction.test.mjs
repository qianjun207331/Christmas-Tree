import assert from 'node:assert/strict';
import test from 'node:test';
import { createDualHandInteraction, readDualHand } from '../src/dualHandInteraction.ts';

function hand(centerX, yOffset = 0, pose) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: centerX, y: 0.7 + yOffset }));
  landmarks[0] = { x: centerX, y: 0.86 + yOffset };
  landmarks[5] = { x: centerX - 0.05, y: 0.68 + yOffset };
  landmarks[9] = { x: centerX, y: 0.64 + yOffset };
  landmarks[12] = { x: centerX, y: 0.4 + yOffset };
  landmarks[13] = { x: centerX + 0.045, y: 0.66 + yOffset };
  landmarks[17] = { x: centerX + 0.07, y: 0.69 + yOffset };
  return { landmarks, pose };
}

test('one hand never summons or dismisses the reindeer', () => {
  const state = createDualHandInteraction();
  for (let time = 0; time <= 1200; time += 150) {
    const result = readDualHand(state, [hand(0.5)], 1.5, false, time);
    assert.equal(result.twoHands, false);
    assert.equal(result.command, undefined);
  }
});

test('palms together summon once after a stable hold and rearm after release', () => {
  const state = createDualHandInteraction();
  const together = [hand(0.44), hand(0.5)];
  assert.equal(readDualHand(state, together, 1.5, false, 0).command, undefined);
  assert.equal(readDualHand(state, together, 1.5, false, 200).command, undefined);
  const summoned = readDualHand(state, together, 1.5, false, 430);
  assert.equal(summoned.handsTogether, true);
  assert.equal(summoned.command, 'summon');
  assert.equal(readDualHand(state, together, 1.5, false, 520).command, undefined);
  assert.equal(readDualHand(state, together, 1.5, false, 1200).command, undefined);

  readDualHand(state, [hand(0.18), hand(0.82)], 1.5, false, 1300);
  assert.equal(readDualHand(state, together, 1.5, false, 1400).command, undefined);
  assert.equal(readDualHand(state, together, 1.5, false, 1850).command, 'summon');
});

test('hands opening or spreading dismiss an active reindeer once after debounce', () => {
  const state = createDualHandInteraction();
  const spread = [hand(0.16, 0, 'Open_Palm'), hand(0.84, 0, 'Open_Palm')];
  assert.equal(readDualHand(state, spread, 1.5, false, 0).command, undefined);
  assert.equal(readDualHand(state, spread, 1.5, false, 500).command, undefined);
  assert.equal(readDualHand(state, spread, 1.5, true, 600).command, undefined);
  assert.equal(readDualHand(state, spread, 1.5, true, 900).command, 'dismiss');
  assert.equal(readDualHand(state, spread, 1.5, true, 1000).command, undefined);
  assert.equal(readDualHand(state, spread, 1.5, true, 1600).command, undefined);
});

test('both open palms dismiss even before the hands are far apart', () => {
  const state = createDualHandInteraction();
  const openTogether = [hand(0.44, 0, 'Open_Palm'), hand(0.5, 0, 'Open_Palm')];
  assert.equal(readDualHand(state, openTogether, 1.5, true, 0).command, undefined);
  assert.equal(readDualHand(state, openTogether, 1.5, true, 300).command, 'dismiss');
});

test('palms together never re-summon while the reindeer is already active', () => {
  const state = createDualHandInteraction();
  const together = [hand(0.44), hand(0.5)];
  for (const time of [0, 500, 1000, 1600]) {
    assert.equal(readDualHand(state, together, 1.5, true, time).command, undefined);
  }
});
