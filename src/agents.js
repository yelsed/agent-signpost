/**
 * @typedef {object} KnownAgent
 * @property {string} name
 * @property {string} vendor
 * @property {RegExp} pattern
 * @property {'training'|'search'|'user-fetch'} purpose  Why it is fetching: collecting corpus,
 *   building a search index, or fetching this page right now on behalf of a person in a chat.
 */

/**
 * Deliberately a plain list rather than a dependency: it is short, it changes a few times a year,
 * and every consumer can extend it.
 *
 * @type {KnownAgent[]}
 */
export const KNOWN_AGENTS = [
    { name: 'ClaudeBot', vendor: 'Anthropic', pattern: /ClaudeBot/i, purpose: 'training' },
    { name: 'Claude-User', vendor: 'Anthropic', pattern: /Claude-User/i, purpose: 'user-fetch' },
    { name: 'Claude-SearchBot', vendor: 'Anthropic', pattern: /Claude-SearchBot/i, purpose: 'search' },
    { name: 'GPTBot', vendor: 'OpenAI', pattern: /GPTBot/i, purpose: 'training' },
    { name: 'ChatGPT-User', vendor: 'OpenAI', pattern: /ChatGPT-User/i, purpose: 'user-fetch' },
    { name: 'OAI-SearchBot', vendor: 'OpenAI', pattern: /OAI-SearchBot/i, purpose: 'search' },
    { name: 'PerplexityBot', vendor: 'Perplexity', pattern: /PerplexityBot/i, purpose: 'search' },
    { name: 'Perplexity-User', vendor: 'Perplexity', pattern: /Perplexity-User/i, purpose: 'user-fetch' },
    { name: 'Google-Extended', vendor: 'Google', pattern: /Google-Extended/i, purpose: 'training' },
    { name: 'Google-CloudVertexBot', vendor: 'Google', pattern: /Google-CloudVertexBot/i, purpose: 'training' },
    { name: 'Applebot-Extended', vendor: 'Apple', pattern: /Applebot-Extended/i, purpose: 'training' },
    { name: 'meta-externalagent', vendor: 'Meta', pattern: /meta-externalagent/i, purpose: 'training' },
    { name: 'Amazonbot', vendor: 'Amazon', pattern: /Amazonbot/i, purpose: 'training' },
    { name: 'Bytespider', vendor: 'ByteDance', pattern: /Bytespider/i, purpose: 'training' },
    { name: 'CCBot', vendor: 'Common Crawl', pattern: /CCBot/i, purpose: 'training' },
    { name: 'cohere-ai', vendor: 'Cohere', pattern: /cohere-(ai|training-data-crawler)/i, purpose: 'training' },
    { name: 'Diffbot', vendor: 'Diffbot', pattern: /Diffbot/i, purpose: 'training' },
    { name: 'MistralAI-User', vendor: 'Mistral', pattern: /MistralAI-User/i, purpose: 'user-fetch' },
];

/**
 * @param {string|null|undefined} userAgent
 * @returns {KnownAgent|null}
 */
export function identifyAgent(userAgent) {
    if (!userAgent) {
        return null;
    }

    return KNOWN_AGENTS.find((agent) => agent.pattern.test(userAgent)) ?? null;
}

/**
 * Accepts a user-agent string, a Fetch `Request`, or a Node request — whatever the host runtime
 * hands you.
 *
 * @param {string|{headers: Headers|Record<string, unknown>}|null|undefined} input
 */
export function isAgentRequest(input) {
    return identifyAgent(userAgentOf(input)) !== null;
}

/**
 * @param {string|{headers: Headers|Record<string, unknown>}|null|undefined} input
 * @returns {string|null}
 */
export function userAgentOf(input) {
    if (!input) {
        return null;
    }

    if (typeof input === 'string') {
        return input;
    }

    const headers = input.headers;

    if (headers instanceof Headers) {
        return headers.get('user-agent');
    }

    if (headers && typeof headers === 'object') {
        const value = /** @type {Record<string, unknown>} */ (headers)['user-agent'];

        return typeof value === 'string' ? value : null;
    }

    return null;
}
