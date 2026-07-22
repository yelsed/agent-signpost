import {
    AGENT_CARD_PATH,
    API_CATALOG_PATH,
    LLMS_TXT_PATH,
    MANIFEST_PATH,
    MCP_PATH,
    absoluteUrl,
} from './config.js';

/** @typedef {import('./config.js').ResolvedSignpostConfig} ResolvedSignpostConfig */

const GENERATOR = 'agent-signpost';
const MANIFEST_VERSION = 1;

/** @type {Record<string, string>} */
const CHANNEL_TYPE_LABELS = {
    mcp: 'Model Context Protocol server',
    openapi: 'OpenAPI-described HTTP API',
    graphql: 'GraphQL endpoint',
    json: 'JSON HTTP API',
    markdown: 'Markdown rendering of the same pages',
    a2a: 'Agent2Agent endpoint',
    rss: 'Feed',
    custom: 'Custom channel',
};

/**
 * The document an agent fetches once to learn everything: what other ways in exist, what state
 * they are in, and what the rules are for using them.
 *
 * @param {ResolvedSignpostConfig} config
 */
export function renderManifest(config) {
    return {
        version: MANIFEST_VERSION,
        generator: GENERATOR,
        site: {
            name: config.site.name,
            ...(config.site.description ? { description: config.site.description } : {}),
            url: config.site.url,
            ...(config.site.contact ? { contact: config.site.contact } : {}),
        },
        channels: config.channels.map((channel) => ({
            id: channel.id,
            name: channel.name,
            type: channel.type,
            status: channel.status,
            ...(channel.description ? { description: channel.description } : {}),
            ...(channel.url ? { url: channel.url } : {}),
            ...(channel.spec ? { spec: channel.spec } : {}),
            ...(channel.availableFrom ? { availableFrom: channel.availableFrom } : {}),
        })),
        documents: config.documents,
        policy: config.policy,
        map: absoluteUrl(config.site.url, LLMS_TXT_PATH),
    };
}

/**
 * https://llmstxt.org — a markdown map a language model can read in one fetch.
 *
 * @param {ResolvedSignpostConfig} config
 */
export function renderLlmsTxt(config) {
    const lines = [`# ${config.site.name}`, ''];

    if (config.site.description) {
        lines.push(`> ${config.site.description}`, '');
    }

    lines.push(
        `This site publishes a machine-readable manifest at ${absoluteUrl(config.site.url, MANIFEST_PATH)}.`,
        '',
    );

    if (config.channels.length > 0) {
        lines.push('## Agent channels', '');

        for (const channel of config.channels) {
            lines.push(`- ${channelLine(channel)}`);
        }

        lines.push('');
    }

    if (config.documents.length > 0) {
        lines.push('## Documents', '');

        for (const document of config.documents) {
            const suffix = document.description ? `: ${document.description}` : '';
            lines.push(`- [${document.title}](${document.url})${suffix}`);
        }

        lines.push('');
    }

    const policyLines = renderPolicyLines(config.policy);

    if (policyLines.length > 0) {
        lines.push('## Usage policy', '', ...policyLines, '');
    }

    return `${lines.join('\n').trimEnd()}\n`;
}

/** @param {ResolvedSignpostConfig['channels'][number]} channel */
function channelLine(channel) {
    const label = CHANNEL_TYPE_LABELS[channel.type] ?? channel.type;
    const heading = channel.url ? `[${channel.name}](${channel.url})` : channel.name;
    const sentences = [`${heading} — ${label}`];

    if (channel.status !== 'available') {
        sentences.push(channel.availableFrom ? `${channel.status} (${channel.availableFrom})` : channel.status);
    }

    if (channel.description) {
        sentences.push(channel.description);
    }

    const line = `${sentences.map((sentence) => sentence.replace(/\s*\.\s*$/, '')).join('. ')}.`;

    // The spec URL goes last and unpunctuated, so it survives being copied out of the line.
    return channel.spec ? `${line} Spec: ${channel.spec}` : line;
}

/** @param {ResolvedSignpostConfig['policy']} policy */
function renderPolicyLines(policy) {
    const lines = [];

    for (const rateLimit of policy.rateLimits ?? []) {
        lines.push(`- Rate limit — ${rateLimit.scope}: ${rateLimit.limit} per ${rateLimit.window}.`);
    }

    if (policy.authentication) lines.push(`- Authentication: ${policy.authentication}`);
    if (policy.paidAccess) lines.push(`- Paid access: ${policy.paidAccess}`);
    if (policy.licence) lines.push(`- Licence: ${policy.licence}`);
    if (policy.attribution) lines.push(`- Attribution: ${policy.attribution}`);
    if (policy.contact) lines.push(`- Contact: ${policy.contact}`);
    if (policy.notes) lines.push(`- Notes: ${policy.notes}`);

    return lines;
}

/**
 * Extra well-known documents, so agents already probing a standard path find us there instead of
 * having to know about ours. Only emitted when something real backs them.
 *
 * @param {ResolvedSignpostConfig} config
 * @returns {Record<string, string>} web path -> file contents
 */
