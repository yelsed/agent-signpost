# agent-signpost

**It puts up a sign. It does not build the road.**

AI agents fetch your pages, parse the HTML and guess. If your app also has a machine-facing way in —
an API, an MCP server, markdown twins of your pages, something you have not built yet — nothing on
the page tells them so.

One config file becomes six things an arriving agent can read.

```bash
npm install --save-dev agent-signpost
npx agent-signpost init      # writes agent-signpost.config.js
npx agent-signpost build     # writes the artifacts — commit them
```

## What you get

| Surface | Who reads it | After the first build |
| --- | --- | --- |
| `/llms.txt` | language models wanting the site in one fetch | served as-is |
| `/.well-known/agent-interface.json` | anything wanting the channel list as data | served as-is |
| `/.well-known/api-catalog` | agents following RFC 9727 | served as-is |
| `/robots.txt` | crawlers that start there and nowhere else | served as-is |
| `<head>` tags | agents that parse the page they fetched | **include it once** |
| `Link:` headers | agents that read headers, never the body | **wire it once** |

Two optional extras, emitted only when something real backs them: `/.well-known/mcp.json` (needs a
live MCP channel) and `/.well-known/agent-card.json` for A2A (opt in with `wellKnown.agentCard`).

## The config

```js
import { defineSignpost } from 'agent-signpost';

export default defineSignpost({
    site: { name, description, url, contact },

    channels: [{ name, type, url, spec, status, description }],

    documents: [{ title, url, description }],

    policy: { rateLimits, authentication, licence, attribution, contact, paidAccess },

    output: { directory: 'public', robotsTxt, headPartial, apacheConfig },
});
```

`type` is free-form. `mcp`, `openapi`, `graphql`, `json`, `markdown`, `a2a` and `rss` get a readable
label; anything else prints as given.

`policy` is the part agents act on today. A stated rate limit and licence is the difference between
an agent backing off politely and an agent hammering you.

## The channel can be undecided

That is the point. A channel you are still designing goes in the same way:

```js
channels: [{
    name: 'Machine channel',
    type: 'custom',
    status: 'planned',
    description: 'Search and act without rendering a page. Shape not final.',
}]
```

It is **named and described, and never linked** — no catalog entry, no markdown link. Marking a
channel `available` without a `url` fails at config time, so the sign can never point at a dead end.
When it goes live: add the `url`, flip `status`, rerun the build.

## What is automatic, what is yours

**Automatic** — rewrites every artifact on each build, touching only files whose bytes changed;
replaces its managed block in `robots.txt` and `.htaccess` instead of duplicating it; skips aliases
nothing backs; keeps planned channels unlinked. Running `build` twice in a clean tree leaves it
clean, so generated files are safe to commit.

**Yours** — writing the config, one include in your layout, one wire-up for the `Link` header,
rerunning the build when the config changes, and building the actual channel.

**Never** — it does not build or host your channel, edit your layout, verify that what it advertises
resolves, or notice that your app changed. The config is the source of truth; keeping it true is on
you.

## Wiring it up

**Server-rendered — Laravel, Rails, Django, Hugo.** Generate into the web root, commit, let your
existing server serve it. Rerun after a config change. See `examples/static-site`.

```bash
npx agent-signpost build
```

**Vite.** Fully automatic — regenerates on every `dev` and `build`, and serves the paths from the dev
server.

```js
import { agentSignpost } from 'agent-signpost/vite';

export default defineConfig({ plugins: [agentSignpost()] });
```

**Node, Hono, Next, Deno.** Nothing on disk. See `examples/node-server`.

```js
import { createSignpostHandler } from 'agent-signpost/server';

const handleSignpost = createSignpostHandler(config);
const response = handleSignpost(request) ?? myOwnRouting(request);
```

Not on Apache? `agent-signpost print nginx` gives the same headers, `print headers` the bare value to
set from whatever your framework uses.

## Knowing who is asking

```js
import { identifyAgent } from 'agent-signpost/agents';

identifyAgent(request.headers.get('user-agent'));
// { name: 'ClaudeBot', vendor: 'Anthropic', purpose: 'training' } | null
```

`purpose` separates the three reasons an agent is at your door: `training` (collecting a corpus),
`search` (building an index), `user-fetch` (someone is waiting for this page in a chat right now).
The last one is the one worth handing a machine-readable response to.

## CLI

```
agent-signpost init                     scaffold a config
agent-signpost build [--config path]    write every artifact
agent-signpost print <surface>          manifest | llms | head | headers | robots | apache | nginx
```

## Licence

MIT
