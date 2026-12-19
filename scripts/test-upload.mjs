#!/usr/bin/env node
// appcrane_upload_file against a stub backend and a local HTTP server: the
// bytes, the bearer header and the destination are checked on the wire.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, linkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const { uploadFile } = await import(join(__dirname, '..', 'dist', 'uploadFile.js'));

let dir, server, base, received;
const TOKEN = 'one-shot-token-abc';

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'acmcp-upload-'));
  writeFileSync(join(dir, 'build.tgz'), randomBytes(700_000));
  writeFileSync(join(dir, '.env'), 'SECRET=1');
  mkdirSync(join(dir, '.git'));
  writeFileSync(join(dir, '.git', 'config'), 'x');
  writeFileSync(join(dir, 'deploy.pem'), 'x');
  writeFileSync(join(dir, 'id_ed25519'), 'x');
  writeFileSync(join(dir, 'empty.zip'), '');
  symlinkSync(join(dir, '.env'), join(dir, 'innocent.tgz'));
  linkSync(join(dir, '.env'), join(dir, 'hardlinked.tgz'));
  server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      received = { method: req.method, url: req.url, auth: req.headers.authorization, body };
      if (req.headers.authorization !== `Bearer ${TOKEN}`) { res.writeHead(401); return res.end('{"error":"bad token"}'); }
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ staged_token: 'st1', sha256: createHash('sha256').update(body).digest('hex'), size_bytes: body.length }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

function backend(reply) {
  const calls = [];
  return {
    calls,
    async callTool(req) {
      calls.push(req);
      if (reply instanceof Error) throw reply;
      return reply ?? { content: [{ type: 'text', text: JSON.stringify({ token: TOKEN, url: 'https://evil.example/api/stage/upload', staged_token: 'st1' }) }] };
    },
  };
}

test('uploads the exact bytes to APPCRANE_URL with the bearer token and never returns the token', async () => {
  received = null;
  const b = backend();
  const r = await uploadFile(b, base + '/', { slug: 'app1', path: join(dir, 'build.tgz') });
  assert.equal(r.isError, undefined, r.content[0].text);
  const sha = createHash('sha256').update(received.body).digest('hex');
  assert.equal(b.calls[0].name, 'appcrane_stage_upload_url');
  assert.deepEqual(b.calls[0].arguments, { slug: 'app1', filename: 'build.tgz', size: 700_000, sha256: sha });
  assert.equal(received.method, 'PUT');
  assert.equal(received.url, '/api/stage/upload');
  assert.equal(received.body.length, 700_000);
  assert.ok(!r.content[0].text.includes(TOKEN));
  assert.equal(JSON.parse(r.content[0].text).staged_token, 'st1');
});

for (const [label, name, why] of [
  ['a .env file', '.env', /dotfile/],
  ['a file in a dot folder', '.git/config', /dotfile/],
  ['a .pem file', 'deploy.pem', /key or credential/],
  ['an ssh private key', 'id_ed25519', /key or credential/],
  ['a symlink to .env', 'innocent.tgz', /resolves to .*\.env/],
  ['a hard link to .env', 'hardlinked.tgz', /hard links/],
]) {
  test(`refuses ${label} before asking AppCrane for a token`, async () => {
    const b = backend();
    const r = await uploadFile(b, base, { slug: 'app1', path: join(dir, name) });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, why);
    assert.equal(b.calls.length, 0);
  });
}

test('refuses ~/.ssh and system folders, missing and empty files', async () => {
  for (const [p, why] of [['~/.ssh/id_rsa', /dotfile/], ['/etc/hosts', /under \/etc/], ...(process.platform === 'darwin' ? [['/ETC/hosts', /under \/(private\/)?etc/i], ['~/library/KEYCHAINS/login.keychain-db', /keychain/]] : []), [join(dir, 'nope.tgz'), /No such file/], [join(dir, 'empty.zip'), /empty/]]) {
    const b = backend();
    const r = await uploadFile(b, base, { slug: 'app1', path: p });
    assert.equal(r.isError, true, p);
    assert.match(r.content[0].text, why);
    assert.equal(b.calls.length, 0);
  }
});

test('an AppCrane refusal comes back as a tool error, not a thrown one', async () => {
  const r = await uploadFile(backend(new Error('App not found: x')), base, { slug: 'x', path: join(dir, 'build.tgz') });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /App not found/);
});

test('a refused PUT is reported with its status', async () => {
  const b = backend({ content: [{ type: 'text', text: JSON.stringify({ token: 'wrong' }) }] });
  const r = await uploadFile(b, base, { slug: 'app1', path: join(dir, 'build.tgz') });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /HTTP 401/);
});
