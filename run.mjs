import { join, resolve } from 'node:path';
import { copyFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { root, json, digest, write, run, scratch, build, mount, withSearch } from './infra.mjs';
import { questions, evidence, decide } from './route.mjs';

const [mode = 'verify', arg, time] = process.argv.slice(2);
const destination = arg === '--arrival' ? undefined : arg;
if (arg === '--arrival') assert.ok(time && mode === 'verify', 'Use verify --arrival HH:MM:SS');
assert.ok(['build', 'verify', 'replay', 'audit'].includes(mode));
if (mode === 'audit') assert.equal(arg, undefined, 'Use the shipped evidence for this experiment');
const create = mode === 'build';
const out = destination
  ? resolve(destination)
  : create
    ? join(scratch(), 'pack')
    : join(root, 'evidence');
const receiver = scratch();
const file = (name) => join(out, name);
const cli = (...args) => JSON.parse(run(receiver, 'cli', 'receipt', ...args));
const source = (role) =>
  readFileSync(join(root, 'cards', role, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n');

if (create) {
  assert.ok(!existsSync(out), 'Choose a new directory for a fresh build');
  const staging = join(scratch(), 'export');
  build(scratch(), staging);
  const report = json(join(staging, 'export-report.json'));
  assert.equal(report.ok, true);
  assert.deepEqual(report.findings, []);
  assert.deepEqual(report.overrides, []);
  assert.deepEqual(
    report.images.map((i) => [i.scope, i.chunks]),
    [['skills', 4]],
  );
  // Keep absolute build paths out of the portable artifact.
  mkdirSync(out);
  for (const artifact of ['pin.json', 'policy.json', 'skills.v5'])
    copyFileSync(join(staging, artifact), file(artifact));
  mkdirSync(file('receipts'));
}
const pin = json(file('pin.json'));
const image = file('skills.v5');
const config = mount(receiver, out);
const checked = {};
const cards = {};

await withSearch(receiver, config, async (search) => {
  for (const [role, query] of Object.entries(questions)) {
    const result = await search(query);
    assert.equal(result.hits.length, 1, 'Expected a single hit for ' + role);
    const [hit] = result.hits;
    const bundle = file('receipts/' + role + '.json');
    if (create) cli('export', hit.receiptId, '--config', config, '--redact', '--out', bundle);
    const verify = cli('verify', bundle, '--pack', image);
    assert.equal(verify.ok, true);
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(verify.decision, 'allow');
    assert.equal(verify.redactedCaller, true);
    assert.equal(verify.byteSha256, pin.sha256);
    assert.equal(verify.stateRoot, pin.stateRoot);
    const cite = cli('cite', bundle, '--pack', image);
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    assert.equal(cite.bundleSha256, 'sha256-' + digest(bundle));
    assert.deepEqual(cite.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
    cards[role] = evidence(role, json(bundle), hit, source(role));
    checked[role] = { verify, cite };
    console.log('verified', role, verify.receiptId);
  }
  // A broad but plausible search returns both stations. Never pick hit zero.
  const broad = await search('night footpath');
  assert.equal(broad.hits.length, 2);
  assert.deepEqual(
    new Set(broad.hits.map((hit) => hit.objectId)),
    new Set(
      ['walking', 'other-terminal'].map(
        (role) => json(file('receipts/' + role + '.json')).receipt.returned[0].objectId,
      ),
    ),
  );
});

const answer = decide(cards);
assert.equal(answer.first, '2026-12-19/W9');
assert.equal(answer.margin, 180);
assert.throws(() => decide({ ...cards, walking: cards['other-terminal'] }), /Missing Quay/);
assert.throws(() => decide({ ...cards, dispatch: null }), /Missing Quay/);
if (create) {
  write(file('checked.json'), checked);
  write(file('answer.json'), answer);
} else {
  assert.deepEqual(checked, json(file('checked.json')));
  assert.deepEqual(answer, json(file('answer.json')));
}
if (mode === 'replay') {
  const rebuilt = join(scratch(), 'pack');
  build(scratch(), rebuilt);
  assert.deepEqual(json(join(rebuilt, 'pin.json')), pin, 'Rebuild changed the image pin');
  assert.equal(digest(join(rebuilt, 'skills.v5')), digest(image));
  console.log('Independent rebuild matched both pins.');
}
if (mode === 'audit' || mode === 'replay') {
  const { experiment } = await import('./experiment.mjs');
  const result = experiment(cards, checked);
  assert.deepEqual(result, json(join(root, 'comparison.json')), 'Unexpected host comparison');
  if (mode === 'audit') {
    console.table(result.blocks);
    console.log('Different decisions:', result.different);
    console.log('Same departure:', result.sameRun, 'Both empty:', result.neither);
    console.log('Rejected citation:', result.cases[1].result);
  }
}
const selected = arg === '--arrival' ? decide(cards, time) : answer;
console.log(JSON.stringify({ pin, answer: selected }, null, 2));
if (create) console.log('Built in ' + out);
