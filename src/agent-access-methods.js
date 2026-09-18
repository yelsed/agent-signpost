/**
 * How agents reach a site, as its own concept — separate from who they are.
 *
 * An agent's *identity* (who is fetching) and its *access method* (how it fetches) are different
 * facts: one agent may use several methods, and one method is used by many agents. A server cannot
 * reliably observe the method — the User-Agent header is the only in-band signal — so these records
 * are the reported, typical modes of each agent, kept as metadata to help a receiving side interpret
 * its traffic. They are not a classifier and nothing in this library enforces them.
 *
 * The set is deliberately small and stable: a new method is a new row in this file, released with
 * the library; an adopter never needs to define one for their own traffic.
 *
 * @typedef {object} AgentAccessMethod
 * @property {string} id              Stable kebab-case id. Agent records and adopter configuration
 *   refer to methods by this id, so an id is never reused for a different meaning.
 * @property {string} name
 * @property {string} description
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
 * @type {readonly AgentAccessMethod[]}
 */
export const ACCESS_METHODS = deepFreeze([
    {
        id: 'plain-http',
        name: 'Plain HTTP',
        description:
            'Raw HTTP requests from a non-browser client. No JavaScript runs on the response, so ' +
            'no client-side instrumentation can ever see this traffic.',
    },
    {
        id: 'js-browser',
        name: 'JavaScript browser',
        description:
            'A browser engine, usually headless, that executes the page. The only method in which ' +
            'client-side scripts run at all.',
    },
    {
        id: 'search-index',
        name: 'Search or answer index crawler',
        description:
            'Crawls to build a search index or an AI answer index. Pages it fetches can surface ' +
            'later inside that vendor’s answers.',
    },
    {
        id: 'on-behalf-of-user',
        name: 'On behalf of a user',
        description:
            'Fetches a live page right now for a person in a chat. The closest an agent gets to a ' +
            'real visitor — it is still not a person.',
    },
    {
        id: 'mcp',
        name: 'Protocol session',
        description:
            'Not a page fetch at all: the agent talks to the site over a machine protocol such as ' +
            'MCP. Pageview pings never see this traffic; the method exists so a protocol-based ' +
            'agent entry has something to reference.',
    },
]);
