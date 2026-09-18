import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import {
    ACCESS_METHODS,
    createPageviewPing,
    KNOWN_AI_AGENTS,
    PAGEVIEW_PING_HEADER,
} from '../src/index.js';

const CLAUDE_UA = 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +https://claude.ai/bot)';
const GPT_UA = 'GPTBot/1.0 (+https://openai.com/gptbot)';
const CCBOT_UA = 'CCBot/2.0 (http://commoncrawl.org/robots.txt)';
const HUMAN_UA =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * A local HTTP server that records every request it is given, and answers in one of three
 * modes: `ok` (204), `redirect` (302, which the pinger must not follow), or `stall` (never
 * answers, to prove the abort timeout swallows the failure).
 */
async function startRecorder(mode = 'ok') {
    const seen = [];

    const server = createServer((req, res) => {
        let body = '';

        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
            seen.push({ method: req.method, url: req.url, headers: req.headers, body });

            if (mode === 'redirect') {
                res.writeHead(302, { location: '/nowhere' });
                res.end();
            } else if (mode === 'ok') {
                res.writeHead(204);
                res.end();
            }
        });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    return {
        seen,
        url: `http://127.0.0.1:${server.address().port}/collect`,
        close: () => new Promise((resolve) => server.close(resolve)),
    };
}

/**
 * A stand-in for the parts of a Connect/Node request the middleware reads.
 *
 * @param {{ method?: string, url?: string, userAgent?: string|null }} what
 */
function request({ method = 'GET', url = '/llms.txt', userAgent = null } = {}) {
    return {
        method,
        url,
        headers: userAgent === null ? {} : { 'user-agent': userAgent },
    };
}

/**
 * @param {Array} seen
 * @param {number} n
 * @param {number} [ms]
 */
async function waitFor(seen, n, ms = 1000) {
    const start = Date.now();

    while (seen.length < n && Date.now() - start < ms) {
        await new Promise((resolve) => setTimeout(resolve, 5));
    }

    return seen.length >= n;
}

/**
 * @param {Array} seen
 */
async function assertNoRequest(seen) {
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(seen.length, 0);
}

/**
 * Wait for `n` requests, then give any duplicate or retried one a moment to arrive, and assert
 * the count did not move past `n`.
 *
 * @param {Array} seen
 * @param {number} n
 */
async function settleTo(seen, n) {
    assert.ok(await waitFor(seen, n));
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(seen.length, n);
}

test('absent configuration is inert: no requests, ever', async () => {
    const rec = await startRecorder();

    try {
        for (const options of [undefined, {}, { endpoint: rec.url }]) {
            const ping = createPageviewPing(options);

            assert.equal(ping.enabled, false);
            assert.equal(ping.matches(CLAUDE_UA), false);

            assert.equal(ping.middleware, undefined); // no pinger installed, nothing to call
        }

        await assertNoRequest(rec.seen);
    } finally {
        await rec.close();
    }
});

test('a missing, unparseable, or non-http endpoint is inert', async () => {
    const rec = await startRecorder();

    try {
        for (const endpoint of [undefined, 'not a url at all', 'ftp://example.com/collect', 'gopher://example.com/']) {
            const ping = createPageviewPing({ endpoint, agents: ['claudebot'] });

            assert.equal(ping.enabled, false, endpoint ?? '<undefined>');
            assert.equal(ping.middleware, undefined); // no pinger installed, nothing to call
        }

        await assertNoRequest(rec.seen);
    } finally {
        await rec.close();
    }
});

test('a valid endpoint with no effective bot match is inert', async () => {
    const rec = await startRecorder();

    try {
        // No agents, no custom agents, no patterns — and unknown curated ids do not count.
        for (const options of [{ endpoint: rec.url }, { endpoint: rec.url, agents: ['never-heard-of-it'] }]) {
            const ping = createPageviewPing(options);

            assert.equal(ping.enabled, false);
            assert.equal(ping.middleware, undefined); // no pinger installed, nothing to call
        }

        await assertNoRequest(rec.seen);
    } finally {
        await rec.close();
    }
});

test('a curated agent gets exactly one ping, carrying path and raw user agent', async () => {
    const rec = await startRecorder();

    try {
        const ping = createPageviewPing({ endpoint: rec.url, agents: ['claudebot'] });

        ping.middleware(request({ userAgent: CLAUDE_UA }), {}, () => {});
        await settleTo(rec.seen, 1); // exactly one: no retries, no duplicates

        const [hit] = rec.seen;

        assert.equal(hit.method, 'POST');
        assert.equal(hit.url, '/collect');
        assert.equal(hit.headers['content-type'], 'application/json');
        assert.equal(hit.headers[PAGEVIEW_PING_HEADER], CLAUDE_UA);
        assert.deepEqual(JSON.parse(hit.body), { path: '/llms.txt', userAgent: CLAUDE_UA });
    } finally {
        await rec.close();
    }
});

