import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

export const root = dirname(fileURLToPath(import.meta.url));
export const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
export const write = (file, value) =>
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
export const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
export const scratch = () => mkdtempSync(join(tmpdir(), 'last-transfer-'));

function program(tool) {
  const bin = { cli: 'knolo', mcp: 'knolo-mcp', box: 'knolo-box' }[tool];
  return join(root, 'node_modules', '@knolo', tool, 'bin', bin + '.mjs');
}

// Only the synthetic publisher/receiver homes can supply pack material.
function isolated(home) {
  const env = {
    HOME: home,
    USERPROFILE: home,
    TEMP: home,
    TMP: home,
    TMPDIR: home,
    GROK_HOME: join(home, '.grok'),
  };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  return { cwd: home, env, windowsHide: true };
}

export function run(home, tool, ...args) {
  const r = spawnSync(process.execPath, [program(tool), ...args], {
    ...isolated(home),
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error([tool, args[0], r.stderr, r.stdout].join(' ').trim());
  return r.stdout.trim();
}

export function build(home, out) {
  const config = join(home, 'box.config.json');
  const managed = join(home, 'empty');
  mkdirSync(managed);
  mkdirSync(out);
  run(
    home,
    'box',
    'init',
    '--config',
    config,
    '--skills',
    join(root, 'cards'),
    '--managed-skills',
    managed,
    '--agent',
    'publisher',
  );
  run(home, 'box', 'build', '--config', config);
  run(home, 'box', 'export', '--config', config, '--out', out, '--license', 'Apache-2.0');
  const built = join(home, '.knolo', 'box');
  const { sha256, stateRoot } = json(join(built, 'pins.json')).scopes.skills;
  assert.equal(digest(join(out, 'skills.v5')), sha256);
  copyFileSync(join(built, 'policy.json'), join(out, 'policy.json'));
  write(join(out, 'pin.json'), { sha256, stateRoot });
}

export function mount(home, out) {
  const config = join(home, 'mount.json');
  const audit = join(home, 'audit');
  mkdirSync(audit);
  const image = join(out, 'skills.v5');
  const pin = json(join(out, 'pin.json'));
  assert.equal(digest(image), pin.sha256);
  run(home, 'cli', 'verify', image);
  run(
    home,
    'cli',
    'mount',
    'add',
    'sha256:' + pin.sha256,
    '--path',
    image,
    '--policy',
    join(out, 'policy.json'),
    '--config',
    config,
    '--id',
    'skills',
    '--agent',
    'receiver',
    '--audit-dir',
    audit,
  );
  return config;
}

export async function withSearch(home, config, fn) {
  const child = spawn(process.execPath, [program('mcp'), '--config', config], isolated(home));
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0,
    errors = '';
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    errors = (errors + chunk).slice(-1000);
  });
  const timer = setTimeout(() => child.kill(), 45000);
  const send = (obj) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\n');
  async function rpc(method, params) {
    send({ id: ++id, method, params });
    for (;;) {
      const line = await lines.next();
      if (line.done) throw new Error('Unexpected MCP exit ' + errors);
      const msg = JSON.parse(line.value);
      if (msg.id !== id) continue;
      if (msg.error || msg.result.isError) throw new Error(JSON.stringify(msg));
      return msg.result;
    }
  }
  try {
    const v = await rpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'last-transfer', version: '1.0.0' },
    });
    assert.equal(v.protocolVersion, '2025-11-25');
    send({ method: 'notifications/initialized' });
    return await fn(async (query) => {
      const res = await rpc('tools/call', {
        name: 'knolo_search',
        arguments: { query, imageIds: ['skills'], limit: 8 },
      });
      return res.structuredContent ?? JSON.parse(res.content[0].text);
    });
  } finally {
    clearTimeout(timer);
    child.stdin.end();
    child.kill();
  }
}
