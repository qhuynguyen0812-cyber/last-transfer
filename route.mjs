import assert from 'node:assert/strict';

export const questions = {
  timetable: 'quay night timetable scheduled list',
  walking: 'quay night footpath accessible',
  dispatch: 'quay night dispatch complete',
  'other-terminal': 'ridge night footpath',
};
const scenario = '2026-12-19';
const key = ({ id, day }) => day + '/' + id;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;
const extended = /^(?:[0-3]\d|4[0-7]):[0-5]\d:[0-5]\d$/;

function seconds(time, pattern) {
  assert.equal(typeof time, 'string');
  assert.ok(pattern.test(time), 'Invalid clock');
  const [h, m, s] = time.split(':').map(Number);
  return h * 3600 + m * 60 + s;
}

// Integer seconds relative to local midnight. There is no dependency on the
// machine's timezone or the current date. The fixture has exactly two service days.
export function departure({ day, time }) {
  assert.ok(day === '2026-12-18' || day === scenario, 'Unknown service day');
  const t = seconds(time, extended) - (day === scenario ? 0 : 86400);
  assert.ok(t >= 0 && t <= 1800, 'Departure outside the coverage window');
  return t;
}

function facts(text, label) {
  const lines = text.split('\n').filter((line) => line.startsWith(label + ' '));
  assert.ok(lines.length, 'Missing ' + label + ' fact');
  return lines.map((line) => JSON.parse(line.slice(label.length + 1)));
}

export function evidence(role, bundle, hit, source) {
  assert.equal(bundle.receipt.query, questions[role], 'Wrong question for ' + role);
  assert.equal(bundle.receipt.hitCount, 1);
  assert.equal(bundle.receipt.match, 'all');
  assert.deepEqual(bundle.receipt.queryResult.hits, [{ objectId: hit.objectId, kind: 'chunk' }]);
  assert.deepEqual(bundle.receipt.returned, [
    { objectId: hit.objectId, start: hit.start, end: hit.end },
  ]);
  assert.equal(hit.stateRoot, bundle.pack.stateRoot);
  assert.equal(hit.planRoot, bundle.receipt.queryResult.planRoot);
  assert.equal(hit.resultRoot, bundle.receipt.queryResult.resultRoot);
  const [path, locator, blank, ...body] = hit.excerpt.split('\n');
  assert.equal(path, 'source: cards/' + role + '/SKILL.md', 'Unexpected evidence origin');
  assert.match(locator, /^locator: lines 1-\d+$/);
  assert.equal(blank, '');
  assert.equal(body.join('\n'), source.trimEnd(), 'Evidence truncated or source changed');
  return body.join('\n');
}

export function decide(cards, arrival = '00:03:00') {
  for (const role of ['walking', 'dispatch', 'timetable']) {
    assert.ok(
      cards[role]?.startsWith('# Quay interchange | night '),
      'Missing Quay evidence for ' + role,
    );
  }
  const landed = seconds(arrival, clock);
  assert.ok(landed <= 1800, 'Arrival outside the coverage window');
  const paths = facts(cards.walking, 'WALK');
  assert.equal(paths.length, 1);
  const path = paths[0];
  assert.ok(path.from === 'A' && path.to === 'B', 'Unexpected footpath');
  assert.ok(Number.isSafeInteger(path.seconds) && path.seconds >= 0 && path.seconds <= 1800);
  const ready = landed + path.seconds;
  const runs = facts(cards.timetable, 'TABLE');
  const ids = new Set(runs.map(key));
  assert.equal(ids.size, runs.length, 'Duplicate dated run');
  const cancelled = new Set(facts(cards.dispatch, 'CANCEL').map(key));
  for (const id of cancelled) assert.ok(ids.has(id), 'Unmatched exception');
  const choices = runs
    .map((run) => {
      assert.ok(/^W\d+$/.test(run.id) && run.bay === path.to, 'Unexpected service');
      const at = departure(run);
      const slack = at - ready;
      const reason = cancelled.has(key(run)) ? 'cancelled' : slack < 0 ? 'missed' : 'feasible';
      return { run: key(run), sourceTime: run.time, at, slack, reason };
    })
    .sort((a, b) => a.at - b.at || (a.run < b.run ? -1 : 1));
  const pick = choices.find((c) => c.reason === 'feasible');
  return {
    date: scenario,
    arrival,
    ready,
    first: pick?.run ?? null,
    margin: pick?.slack ?? null,
    choices,
  };
}
