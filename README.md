# appcrane-mcp

The standalone MCP connector for **[AppCrane](https://appcrane.dev)** — the self-hosted deployment platform for AI-built, agent-deployed apps.

AppCrane exposes an MCP server at `<instance>/api/mcp` that requires an `X-API-Key`. This package is a thin **stdio** MCP server that:

1. Serves the full `appcrane_*` tool catalog for **`tools/list` introspection with zero configuration** — it ships a bundled `catalog.json`, so registries and sandboxes (e.g. Glama) can start it in a container and introspect it offline.
2. **Proxies real `tools/call`** to your own AppCrane instance once `APPCRANE_URL` and `APPCRANE_KEY` are set.

It runs anywhere Node 20+ is available, via `npx appcrane-mcp`.

> **Licensing:** this connector is **MIT**. The AppCrane platform it talks to is a separate
> project under the source-available **Elastic License 2.0**. Installing this package does not pull the platform in — the
> connector is a client that talks to an AppCrane instance you host yourself.

## How you connect

There is no hosted service and no AppCrane account. The flow is entirely your own:

1. You self-host AppCrane somewhere you control.
2. You issue an API key from that instance.
3. Your agent runs this connector locally over **stdio** (`npx -y appcrane-mcp`).
4. The connector forwards each `tools/call` to `${APPCRANE_URL}/api/mcp` with your
   `X-API-Key`. Your key stays in your own MCP client config; it is never sent anywhere
   except the instance URL you set.

## Install as a plugin or skill

This repository is also a plugin: the deploy skill (`skills/deploy-to-appcrane`) plus the connection to your server.

**Claude Code**: asks for your server address, then sign in with `/mcp`. No API key needed.

```bash
claude plugin marketplace add gitayg/appcrane-mcp
claude plugin install appcrane@appcrane
```

**Cursor**: the plugin in this repository (`.cursor-plugin/`) asks for the server address and an API key.

**Gemini CLI**: asks for the server address and an API key.

```bash
gemini extensions install https://github.com/gitayg/appcrane-mcp
```

**The skill alone**, for any agent that reads `SKILL.md` (connect the MCP server separately):

```bash
npx skills add gitayg/appcrane-mcp
```

## Install / run

```bash
npx appcrane-mcp
```

With no environment variables it still starts and answers `tools/list` from the bundled catalog (95 tools) plus `appcrane_upload_file`, which the connector runs itself (96 in all). To actually invoke tools against your instance, set:

| Env var | Required | Description |
| --- | --- | --- |
| `APPCRANE_URL` | for calls | Your instance base URL, e.g. `https://crane.example.com` |
| `APPCRANE_KEY` | for calls | Your AppCrane API key (sent as `X-API-Key`) |
| `APPCRANE_GITHUB_TOKEN` | optional | A GitHub PAT (sent as `X-Github-Token`) to unlock the `github_*` passthrough tools |

## MCP client configuration

This is a **stdio** command server (not an HTTP endpoint). Add it to your MCP client config like this:

```json
{
  "mcpServers": {
    "appcrane": {
      "command": "npx",
      "args": ["-y", "appcrane-mcp"],
      "env": {
        "APPCRANE_URL": "https://crane.example.com",
        "APPCRANE_KEY": "your_api_key",
        "APPCRANE_GITHUB_TOKEN": "ghp_optional_for_github_passthrough"
      }
    }
  }
}
```

Claude Code CLI:

```bash
claude mcp add appcrane \
  --env APPCRANE_URL=https://crane.example.com \
  --env APPCRANE_KEY=your_api_key \
  -- npx -y appcrane-mcp
```

## How it works

- **`tools/list`**
  - If `APPCRANE_URL` + `APPCRANE_KEY` are set → connects to `${APPCRANE_URL}/api/mcp` (StreamableHTTP, header `X-API-Key`, plus `X-Github-Token` when the GitHub token is set), fetches the **live, auth-filtered** tool list, and returns it. If the instance is unreachable it falls back to the bundled catalog.
  - If not configured → returns the **bundled static catalog** (`catalog.json`). This path needs no env vars, which is what a registry's introspection sandbox hits.
- **`tools/call`** → requires `APPCRANE_URL` + `APPCRANE_KEY`; forwards the call to the backend and returns its result. Without configuration it returns a clear "not configured" error.

## Uploading a local file: `appcrane_upload_file`

`appcrane_upload_file { slug, path, filename? }` is the one tool this connector runs itself rather than forwarding. It stages a file from your machine on AppCrane without the bytes passing through the model's context:

1. It hashes the file and calls `appcrane_stage_upload_url` on your instance (AppCrane v2.179.0 or later) for a one-shot upload token, bound to that app, size and SHA-256 and valid for 10 minutes.
2. It PUTs the file to `${APPCRANE_URL}/api/stage/upload` with the token in the `Authorization` header. The destination is always the `APPCRANE_URL` you configured, never a URL from the instance's reply, and the token is not returned to the model.
3. It returns `staged_token`: pass it as `token` to `appcrane_deploy_artifact` or `appcrane_push_staged_file`, or as `staged_token` to `appcrane_push_to_managed_app`.

It refuses, before reading anything: dotfiles and anything inside a dot folder (`.env`, `.git`, `~/.ssh`, `~/.aws` ...), key and credential files (`*.pem`, `*.key`, `id_rsa`, `credentials` ...), `/etc` and other system folders, and the macOS keychain folder. The path as given and the file it resolves to are both checked, without regard to case on macOS and Windows, so a symlink or a different spelling cannot get around these rules; a file with more than one hard link is refused too. The tool is listed only when the instance offers `appcrane_stage_upload_url` to your key.

To deploy without sharing source code, pack your build output (`.zip`, `.tar.gz` or `.tgz`), upload it with this tool and pass the `staged_token` to `appcrane_deploy_artifact`.

## Docker

```bash
docker build -t appcrane-mcp .

# Introspection only (no config) — starts and serves tools/list:
docker run -i --rm appcrane-mcp

# Full use:
docker run -i --rm \
  -e APPCRANE_URL=https://crane.example.com \
  -e APPCRANE_KEY=your_api_key \
  appcrane-mcp
```

## Development

```bash
npm install
npm run build          # tsc -> dist/
npm run gen:catalog    # regenerate catalog.json from the AppCrane platform source
npm run check:catalog  # fail if catalog.json has drifted from that source
node scripts/test-list.mjs   # smoke test: spawn over stdio, assert tools/list
```

Both catalog scripts import the platform's own `getToolCatalog()` from a sibling
`deployhub` checkout; set `APPCRANE_SRC` to point at its `server/services/mcpTools.js`
if yours lives elsewhere.

The Claude Code plugin is `plugins/appcrane/`, kept apart so it holds no npm package. Its
`SKILL.md` is a copy of `skills/deploy-to-appcrane/SKILL.md` (Cursor, Gemini CLI and `npx skills`
read that one): edit the original, copy it over, and raise `version` in the plugin's
`plugin.json`. `npm test` fails when the two differ.

`plugins/appcrane-guide/` is the version for the Claude directory, which refuses a server address the
user enters. It has the same skill without the connection; only "Before you start" and "Connecting" differ
(the directory allows no instructions fetched from a server).

### Releasing

Bump `version` in `package.json`, commit, then push a matching tag:

```bash
git tag v1.7.1 && git push origin v1.7.1
```

`.github/workflows/publish.yml` publishes it to npm with **npm Trusted Publishing**: no npm
token and no one-time password, and npm attaches provenance (the commit it was built from).
The workflow refuses a tag that does not match `package.json`, and checks the catalog against
the platform's current `main` before publishing, so a stale `catalog.json` cannot ship. (It
has rotted silently before: 22 tools behind the platform, 35 advertised against 57 real.)
Run `npm run check:catalog` locally first to find out before CI does.

The same tag then lists the version in the official [MCP Registry](https://registry.modelcontextprotocol.io)
as `io.github.gitayg/appcrane`, also by OIDC. Bump `version` and `packages[0].version` in
`server.json` together with `package.json`: the workflow refuses a tag that does not match all three.
(The listing sat at 1.0.0 while npm moved on, until this was automated.)

The bundled `catalog.json` is generated from the real tool definitions in the AppCrane platform (`deployhub/server/services/mcpTools.js`) and reflects the AWS-aligned tool vocabulary (`appcrane_set_secret`, `appcrane_get_secret`, `appcrane_cp`, and the `stage` parameter). It is committed so the package ships self-contained.

## About AppCrane

AppCrane is a self-hosted home for AI-built and AI-deployed apps. This connector is MIT-licensed to maximize adoption; the platform itself is source-available under the Elastic License 2.0.

- This connector (MIT): https://github.com/gitayg/appcrane-mcp
- Platform (Elastic-2.0): https://github.com/gitayg/appCrane
- Product page: https://appcrane.dev