export function renderWellKnownAliases(config) {
    /** @type {Record<string, string>} */
    const files = {};
    const live = config.channels.filter((channel) => channel.status === 'available' && channel.url);

    if (config.wellKnown.apiCatalog) {
        files[API_CATALOG_PATH] = `${JSON.stringify(renderApiCatalog(config, live), null, 4)}\n`;
    }

    const mcpChannels = live.filter((channel) => channel.type === 'mcp');
    const wantsMcp = config.wellKnown.mcp === true || (config.wellKnown.mcp === 'auto' && mcpChannels.length > 0);

    if (wantsMcp && mcpChannels.length > 0) {
        files[MCP_PATH] = `${JSON.stringify(
            {
                mcpServers: Object.fromEntries(
                    mcpChannels.map((channel) => [
                        channel.id,
                        { url: channel.url, ...(channel.description ? { description: channel.description } : {}) },
                    ]),
                ),
            },
            null,
            4,
        )}\n`;
    }

    if (config.wellKnown.agentCard) {
        files[AGENT_CARD_PATH] = `${JSON.stringify(renderAgentCard(config, live), null, 4)}\n`;
    }

    return files;
}

/**
 * RFC 9727 linkset. The anchor is the site itself, so an agent that fetched any page can resolve
 * "what services does this origin describe".
 *
 * @param {ResolvedSignpostConfig} config
 * @param {ResolvedSignpostConfig['channels']} live
 */
function renderApiCatalog(config, live) {
    const serviceDesc = [
        { href: absoluteUrl(config.site.url, MANIFEST_PATH), type: 'application/json' },
        ...live.filter((channel) => channel.spec).map((channel) => ({ href: channel.spec, title: channel.name })),
    ];

    return {
        linkset: [
            {
                anchor: `${config.site.url}/`,
                'service-desc': serviceDesc,
                'service-doc': [{ href: absoluteUrl(config.site.url, LLMS_TXT_PATH), type: 'text/markdown' }],
                ...(live.length > 0
                    ? { service: live.map((channel) => ({ href: channel.url, title: channel.name })) }
                    : {}),
            },
        ],
    };
}

/**
 * @param {ResolvedSignpostConfig} config
 * @param {ResolvedSignpostConfig['channels']} live
 */
function renderAgentCard(config, live) {
    return {
        protocolVersion: '0.3.0',
        name: config.site.name,
        description: config.site.description ?? '',
        url: live.find((channel) => channel.type === 'a2a')?.url ?? config.site.url,
        version: '1.0.0',
        capabilities: { streaming: false },
        defaultInputModes: ['text/plain'],
        defaultOutputModes: ['text/plain'],
        skills: config.channels
            .filter((channel) => channel.status === 'available')
            .map((channel) => ({
                id: channel.id,
                name: channel.name,
                description: channel.description ?? '',
                tags: [channel.type],
            })),
    };
}

/**
 * Root-relative on purpose: the same tags are correct on localhost, on a preview host and in
 * production, so the generated markup never has to be regenerated per environment.
 *
 * @param {ResolvedSignpostConfig} config
 */
export function renderHeadTags(config) {
    return [
        `<link rel="service-desc" type="application/json" href="${MANIFEST_PATH}">`,
        `<link rel="alternate" type="text/markdown" href="${LLMS_TXT_PATH}" title="Map for language models">`,
        `<meta name="agent-interface" content="${MANIFEST_PATH}">`,
    ].join('\n');
}

/**
 * The same advertisement for agents that read headers and never parse the body — HEAD requests,
 * non-HTML responses, and anything fetching with an Accept header we do not satisfy.
 *
 * @param {ResolvedSignpostConfig} _config
 * @returns {string[]}
 */
export function renderLinkHeaders(_config) {
    return [
        `<${MANIFEST_PATH}>; rel="service-desc"; type="application/json"`,
        `<${LLMS_TXT_PATH}>; rel="alternate"; type="text/markdown"`,
    ];
}

/** @param {ResolvedSignpostConfig} config */
export function renderRobotsBlock(config) {
    return [
        `# ${config.site.name} also offers a machine-facing interface for AI agents.`,
        `# Map for language models: ${LLMS_TXT_PATH}`,
        `# Machine-readable manifest: ${MANIFEST_PATH}`,
    ].join('\n');
}

/** @param {ResolvedSignpostConfig} config */
export function renderApacheBlock(config) {
    const headers = renderLinkHeaders(config).map(
        (value, index) =>
            `    Header always ${index === 0 ? 'set' : 'add'} Link "${value.replace(/"/g, '\\"')}"`,
    );

    return [
        '<IfModule mod_headers.c>',
        ...headers,
        '</IfModule>',
        '',
        '# The RFC 9727 catalog has no file extension, so its media type has to be stated.',
        '<Files "api-catalog">',
        '    ForceType application/linkset+json',
        '</Files>',
    ].join('\n');
}

/** @param {ResolvedSignpostConfig} config */
export function renderNginxSnippet(config) {
    return [
        ...renderLinkHeaders(config).map((value) => `add_header Link '${value}' always;`),
        '',
        'location = /.well-known/api-catalog {',
        '    default_type application/linkset+json;',
        '}',
    ].join('\n');
}

export { MANIFEST_PATH, LLMS_TXT_PATH };
