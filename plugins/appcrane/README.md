# AppCrane plugin

Deploy, inspect and roll back your team's internal apps on your own [AppCrane](https://appcrane.dev) server, from the chat. AppCrane is a self-hosted platform for AI-built apps: each app gets a sandbox and a production environment, sign-in, roles, approvals and an audit log.

## What you need

An AppCrane server that you or your company runs, and an account on it. There is no hosted AppCrane service. To install a server, see [appcrane.dev](https://appcrane.dev).

## Set up

1. Install the plugin in Claude Code. It asks for your server's address, for example `https://crane.example.com`.

   ```
   /plugin install appcrane --marketplace gitayg/appcrane-mcp
   ```
2. Run `/mcp`, choose `appcrane` and sign in with your AppCrane account in the browser. No API key is needed.

## What you can ask

- "Deploy this folder to AppCrane and give me the sandbox link."
- "Why is the invoices app failing?"
- "Promote the release I tested to production."
- "Roll back the last release."

## What is inside

- **One skill**, `deploy-to-appcrane`: how to pick the right way to ship an app, sandbox first, and when to stop and ask you.
- **One MCP connection**, to `/api/mcp` on the server address you gave. The tools come from your server.

The plugin has no hooks or scripts, and it installs no packages.

## What it sends, and where

Tool calls go only to the AppCrane server you entered: the app names, settings, code and files that you ask Claude to deploy or read. Nothing is sent to the AppCrane project or to anyone else by this plugin. What your server keeps, and for how long, is up to whoever runs it.

Your server decides what you may do. Tools follow your own AppCrane role, actions are written to the server's audit log, and production releases can need another person's approval. Tools that change or delete something are marked, so Claude can ask you first.

## Links

- [Privacy policy](https://appcrane.dev/privacy.html)
- [Contact](https://appcrane.dev/contact.html)
- [Source code](https://github.com/gitayg/appcrane-mcp) (MIT)