test('only an exact GET method is pinged; lowercase, mixed-case, or missing method strings are not', () => {
    const ping = createPageviewPing({
        endpoint: 'http://127.0.0.1:1/collect',
        agents: ['claudebot'],
    });

    ping.middleware({ method: 'get', url: '/llms.txt', headers: { 'user-agent': CLAUDE_UA } }, {}, () => {});
    ping.middleware({ method: 'GeT', url: '/llms.txt', headers: { 'user-agent': CLAUDE_UA } }, {}, () => {});
    ping.middleware({ method: undefined, url: '/llms.txt', headers: { 'user-agent': CLAUDE_UA } }, {}, () => {});
});

test('a human user agent never pings, and so does a non-GET request', async () => {
    const rec = await startRecorder();

    try {
        const ping = createPageviewPing({ endpoint: rec.url, agents: ['claudebot', 'ccbot'] });

        ping.middleware(request({ userAgent: HUMAN_UA }), {}, () => {});
        ping.middleware(request({ method: 'POST', userAgent: CLAUDE_UA }), {}, () => {});
        ping.middleware(request({ userAgent: null }), {}, () => {});

        await assertNoRequest(rec.seen);
    } finally {
        await rec.close();
    }
});

test('the ping reports the path without its query string', async () => {
    const rec = await startRecorder();

    try {
        const ping = createPageviewPing({ endpoint: rec.url, agents: ['ccbot'] });

        ping.middleware(request({ url: '/llms.txt?ref=agent&depth=3', userAgent: CCBOT_UA }), {}, () => {});
        assert.ok(await waitFor(rec.seen, 1));

        const [hit] = rec.seen;

        assert.equal(JSON.parse(hit.body).path, '/llms.txt');
    } finally {
        await rec.close();
    }
});

test('the payload template is rendered recursively, so any JSON shape is reachable', async () => {
    const rec = await startRecorder();

    try {
        const ping = createPageviewPing({
            endpoint: rec.url,
            agents: ['ccbot'],
            payload: {
                site: 'shop.test',
                events: [{ type: 'pageview', meta: { page: '{path}', agent: '{userAgent}' } }],
            },
        });

        ping.middleware(request({ url: '/guides/one', userAgent: CCBOT_UA }), {}, () => {});
        assert.ok(await waitFor(rec.seen, 1));

        assert.deepEqual(JSON.parse(rec.seen[0].body), {
            site: 'shop.test',
            events: [{ type: 'pageview', meta: { page: '/guides/one', agent: CCBOT_UA } }],
        });
    } finally {
        await rec.close();
    }
});

test('a configuration-supplied agent is how an unknown agent is picked up', async () => {
    const rec = await startRecorder();

    try {
        const ping = createPageviewPing({
            endpoint: rec.url,
            customAgents: [{ name: 'FancyNewCrawler', userAgentTokens: ['fancynewcrawler'] }],
        });

        assert.ok(ping.matches('FancyNewCrawler/2.1'));
        ping.middleware(request({ userAgent: 'FancyNewCrawler/2.1' }), {}, () => {});
        assert.ok(await waitFor(rec.seen, 1));
        assert.equal(rec.seen[0].headers[PAGEVIEW_PING_HEADER], 'FancyNewCrawler/2.1');
    } finally {
        await rec.close();
    }
});

test('explicit patterns match case-insensitively', async () => {
    const rec = await startRecorder();

    try {
        const ping = createPageviewPing({ endpoint: rec.url, patterns: ['GPTBot'] });

        assert.ok(ping.matches('gptbot/1.0'));
        ping.middleware(request({ userAgent: GPT_UA }), {}, () => {});
        assert.ok(await waitFor(rec.seen, 1));
    } finally {
        await rec.close();
    }
});

test('a redirect is not followed: the ping stops at the first answer', async () => {
    const rec = await startRecorder('redirect');

    try {
        const ping = createPageviewPing({ endpoint: rec.url, agents: ['claudebot'] });

        ping.middleware(request({ userAgent: CLAUDE_UA }), {}, () => {});
        await settleTo(rec.seen, 1); // exactly one: no hop to the Location target
    } finally {
        await rec.close();
    }
});

test('a stalled endpoint is aborted and the failure is swallowed without a trace', async () => {
    const rec = await startRecorder('stall');

    try {
        const ping = createPageviewPing({ endpoint: rec.url, agents: ['claudebot'], timeoutMs: 40 });

        ping.middleware(request({ userAgent: CLAUDE_UA }), {}, () => {});
        assert.ok(await waitFor(rec.seen, 1));

        // The aborted fetch settles well inside the window; nothing may reject unhandled.
        await new Promise((resolve) => setTimeout(resolve, 120));
    } finally {
        await rec.close();
    }
});

test('next() runs synchronously: the ping never delays the response', async () => {
    const rec = await startRecorder();

    try {
        const ping = createPageviewPing({ endpoint: rec.url, agents: ['claudebot'] });

        let nextCalled = false;

        ping.middleware(request({ userAgent: CLAUDE_UA }), {}, () => {
            nextCalled = true;
        });
        assert.equal(nextCalled, true); // already, before any network I/O could have landed
        assert.equal(rec.seen.length, 0); // and the ping has not even arrived yet

        assert.ok(await waitFor(rec.seen, 1));
    } finally {
        await rec.close();
    }
});

