import assert from 'node:assert/strict';
import test from 'node:test';

import {
    defineSignpost,
    identifyAgent,
    isAgentRequest,
    mergeManagedBlock,
    renderArtifacts,
    renderHeadTags,
    renderLinkHeaders,
    renderLlmsTxt,
    renderManifest,
    stripManagedBlock,
} from '../src/index.js';
import { createSignpostHandler } from '../src/server.js';

const plannedOnly = defineSignpost({
    site: { name: 'WSWPlay', description: 'Picks one game to play.', url: 'https://wswplay.test/' },
    channels: [
        {
            name: 'Machine channel',
            type: 'custom',
            status: 'planned',
            description: 'Search and recommend without rendering a page.',
        },
    ],
    documents: [{ title: 'Home', url: '/', description: 'Pick games.' }],
    policy: { rateLimits: [{ scope: 'search', limit: 120, window: 'minute' }], licence: 'CC BY 4.0' },
});

const live = defineSignpost({
    site: { name: 'Live app', url: 'https://example.com' },
    channels: [
        { name: 'Tools', type: 'mcp', url: '/mcp', spec: '/mcp/schema.json' },
        { name: 'Later', type: 'custom', status: 'planned' },
    ],
});

test('a planned channel is announced but never linked', () => {
    const manifest = renderManifest(plannedOnly);
    const [channel] = manifest.channels;

    assert.equal(channel.status, 'planned');
    assert.equal(channel.url, undefined);

    const markdown = renderLlmsTxt(plannedOnly);

    assert.match(markdown, /Machine channel/);
    assert.match(markdown, /planned/);
    // No markdown link syntax around the channel name, because there is nothing to fetch yet.
    assert.doesNotMatch(markdown, /\[Machine channel\]\(/);

    const catalog = JSON.parse(renderArtifacts(plannedOnly)['/.well-known/api-catalog']);

    assert.equal(catalog.linkset[0].service, undefined);
});

test('an available channel without a url is refused at config time', () => {
    assert.throws(
        () => defineSignpost({ site: { name: 'x', url: 'https://x.test' }, channels: [{ name: 'Broken' }] }),
        /marked available but has no url/,
    );
});

test('the manifest carries every channel and the usage policy', () => {
    const manifest = renderManifest(plannedOnly);

    assert.equal(manifest.channels.length, plannedOnly.channels.length);
    assert.equal(manifest.policy.licence, 'CC BY 4.0');
    assert.equal(manifest.policy.rateLimits[0].limit, 120);
    assert.equal(manifest.site.url, 'https://wswplay.test');
    assert.equal(manifest.map, 'https://wswplay.test/llms.txt');
});

test('relative document urls become absolute, head tags stay root-relative', () => {
    assert.equal(plannedOnly.documents[0].url, 'https://wswplay.test/');

    const tags = renderHeadTags(plannedOnly);

    assert.match(tags, /href="\/\.well-known\/agent-interface\.json"/);
    assert.doesNotMatch(tags, /wswplay\.test/);
});

test('a documented url template survives being made absolute', () => {
    const templated = defineSignpost({
        site: { name: 'x', url: 'https://x.test' },
        documents: [{ title: 'Shared result', url: '/s/{uuid}' }],
    });

    assert.equal(templated.documents[0].url, 'https://x.test/s/{uuid}');
});

test('the mcp alias appears only when a live mcp channel backs it', () => {
    assert.equal(renderArtifacts(plannedOnly)['/.well-known/mcp.json'], undefined);

    const servers = JSON.parse(renderArtifacts(live)['/.well-known/mcp.json']).mcpServers;

    assert.equal(servers.tools.url, 'https://example.com/mcp');
});

test('managed block merging is idempotent and replaces rather than duplicates', () => {
    const robots = 'User-agent: *\nDisallow:\n';

    const once = mergeManagedBlock(robots, '# See /llms.txt');
    const twice = mergeManagedBlock(once, '# See /llms.txt');

    assert.equal(once, twice);
    assert.match(once, /User-agent: \*/);
    assert.equal(once.match(/>>> agent-signpost >>>/g).length, 1);

    const changed = mergeManagedBlock(once, '# See /llms.txt and the manifest');

    assert.equal(changed.match(/>>> agent-signpost >>>/g).length, 1);
    assert.match(changed, /and the manifest/);
    assert.equal(stripManagedBlock(changed).trim(), robots.trim());
});

test('merging into an empty file does not leave leading blank lines', () => {
    assert.equal(mergeManagedBlock('', '# hello'), '# >>> agent-signpost >>>\n# hello\n# <<< agent-signpost <<<\n');
});

test('known agents are identified, browsers are not', () => {
    assert.equal(identifyAgent('Mozilla/5.0 (compatible; ClaudeBot/1.0)')?.vendor, 'Anthropic');
    assert.equal(identifyAgent('ChatGPT-User/1.0')?.purpose, 'user-fetch');
    assert.equal(identifyAgent('Mozilla/5.0 (Macintosh) Safari/605.1.15'), null);
    assert.equal(identifyAgent(undefined), null);

    assert.equal(isAgentRequest({ headers: new Headers({ 'user-agent': 'GPTBot/1.2' }) }), true);
    assert.equal(isAgentRequest({ headers: { 'user-agent': 'curl/8.0' } }), false);
});

test('the handler serves our paths with the right media type and falls through elsewhere', async () => {
    const handle = createSignpostHandler(plannedOnly);

    const manifest = handle(new Request('https://wswplay.test/.well-known/agent-interface.json'));

    assert.equal(manifest.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(manifest.headers.get('link'), renderLinkHeaders(plannedOnly).join(', '));
    assert.equal(JSON.parse(await manifest.text()).site.name, 'WSWPlay');

    const map = handle(new Request('https://wswplay.test/llms.txt'));

    assert.equal(map.headers.get('content-type'), 'text/markdown; charset=utf-8');

    assert.equal(handle(new Request('https://wswplay.test/anything-else')), null);
});
