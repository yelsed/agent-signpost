/**
 * Known AI agents, as curated data.
 *
 * Each record keeps the two concepts separate: the *identity* of the agent (name, vendor) and the
 * *access methods* it is reported to use (ids into {@link ACCESS_METHODS}). The methods are
 * interpretive metadata — a server cannot observe them. What actually gates a match is
 * `userAgentTokens`: case-insensitive substrings of the User-Agent header. Tokens are pairwise
 * non-overlapping (a test enforces this) so that a match names exactly one agent.
 *
 * This list is deliberately a frozen data file rather than a dependency: it is short, it changes a
 * few times a year, and extending it is a one-line change in the file plus a release. An adopter
 * that needs a new agent *now* does not wait for a release: the pageview pinger accepts
 * configuration-supplied agents with their own tokens, which is how unknown agents get picked up
 * before anyone has written down who they are.
 *
 * @typedef {object} KnownAiAgent
 * @property {string} id               Stable kebab-case id. Configuration selects curated agents by
 *   this id, so an id is never reused for a different agent.
 * @property {string} name             The public name, as it appears in the vendor’s documentation.
 * @property {string} vendor
 * @property {string[]} methodIds      Access methods this agent is reported to use (see
 *   `ACCESS_METHODS` in `agent-access-methods.js`).
 * @property {string[]} userAgentTokens  Case-insensitive User-Agent substrings that identify this
 *   agent — the matching mechanism.
 */

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
        for (const key of Object.getOwnPropertyNames(value)) {
            deepFreeze(/** @type {Record<string, unknown>} */ (value)[key]);
        }

        Object.freeze(value);
    }

    return value;
}

/**
 * @type {readonly KnownAiAgent[]}
 */
export const KNOWN_AI_AGENTS = deepFreeze([
    {
        id: 'claudebot',
        name: 'ClaudeBot',
        vendor: 'Anthropic',
        methodIds: ['plain-http'],
        userAgentTokens: ['claudebot'],
    },
    {
        id: 'claude-user',
        name: 'Claude-User',
        vendor: 'Anthropic',
        methodIds: ['js-browser', 'on-behalf-of-user'],
        userAgentTokens: ['claude-user'],
    },
    {
        id: 'claude-searchbot',
        name: 'Claude-SearchBot',
        vendor: 'Anthropic',
        methodIds: ['plain-http', 'search-index'],
        userAgentTokens: ['claude-searchbot'],
    },
    {
        id: 'gptbot',
        name: 'GPTBot',
        vendor: 'OpenAI',
        methodIds: ['plain-http', 'js-browser'],
        userAgentTokens: ['gptbot'],
    },
    {
        id: 'chatgpt-user',
        name: 'ChatGPT-User',
        vendor: 'OpenAI',
        methodIds: ['js-browser', 'on-behalf-of-user'],
        userAgentTokens: ['chatgpt-user'],
    },
    {
        id: 'oai-searchbot',
        name: 'OAI-SearchBot',
        vendor: 'OpenAI',
        methodIds: ['plain-http', 'search-index'],
        userAgentTokens: ['oai-searchbot'],
    },
    {
        id: 'perplexitybot',
        name: 'PerplexityBot',
        vendor: 'Perplexity',
        methodIds: ['js-browser', 'search-index'],
        userAgentTokens: ['perplexitybot'],
    },
    {
        id: 'perplexity-user',
        name: 'Perplexity-User',
        vendor: 'Perplexity',
        methodIds: ['js-browser', 'on-behalf-of-user'],
        userAgentTokens: ['perplexity-user'],
    },
    {
        id: 'google-extended',
        name: 'Google-Extended',
        vendor: 'Google',
        methodIds: ['plain-http', 'search-index'],
        userAgentTokens: ['google-extended'],
    },
    {
        id: 'google-cloudvertexbot',
        name: 'Google-CloudVertexBot',
        vendor: 'Google',
        methodIds: ['plain-http'],
        userAgentTokens: ['google-cloudvertexbot'],
    },
    {
        id: 'applebot-extended',
        name: 'Applebot-Extended',
        vendor: 'Apple',
        methodIds: ['plain-http'],
        userAgentTokens: ['applebot-extended'],
    },
    {
        id: 'meta-externalagent',
        name: 'meta-externalagent',
        vendor: 'Meta',
        methodIds: ['plain-http'],
        userAgentTokens: ['meta-externalagent'],
    },
    {
        id: 'amazonbot',
        name: 'Amazonbot',
        vendor: 'Amazon',
        methodIds: ['plain-http'],
        userAgentTokens: ['amazonbot'],
    },
    {
        id: 'bytespider',
        name: 'Bytespider',
        vendor: 'ByteDance',
        methodIds: ['plain-http'],
        userAgentTokens: ['bytespider'],
    },
    {
        id: 'ccbot',
        name: 'CCBot',
        vendor: 'Common Crawl',
        methodIds: ['plain-http', 'search-index'],
        userAgentTokens: ['ccbot'],
    },
    {
        id: 'cohere',
        name: 'cohere-ai',
        vendor: 'Cohere',
        methodIds: ['plain-http'],
        userAgentTokens: ['cohere-ai', 'cohere-training-data-crawler'],
    },
    {
        id: 'diffbot',
        name: 'Diffbot',
        vendor: 'Diffbot',
        methodIds: ['plain-http', 'search-index'],
        userAgentTokens: ['diffbot'],
    },
    {
        id: 'mistralai-user',
        name: 'MistralAI-User',
        vendor: 'Mistral',
        methodIds: ['js-browser', 'on-behalf-of-user'],
        userAgentTokens: ['mistralai-user'],
    },
]);
