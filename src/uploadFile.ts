// appcrane_upload_file: a tool this connector runs itself, not a proxy. It
// stages a local file on AppCrane without the bytes passing through the model:
// it hashes the file, asks the instance for a one-shot upload token
// (appcrane_stage_upload_url), and PUTs the file with that token.
//
// The PUT goes to APPCRANE_URL + /api/stage/upload, never to a URL taken from
// the instance's reply, so the file can only reach the instance the API key is
// already configured for. The one-shot token is never returned to the model.

import { createReadStream, realpathSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, isAbsolute, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';

export const UPLOAD_FILE_TOOL_NAME = 'appcrane_upload_file';
const UPLOAD_PATH = '/api/stage/upload';

export const UPLOAD_FILE_TOOL = {
  name: UPLOAD_FILE_TOOL_NAME,
  title: 'AppCrane: upload file',
  annotations: {
    title: 'AppCrane: upload file',
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
  },
  description:
    'Stage a LOCAL file on AppCrane in one call: this connector reads the file from disk, hashes it, ' +
    'asks AppCrane for a one-shot upload token and uploads it, so the bytes never pass through your context. ' +
    'Runs in this connector (appcrane-mcp), not on the server. Give the app and the file path (absolute, ' +
    'relative to the connector\'s working directory, or starting with ~/). Refuses dotfiles and anything inside ' +
    'a dot folder (.env, .git, ~/.ssh, ~/.aws ...), key and credential files (*.pem, *.key, id_rsa, ' +
    'credentials ...), and system folders. Returns staged_token: pass it as token to appcrane_deploy_artifact ' +
    'or appcrane_push_staged_file, or as staged_token to appcrane_push_to_managed_app. For a deploy, upload ' +
    'your build output packed as .zip, .tar.gz or .tgz.',
  inputSchema: {
    type: 'object',
    properties: {
      slug: { type: 'string', description: 'App the file is staged for.' },
      path: { type: 'string', description: 'Local path of the file to upload.' },
      filename: {
        type: 'string',
        description: 'Name to stage it under. Defaults to the file\'s own name.',
      },
    },
    required: ['slug', 'path'],
    additionalProperties: false,
  },
};

const SECRET_NAME_PATTERNS: RegExp[] = [
  /\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk|asc|gpg|ovpn)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)/i,
  /^(credentials|secrets?)(\.[a-z0-9]+)?$/i,
  /^(authorized_keys|known_hosts|shadow|passwd)$/i,
];

const SYSTEM_ROOTS = ['/etc', '/private/etc', '/proc', '/sys', '/dev', '/var/run', '/run', '/private/var/run'];

function expandPath(p: string): string {
  if (p === '~') return homedir();
  if (p.startsWith('~/')) return resolve(homedir(), p.slice(2));
  return isAbsolute(p) ? resolve(p) : resolve(process.cwd(), p);
}

// macOS and Windows file systems ignore case, so /ETC/hosts and
// ~/library/keychains name the same files as their usual spelling.
const fold = (p: string) => (process.platform === 'linux' ? p : p.toLowerCase());
const under = (p: string, root: string) => fold(p) === fold(root) || fold(p).startsWith(fold(root) + sep);

function refusalFor(p: string): string | null {
  const parts = p.split(sep).filter(Boolean);
  const hidden = parts.find((s) => s.startsWith('.'));
  if (hidden) return `"${hidden}" is a dotfile or dot folder`;
  const name = parts[parts.length - 1] ?? '';
  if (SECRET_NAME_PATTERNS.some((re) => re.test(name))) return `"${name}" looks like a key or credential file`;
  const root = SYSTEM_ROOTS.find((r) => under(p, r));
  if (root) return `it is under ${root}`;
  const keychains = resolve(homedir(), 'Library', 'Keychains');
  if (under(p, keychains)) return 'it is in the keychain folder';
  return null;
}

// Checks both the path as given and the file it really is, so a symlink can
// neither hide a secret behind an innocent name nor the other way round.
export function checkUploadPath(input: string): { realPath: string; size: number } {
  if (typeof input !== 'string' || !input.trim()) throw new Error('path is required');
  const given = expandPath(input.trim());
  const why = refusalFor(given);
  if (why) throw new Error(`Refused to upload ${input}: ${why}.`);
  let realPath: string;
  try {
    realPath = realpathSync.native(given);
  } catch {
    throw new Error(`No such file: ${input}`);
  }
  const whyReal = refusalFor(realPath);
  if (whyReal) throw new Error(`Refused to upload ${input}: it resolves to ${realPath}, and ${whyReal}.`);
  const st = statSync(realPath);
  if (!st.isFile()) throw new Error(`${input} is not a regular file.`);
  if (st.size < 1) throw new Error(`${input} is empty.`);
  // A hard link gives a secret a second, innocent name that no path check sees.
  if (st.nlink > 1) throw new Error(`Refused to upload ${input}: it has ${st.nlink} hard links; upload a copy instead.`);
  return { realPath, size: st.size };
}

export async function sha256File(path: string): Promise<string> {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path)) h.update(chunk as Buffer);
  return h.digest('hex');
}

export interface ToolCaller {
  callTool(req: { name: string; arguments: Record<string, unknown> }): Promise<unknown>;
}

interface ToolResult {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
}

function resultText(r: ToolResult): string {
  return (r.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n');
}

function errorResult(text: string) {
  return { isError: true, content: [{ type: 'text', text }] };
}

export async function uploadFile(
  backend: ToolCaller,
  baseUrl: string,
  args: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch
) {
  const slug = typeof args.slug === 'string' ? args.slug.trim() : '';
  if (!slug) return errorResult('slug is required');

  let file: { realPath: string; size: number };
  try {
    file = checkUploadPath(String(args.path ?? ''));
  } catch (err) {
    return errorResult(err instanceof Error ? err.message : String(err));
  }
  const filename =
    typeof args.filename === 'string' && args.filename.trim() ? args.filename.trim() : basename(String(args.path).trim());
  const sha256 = await sha256File(file.realPath);

  let issued: ToolResult;
  try {
    issued = (await backend.callTool({
      name: 'appcrane_stage_upload_url',
      arguments: { slug, filename, size: file.size, sha256 },
    })) as ToolResult;
  } catch (err) {
    return errorResult(`AppCrane refused the upload: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (issued.isError) return errorResult(`AppCrane refused the upload: ${resultText(issued)}`);
  let token: string;
  try {
    token = JSON.parse(resultText(issued)).token;
  } catch {
    return errorResult('AppCrane returned no upload token (is the instance older than v2.179.0?).');
  }
  if (typeof token !== 'string' || !token) {
    return errorResult('AppCrane returned no upload token (is the instance older than v2.179.0?).');
  }

  // Re-check right before reading: the file must still be the bytes we hashed.
  if (statSync(file.realPath).size !== file.size) {
    return errorResult(`${String(args.path)} changed size while uploading; try again.`);
  }

  const url = baseUrl.replace(/\/+$/, '') + UPLOAD_PATH;
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(file.size),
      },
      body: Readable.toWeb(createReadStream(file.realPath)) as unknown as RequestInit["body"],
      duplex: 'half',
    } as RequestInit);
  } catch (err) {
    return errorResult(`Upload to ${url} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  const body = await res.text();
  if (!res.ok) return errorResult(`Upload refused (HTTP ${res.status}): ${body}`);
  return { content: [{ type: 'text', text: body }] };
}
