# AppCrane plugin

Deploy, inspect and roll back your team's internal apps on your own [AppCrane](https://appcrane.dev) server, from the chat. AppCrane is a self-hosted platform for AI-built apps: each app gets a sandbox and a production environment, sign-in, roles, approvals and an audit log.

## What you need

An AppCrane server that you or your company runs, and an account on it. There is no hosted AppCrane service. To install a server, see [appcrane.dev](https://appcrane.dev).

## Set up

1. Install the plugin.
2. Ask Claude to "connect my AppCrane server". It gives you the step for the app you use: one command in Claude Code, or a custom connector with your server's address on the web and desktop.
3. Sign in with your AppCrane account in the browser. No API key is needed.

You do this once.

## What you can ask

- "Deploy this folder to AppCrane and give me the sandbox link."
- "Why is the invoices app failing?"
- "Promote the release I tested to production."
- "Roll back the last release."

## If something does not work

- **Claude has no AppCrane tools:** the connection is missing or not signed in. Ask Claude to "connect my AppCrane server", or open `/mcp` in Claude Code.
- **A tool is refused:** your AppCrane role does not allow it. Ask the app's owner or your AppCrane admin.
- **The server cannot be reached:** open its address in your browser. If that fails too, ask whoever runs the server.
- **Anything else, or a security report:** use the [contact page](https://appcrane.dev/contact.html).

## What is inside

- **One skill**, `deploy-to-appcrane`: how to pick the right way to ship an app, sandbox first, and when to stop and ask you.

It has no connection of its own, because every team has its own server address. You add that connection yourself, in the step above.

The plugin has no hooks or scripts, and it installs no packages.

## What it sends, and where

The plugin itself sends nothing. Once you connect your server, Claude's tool calls go to that server: the app names, settings, code and files that you ask Claude to deploy or read. What your server keeps, and for how long, is up to whoever runs it.

Your server decides what you may do. Tools follow your own AppCrane role, actions are written to the server's audit log, and production releases can need another person's approval. Tools that change or delete something are marked, so Claude can ask you first.

## Links

- [Privacy policy](https://appcrane.dev/privacy.html)
- [Contact](https://appcrane.dev/contact.html)
- [Source code](https://github.com/gitayg/appcrane-mcp) (MIT)