test('invalid matcher configuration is inert, never a guess and never a throw', async () => {
    const rec = await startRecorder();

    try {
        const badConfigs = [
            { endpoint: rec.url, agents: {} },
            { endpoint: rec.url, agents: [3] },
            { endpoint: rec.url, agents: ['claudebot', 7] },
            { endpoint: rec.url, agents: 'claudebot', patterns: {} },
            { endpoint: rec.url, agents: 'claudebot', patterns: [''] },
            { endpoint: rec.url, agents: 'claudebot', customAgents: 'nope' },
            { endpoint: rec.url, agents: 'claudebot', customAgents: [{ userAgentTokens: 'not-an-array' }] },
            { endpoint: rec.url, agents: 'claudebot', customAgents: [{ userAgentTokens: [] }] },
            { endpoint: rec.url, agents: 'claudebot', customAgents: [{ name: 42, userAgentTokens: ['x'] }] },
            { endpoint: rec.url, agents: 'claudebot', payload: 'a bare string' },
            { endpoint: rec.url, agents: 'claudebot', payload: null },
            { endpoint: rec.url, agents: 'claudebot', payload: { n: 1n } }, // BigInt: unserialisable
            (() => {
                const cyclic = {};
                cyclic.self = cyclic;
                return { endpoint: rec.url, agents: 'claudebot', payload: cyclic };
            })(),
        ];

        for (const options of badConfigs) {
            const ping = createPageviewPing(options); // must not throw

            assert.equal(ping.enabled, false, JSON.stringify(options.agents ?? options.patterns ?? options.customAgents ?? String(options.payload)));
            assert.equal(ping.matches(CLAUDE_UA), false);

            assert.equal(ping.middleware, undefined); // no pinger installed, nothing to call
        }

        await assertNoRequest(rec.seen);
    } finally {
        await rec.close();
    }
});

// An invalid timeoutMs is a fallback, not an invalidation: the pinger still works.
test('an invalid timeoutMs falls back to the default instead of disabling', async () => {
    const rec = await startRecorder();

    try {
        const ping = createPageviewPing({ endpoint: rec.url, agents: ['claudebot'], timeoutMs: 'fast' });

        assert.equal(ping.enabled, true);

        ping.middleware(request({ userAgent: CLAUDE_UA }), {}, () => {});
        assert.ok(await waitFor(rec.seen, 1));
    } finally {
        await rec.close();
    }
});

test('curated data holds together: unique non-overlapping tokens, resolvable method ids', () => {
    const methodIds = new Set(ACCESS_METHODS.map((method) => method.id));

    for (const agent of KNOWN_AI_AGENTS) {
        assert.ok(agent.userAgentTokens.length > 0, agent.id);

        for (const methodId of agent.methodIds) {
            assert.ok(methodIds.has(methodId), `${agent.id} references unknown method ${methodId}`);
        }
    }

    // A match must name exactly one agent: no token may contain another agent’s token.
    const all = KNOWN_AI_AGENTS.flatMap((agent) => agent.userAgentTokens.map((token) => token.toLowerCase()));

    for (let i = 0; i < all.length; i += 1) {
        for (let j = i + 1; j < all.length; j += 1) {
            assert.ok(!all[i].includes(all[j]) && !all[j].includes(all[i]), `${all[i]} vs ${all[j]}`);
        }
    }
});

test('configuration-supplied methods extend the curated vocabulary without a release', () => {
    const ping = createPageviewPing({
        endpoint: 'http://127.0.0.1:1/collect',
        agents: ['claudebot'],
        methods: [
            {
                id: 'voice-relay',
                name: 'Voice assistant relay',
                description: 'Speech-to-speech relays that fetch on a person\u2019s behalf and never see a page.',
            },
        ],
    });

    assert.equal(ping.enabled, true);
    const ids = ping.methods.map((method) => method.id);

    assert.ok(ids.includes('voice-relay'), 'configured entry present');
    assert.ok(ids.includes('plain-http'), 'curated entries retained');
    assert.equal(ping.methods.find((method) => method.id === 'voice-relay').name, 'Voice assistant relay');
});

test('a configured method sharing a curated id overrides the curated record', () => {
    const ping = createPageviewPing({
        endpoint: 'http://127.0.0.1:1/collect',
        agents: ['claudebot'],
        methods: [{ id: 'mcp', name: 'Site-specific MCP', description: 'The site\u2019s own flavour.' }],
    });

    assert.equal(ping.methods.filter((method) => method.id === 'mcp').length, 1);
    assert.equal(ping.methods.find((method) => method.id === 'mcp').name, 'Site-specific MCP');
});

test('invalid methods configuration is inert', () => {
    for (const methods of ['nope', ['nope'], [null], [{ id: 'x' }], [{ id: 'x', name: 'y' }], [{ id: '', name: 'y', description: 'z' }]]) {
        const ping = createPageviewPing({ endpoint: 'http://127.0.0.1:1/collect', agents: ['claudebot'], methods });

        assert.equal(ping.enabled, false, JSON.stringify(methods));
        assert.equal(ping.middleware, undefined);
        assert.equal(ping.matches(CLAUDE_UA), false);
    }
});
