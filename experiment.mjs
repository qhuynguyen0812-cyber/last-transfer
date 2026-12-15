import { strict as assert } from 'node:assert';
import { bindCitations } from './host.mjs';
import { decide } from './route.mjs';

const stamp = (t) => new Date(t * 1000).toISOString().slice(11, 19);

// This is a deliberately incorrect baseline. The timetable and cancellations
// stay fixed. Only the duration changes. Never pass an invented card to decide().
function unconstrainedPick(choices, ready) {
  return choices.find((c) => c.reason !== 'cancelled' && c.at >= ready)?.run ?? null;
}

function duration(card) {
  const rows = card.split('\n').filter((line) => line.startsWith('WALK '));
  assert.equal(rows.length, 1);
  const walk = JSON.parse(rows[0].slice(5));
  assert.equal(walk.from, 'A');
  assert.equal(walk.to, 'B');
  assert.ok(Number.isSafeInteger(walk.seconds) && walk.seconds >= 0);
  return walk.seconds;
}

export function experiment(cards, checked) {
  const digest = (role) => checked[role].cite.bundleSha256;
  const expected = ['timetable', 'walking', 'dispatch'].map((name) => [name, digest(name)]);
  const check = bindCitations(Object.fromEntries(expected));
  const wrong = expected.map(([name, sha]) => [name, name === 'walking' ? digest('other-terminal') : sha]);
  const mismatch = check(wrong);
  assert.deepEqual(mismatch, { ok: false, reason: 'wrong-bundle', role: 'walking' });
  assert.ok(check(expected).ok);
  const quay = duration(cards.walking);
  const ridge = duration(cards['other-terminal']);
  const blocks = [];
  let different = 0, sameRun = 0, neither = 0;
  for (let t = 0; t <= 1800; t++) {
    const arrival = stamp(t);
    const { first, choices } = decide(cards, arrival);
    assert.equal(unconstrainedPick(choices, t + quay), first, 'Baseline must agree with correct walk');
    const substituted = unconstrainedPick(choices, t + ridge);
    if (first !== substituted) different++;
    else if (first === null) neither++;
    else sameRun++;
    const last = blocks.at(-1);
    if (last && first === last.first && substituted === last.substituted) {
      last.end = arrival;
      last.seconds++;
    } else {
      blocks.push({ start: arrival, end: arrival, seconds: 1, first, substituted });
    }
  }
  return {
    population: 'Fictional Quay, every second from 00:00:00 through 00:30:00 inclusive',
    walkSeconds: { quay, ridge },
    different, sameRun, neither, blocks,
    cases: [
      { claims: expected, result: check(expected) },
      { claims: wrong, result: mismatch },
      { claims: expected.slice(0, 2), result: check(expected.slice(0, 2)) },
    ],
  };
}
