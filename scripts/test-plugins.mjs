// The Claude, Cursor and Gemini plugin files follow the directories' rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const json = (...p) => JSON.parse(read(...p));
const SKILL = ['skills', 'deploy-to-appcrane', 'SKILL.md'];

test('the Claude plugin ships the same skill as the repository', () => {
  assert.equal(read('plugins', 'appcrane', ...SKILL), read(...SKILL));
});

test('the Claude plugin folder holds only the plugin: no package, no launcher', () => {
  const files = readdirSync(join(root, 'plugins', 'appcrane'), { recursive: true, withFileTypes: true })
    .filter((e) => !e.isDirectory()).map((e) => e.name).sort();
  assert.deepEqual(files, ['LICENSE', 'README.md', 'SKILL.md', 'icon.png', 'plugin.json']);
  const manifest = json('plugins', 'appcrane', '.claude-plugin', 'plugin.json');
  assert.equal(manifest.mcpServers.appcrane.type, 'http');
  assert.equal(manifest.mcpServers.appcrane.url, '${user_config.server_url}/api/mcp');
  assert.equal(json('.claude-plugin', 'marketplace.json').plugins[0].source, './plugins/appcrane');
});

test('the guide plugin is the same skill without a connection', () => {
  const dir = ['plugins', 'appcrane-guide'];
  const files = readdirSync(join(root, ...dir), { recursive: true, withFileTypes: true })
    .filter((e) => !e.isDirectory()).map((e) => e.name).sort();
  assert.deepEqual(files, ['LICENSE', 'README.md', 'SKILL.md', 'icon.png', 'plugin.json']);
  const manifest = json(...dir, '.claude-plugin', 'plugin.json');
  assert.equal(manifest.mcpServers, undefined);
  assert.equal(manifest.userConfig, undefined);
  const upTo = (s) => s.slice(0, s.indexOf('## Connecting'));
  assert.ok(upTo(read(...SKILL)).length > 1000);
  assert.equal(upTo(read(...dir, ...SKILL)), upTo(read(...SKILL)), 'only "Connecting" may differ');
});

test('the Cursor manifest declares every variable it uses, and its files exist', () => {
  const m = json('.cursor-plugin', 'plugin.json');
  const used = [...JSON.stringify(m.mcpServers).matchAll(/\$\{(\w+)\}/g)].map((x) => x[1]).sort();
  assert.deepEqual(used, Object.keys(m.variables.properties).sort());
  assert.ok(existsSync(join(root, m.logo)));
  assert.ok(existsSync(join(root, m.skills)));
});
