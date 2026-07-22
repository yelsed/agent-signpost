# agent-signpost

AI agents reach your app the only way they know: fetch the HTML, parse it, guess. If your app also
offers a machine-facing way in — an API, an MCP server, markdown twins of your pages, something you
have not built yet — nothing in a normal page tells them so.

`agent-signpost` puts up the sign. One config file, every surface an arriving agent might look at.

```bash
npm install --save-dev agent-signpost
npx agent-signpost init
npx agent-signpost build
```

## What it emits

| Surface | Path | Reached by |
| --- | --- | --- |
| Map for language models | `/llms.txt` | anything that wants the whole site in one fetch |
| Manifest | `/.well-known/agent-interface.json` | agents that want the channel list as data |
| RFC 9727 catalog | `/.well-known/api-catalog` | agents probing the standard catalog path |
| MCP pointer | `/.well-known/mcp.json` | MCP clients — emitted only when an MCP channel exists |
| A2A card | `/.well-known/agent-card.json` | Agent2Agent clients — opt in with `wellKnown.agentCard` |
| `<head>` tags | your layout | agents that parse the page they already fetched |
| `Link:` headers | every response | agents that read headers and never parse a body |
| `robots.txt` pointer | `/robots.txt` | crawlers that start there and nowhere else |

## The channel can be undecided

The point of the package is not the channel. It is telling agents that one exists. A channel you are
still designing goes in the config the same way, marked `planned`:

```js
channels: [{
    name: 'Machine channel',
    type: 'custom',
    status: 'planned',
    description: 'Search and act without rendering a page. Shape not final.',
}]
```

It is listed in `llms.txt` and the manifest, and it is deliberately **not** linked anywhere — no
`api-catalog` entry, no markdown link. Advertising a dead URL is worse than advertising nothing.
`defineSignpost` refuses at config time to mark a channel `available` without a URL, so the two can
never drift apart. When the channel goes live, give it a `url`, flip `status`, regenerate.

## Config

```js
import { defineSignpost } from 'agent-signpost';

export default defineSignpost({
    site: { name, description, url, contact },

    channels: [{ id, name, description, type, url, spec, status, availableFrom }],

    documents: [{ title, url, description }],

    policy: { rateLimits, authentication, licence, attribution, contact, paidAccess, notes },

    wellKnown: { agentCard: false, mcp: 'auto', apiCatalog: true },

    output: { directory, robotsTxt, headPartial, apacheConfig },
});
```

`type` is free-form. `mcp`, `openapi`, `graphql`, `json`, `markdown`, `a2a` and `rss` get a readable
label; anything else is printed as given, because the thing you build may not have a name yet.

`policy` is the part agents act on today — a stated rate limit, licence and attribution rule is the
difference between an agent backing off politely and an agent hammering you.

## Wiring it up

**Server-rendered app (Laravel, Rails, Django, Hugo).** Generate files into the web root, commit
them, let your existing web server serve them. See `examples/static-site`.

```bash
agent-signpost build
```

**Vite.** Regenerates on every `dev` and `build`, and serves the paths from the dev server.

```js
import { agentSignpost } from 'agent-signpost/vite';

export default defineConfig({ plugins: [agentSignpost()] });
```

**Node / Hono / Next / Deno.** Serve it from memory, no files on disk. See `examples/node-server`.

```js
import { createSignpostHandler } from 'agent-signpost/server';

const handleSignpost = createSignpostHandler(config);
const response = handleSignpost(request) ?? myOwnRouting(request);
```

## Knowing who is asking

```js
import { identifyAgent, isAgentRequest } from 'agent-signpost/agents';

const agent = identifyAgent(request.headers.get('user-agent'));
// { name: 'ClaudeBot', vendor: 'Anthropic', purpose: 'training' } | null
```

`purpose` separates the three reasons an agent is at your door: `training` (collecting a corpus),
`search` (building an index), `user-fetch` (someone is waiting for this page in a chat right now).
They deserve different answers — a `user-fetch` agent is the one worth handing a machine-readable
response to.

## CLI

```
agent-signpost init                     scaffold a config
agent-signpost build [--config path]    write every artifact
agent-signpost print <surface>          manifest | llms | head | headers | robots | apache | nginx
```

`print headers` and `print nginx` exist for apps that are not JavaScript: take the value, set it from
whatever your framework or web server uses.

## Generated files are safe to commit

Files we own are only rewritten when the bytes change. Files we do not own — `robots.txt`,
`.htaccess` — get a managed block between `# >>> agent-signpost >>>` markers that is replaced, never
duplicated. Running `build` twice in a clean tree leaves the tree clean.

## Licence

MIT
