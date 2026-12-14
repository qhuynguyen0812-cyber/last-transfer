import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { root, json, run, scratch } from '../infra.mjs';
import { decide, departure, evidence, questions } from '../route.mjs';

const cards = Object.fromEntries(
  Object.keys(questions).map((role) => [
    role,
    readFileSync(join(root, 'cards', role, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n'),
  ]),
);
const pack = join(root, 'evidence', 'skills.v5');
const bundle = (role) => join(root, 'evidence', 'receipts', role + '.json');

test('24:10 belongs to the next civil day, with the previous service identity', () => {
  assert.equal(departure({ day: '2026-12-18', time: '24:10:00' }), 600);
  assert.equal(departure({ day: '2026-12-19', time: '00:10:00' }), 600);
  assert.throws(() => departure({ day: '2026-12-19', time: '24:10:00' }), /outside/);
  assert.throws(() => departure({ day: '2026-12-17', time: '24:10:00' }), /service day/);
});

test('clock has no implicit rollover and coverage has an inclusive end', () => {
  for (const t of [
    '00:30:01',
    '00:03:60',
    '00:60:00',
    '24:00:00',
    '00:03',
    '00:03:00Z',
    '-1:59:59',
  ]) {
    assert.throws(() => decide(cards, t));
  }
  assert.equal(decide(cards, '00:30:00').first, null);
});

test('W7 just misses, its previous service is cancelled, W9 leaves 180 seconds', () => {
  const x = decide(cards);
  assert.deepEqual(
    x.choices.map((c) => [c.run, c.slack, c.reason]),
    [
      ['2026-12-19/W7', -1, 'missed'],
      ['2026-12-18/W7', 0, 'cancelled'],
      ['2026-12-19/W9', 180, 'feasible'],
      ['2026-12-19/W8', 660, 'feasible'],
    ],
  );
  assert.equal(x.first, '2026-12-19/W9');
});

test('all 1,801 possible ferry arrivals against independent switch points', () => {
  for (let t = 0; t <= 1800; t++) {
    const arrival = new Date(t * 1000).toISOString().slice(11, 19);
    const x = decide(cards, arrival);
    const [run, cutoff] =
      t <= 179 ? ['W7', 179] : t <= 360 ? ['W9', 360] : t <= 840 ? ['W8', 840] : [null, null];
    assert.equal(x.first, run ? '2026-12-19/' + run : null, arrival);
    assert.equal(x.margin, run ? cutoff - t : null, arrival);
  }
});

test('cancellation of a different dated W7 flips the answer at exact boarding', () => {
  const dispatch = cards.dispatch.replace('2026-12-18', '2026-12-19');
  const choice = decide({ ...cards, dispatch });
  assert.equal(choice.first, '2026-12-18/W7');
  assert.equal(choice.margin, 0);
});

test('a late arrival produces an explicit absence within the covered window', () => {
  assert.equal(decide(cards, '00:14:00').first, '2026-12-19/W8');
  assert.equal(decide(cards, '00:14:01').first, null);
});

test('choice is independent of timetable record order', () => {
  const lines = cards.timetable.trim().split('\n');
  const timetable = [...lines.slice(0, -4), ...lines.slice(-4).reverse()].join('\n');
  assert.deepEqual(decide({ ...cards, timetable }), decide(cards));
});

test('no silent fallbacks for a missing bulletin or incorrect terminal', () => {
  for (const role of ['walking', 'timetable', 'dispatch']) {
    assert.throws(() => decide({ ...cards, [role]: null }), /Missing Quay/);
  }
  assert.throws(() => decide({ ...cards, walking: cards['other-terminal'] }), /Missing Quay/);
});

test('ambiguous and unmatched service records fail closed', () => {
  const duplicate = cards.timetable.split('\n').find((l) => l.startsWith('TABLE'));
  assert.throws(
    () => decide({ ...cards, timetable: cards.timetable + '\n' + duplicate }),
    /Duplicate/,
  );
  assert.throws(
    () => decide({ ...cards, dispatch: cards.dispatch.replace('"W7"', '"W4"') }),
    /Unmatched/,
  );
  assert.throws(() => decide({ ...cards, walking: cards.walking.replace('420', '-1') }));
});

test('a valid receipt for Ridge is inadmissible for the Quay walking question', () => {
  const home = scratch();
  const file = bundle('other-terminal');
  const verdict = JSON.parse(run(home, 'cli', 'receipt', 'verify', file, '--pack', pack));
  assert.equal(verdict.ok, true);
  assert.throws(() => evidence('walking', json(file), {}, cards.walking), /Wrong question/);
});

test('a flipped image byte prevents replay and citation', () => {
  const home = scratch(),
    bad = join(home, 'changed.v5');
  const bytes = readFileSync(pack);
  bytes[Math.floor(bytes.length / 2)] ^= 1;
  writeFileSync(bad, bytes, { flag: 'wx' });
  for (const command of ['verify', 'cite']) {
    assert.throws(
      () => run(home, 'cli', 'receipt', command, bundle('dispatch'), '--pack', bad),
      /sha256|pin|invalid|mismatch|digest|hash/i,
    );
  }
});

test('wrong hit identifier cannot support a source citation', () => {
  const home = scratch(),
    path = join(home, 'changed.json');
  const edited = json(bundle('walking'));
  edited.receipt.queryResult.hits[0].objectId = json(
    bundle('other-terminal'),
  ).receipt.returned[0].objectId;
  writeFileSync(path, JSON.stringify(edited), { flag: 'wx' });
  assert.throws(
    () => run(home, 'cli', 'receipt', 'verify', path, '--pack', pack),
    /mismatch|invalid|replay|root|hit|match|verify/i,
  );
});
