import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bindCitations } from '../host.mjs';
import { experiment } from '../experiment.mjs';

const text = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const checked = JSON.parse(text('evidence/checked.json'));
const roles = ['timetable', 'walking', 'dispatch'];
const trusted = Object.fromEntries(roles.map((k) => [k, checked[k].cite.bundleSha256]));
const claims = Object.entries(trusted);
const check = bindCitations(trusted);
const cards = Object.fromEntries(Object.keys(checked).map((k) => [k, text('cards/' + k + '/SKILL.md')]));

test('out of 64 choices of three verified bundles, only the correct allocation passes', () => {
  const digests = Object.values(checked).map((r) => r.cite.bundleSha256);
  assert.equal(new Set(digests).size, 4);
  let allowed = 0;
  for (const a of digests) for (const b of digests) for (const c of digests) {
    const offer = [['dispatch', c], ['walking', b], ['timetable', a]];
    if (check(offer).ok) {
      allowed++;
      assert.deepEqual(Object.fromEntries(offer), trusted);
    }
  }
  assert.equal(allowed, 1);
});

test('a repeated citation cannot replace missing evidence, even if the values agree', () => {
  for (const pair of claims) {
    assert.deepEqual(check([...claims, pair]), { ok: false, reason: 'duplicate-role', role: pair[0] });
    assert.deepEqual(check(claims.filter((p) => p !== pair)), {
      ok: false, reason: 'missing-role', role: pair[0],
    });
  }
  assert.equal(check([...claims, ['unknown', trusted.walking]]).reason, 'unexpected-role');
  assert.equal(check([...claims, ['constructor', trusted.walking]]).ok, false);
  assert.equal(check({ ...trusted }).reason, 'invalid-list');
  assert.equal(check([null]).reason, 'invalid-pair');
  assert.equal(check([['walking', trusted.walking, 1]]).reason, 'invalid-pair');
});

test('the role manifest is checked and copied before use', () => {
  for (const bad of [{}, { walking: 'x' }, { walking: [trusted.walking] }, { '': trusted.walking }]) {
    assert.throws(() => bindCitations(bad), TypeError);
  }
  const copy = { ...trusted };
  const gate = bindCitations(copy);
  copy.walking = checked['other-terminal'].cite.bundleSha256;
  assert.equal(gate(claims).ok, true);
  assert.deepEqual(gate(Object.entries(copy)), { ok: false, reason: 'wrong-bundle', role: 'walking' });
});

test('all seven intervals agree with hand-derived deadlines for both terminals', () => {
  const result = experiment(cards, checked);
  assert.deepEqual(result, JSON.parse(text('comparison.json')));
  assert.deepEqual(result.walkSeconds, { quay: 420, ridge: 60 });
  // Civil departure seconds minus the walk duration, skipping the cancelled run.
  const answer = (t, cutoffs) => {
    const idx = cutoffs.findIndex((last) => t <= last);
    return idx === -1 ? null : '2026-12-19/' + ['W7', 'W9', 'W8'][idx];
  };
  const clock = (s) => s.split(':').reduce((n, part) => n * 60 + Number(part), 0);
  let count = 0;
  assert.equal(result.blocks.length, 7);
  for (const row of result.blocks) {
    assert.equal(clock(row.start), count);
    assert.equal(clock(row.end), count + row.seconds - 1);
    for (let i = 0; i < row.seconds; i++, count++) {
      assert.equal(row.first, answer(count, [179, 360, 840]));
      assert.equal(row.substituted, answer(count, [539, 720, 1200]));
    }
  }
  assert.equal(count, 1801);
  assert.deepEqual([result.different, result.sameRun, result.neither], [901, 300, 600]);
});

test('a wrong terminal fails even when the coach number happens to match', () => {
  const { cases, blocks } = experiment(cards, checked);
  assert.equal(blocks[0].first, blocks[0].substituted);
  assert.deepEqual(cases.map(({ claims }) => check(claims)), [
    { ok: true },
    { ok: false, reason: 'wrong-bundle', role: 'walking' },
    { ok: false, reason: 'missing-role', role: 'dispatch' },
  ]);
});
