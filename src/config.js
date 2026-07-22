import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Where the manifest and the language-model map always live, relative to the web root. */
export const MANIFEST_PATH = '/.well-known/agent-interface.json';
export const LLMS_TXT_PATH = '/llms.txt';
export const AGENT_CARD_PATH = '/.well-known/agent-card.json';
export const MCP_PATH = '/.well-known/mcp.json';
export const API_CATALOG_PATH = '/.well-known/api-catalog';

export const CONFIG_FILENAMES = [
    'agent-signpost.config.js',
    'agent-signpost.config.mjs',
    'agent-signpost.config.json',
];

const CHANNEL_STATUSES = ['available', 'planned', 'deprecated'];

/**
 * @typedef {object} SignpostChannel
 * @property {string} [id]
 * @property {string} name
 * @property {string} [description]
 * @property {string} type              Free-form. `mcp`, `openapi`, `graphql`, `json`, `markdown`,
 *                                      `a2a` and `custom` render with a known label; anything else
 *                                      renders as given, because the channel you end up building
 *                                      may not have a name yet.
 * @property {string} [url]             Absent while a channel is still planned.
 * @property {string} [spec]            Machine-readable description of the channel.
 * @property {string} [status]          available | planned | deprecated
 * @property {string} [availableFrom]   Free text, e.g. "Q4 2026".
 */

/**
 * @typedef {object} SignpostConfig
 * @property {{name: string, description?: string, url: string, contact?: string}} site
 * @property {SignpostChannel[]} [channels]
 * @property {{title: string, url: string, description?: string}[]} [documents]
 * @property {object} [policy]
 * @property {{scope: string, limit: number, window: string}[]} [policy.rateLimits]
 * @property {string} [policy.authentication]
 * @property {string} [policy.licence]
 * @property {string} [policy.attribution]
 * @property {string} [policy.contact]
 * @property {string} [policy.paidAccess]
 * @property {string} [policy.notes]
 * @property {{agentCard?: boolean, mcp?: boolean|'auto', apiCatalog?: boolean}} [wellKnown]
 * @property {{directory?: string, robotsTxt?: string|null, headPartial?: string|null, apacheConfig?: string|null}} [output]
 */

/**
 * Normalises and validates a signpost configuration.
 *
 * @param {SignpostConfig} input
 */
export function defineSignpost(input) {
    if (!input?.site?.name) {
        throw new Error('agent-signpost: site.name is required.');
    }

    if (!input.site.url) {
        throw new Error('agent-signpost: site.url is required — generated files carry absolute links.');
    }

    const siteUrl = input.site.url.replace(/\/+$/, '');

    const channels = (input.channels ?? []).map((channel, index) => {
        if (!channel.name) {
            throw new Error(`agent-signpost: channels[${index}].name is required.`);
        }

        const status = channel.status ?? 'available';

        if (!CHANNEL_STATUSES.includes(status)) {
            throw new Error(
                `agent-signpost: channels[${index}].status must be one of ${CHANNEL_STATUSES.join(', ')}.`,
            );
        }

        if (status === 'available' && !channel.url) {
            throw new Error(
                `agent-signpost: channels[${index}] is marked available but has no url. Mark it planned instead — advertising a dead link is worse than advertising nothing.`,
            );
        }

        return {
            ...channel,
            id: channel.id ?? slugify(channel.name),
            type: channel.type ?? 'custom',
            status,
            url: channel.url ? absoluteUrl(siteUrl, channel.url) : undefined,
            spec: channel.spec ? absoluteUrl(siteUrl, channel.spec) : undefined,
        };
    });

    return {
        site: { ...input.site, url: siteUrl },
        channels,
        documents: (input.documents ?? []).map((document) => ({
            ...document,
            url: absoluteUrl(siteUrl, document.url),
        })),
        policy: input.policy ?? {},
        wellKnown: {
            agentCard: false,
            mcp: 'auto',
            apiCatalog: true,
            ...input.wellKnown,
        },
        output: {
            directory: 'public',
            robotsTxt: null,
            headPartial: null,
            apacheConfig: null,
            ...input.output,
        },
    };
}

/** @typedef {ReturnType<typeof defineSignpost>} ResolvedSignpostConfig */

/**
 * @param {string} base
 * @param {string} target
 */
export function absoluteUrl(base, target) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) {
        return target;
    }

    // Concatenated rather than resolved through `new URL`, which percent-encodes the braces in a
    // documented template like `/s/{uuid}` and turns it into something no reader can act on.
    if (target.startsWith('/')) {
        return `${base}${target}`;
    }

    return new URL(target, `${base}/`).toString();
}

/** @param {string} value */
export function slugify(value) {
    return value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

/**
 * Loads a config file from disk. Accepts an explicit path or looks for the conventional names in
 * the working directory.
 *
 * @param {{cwd?: string, configPath?: string}} [options]
 * @returns {Promise<{config: ResolvedSignpostConfig, configPath: string}>}
 */
export async function loadSignpostConfig({ cwd = process.cwd(), configPath } = {}) {
    const resolved = configPath
        ? path.resolve(cwd, configPath)
        : await findConfigFile(cwd);

    if (!resolved) {
        throw new Error(
            `agent-signpost: no config found in ${cwd}. Run \`agent-signpost init\` to create one.`,
        );
    }

    const importOptions = resolved.endsWith('.json') ? { with: { type: 'json' } } : undefined;
    const module = await import(pathToFileURL(resolved).href, importOptions);

    const exported = module.default ?? module.config;

    if (!exported) {
        throw new Error(`agent-signpost: ${resolved} has no default export.`);
    }

    // A JSON config, or a JS config that skipped defineSignpost, still has to be normalised.
    const config = exported.output && exported.wellKnown ? exported : defineSignpost(exported);

    return { config, configPath: resolved };
}

/** @param {string} cwd */
async function findConfigFile(cwd) {
    const entries = new Set(await readdir(cwd));

    for (const filename of CONFIG_FILENAMES) {
        if (entries.has(filename)) {
            return path.join(cwd, filename);
        }
    }

    return null;
}
