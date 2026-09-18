import { ACCESS_METHODS } from './agent-access-methods.js';
import { KNOWN_AI_AGENTS } from './known-ai-agents.js';

/**
 * Server-side pageview ping — the road, not the drive.
 *
 * This module is the reference implementation of a small, provider-neutral contract: when an
 * incoming request's User-Agent identifies an AI agent (a curated one by id, a configuration
 * supplied one by name, or one matching an explicit pattern), the server fires a single short
 * HTTP POST to an endpoint of the adopter's choosing, carrying the page's path and the agent's
 * raw, unmodified User-Agent. Nothing is stored, nothing is logged, nothing is awaited: the
 * request is served first, and the ping vanishes on any failure.
 *
 * The contract is deliberately configuration-only, so adopting it is light:
 *   - point `endpoint` at any analytics target that accepts a JSON POST (self-hosted or SaaS);
 *   - shape the body with the `payload` template if the target wants a different form;
 *   - select the agents by curated id, or add new ones inline without waiting for a release.
 *
 * It exists so that the traffic it sees is exactly the traffic client-side scripts miss: agents
 * that fetch over plain HTTP and never execute JavaScript. The raw User-Agent is forwarded in a
 * dedicated header (and in the default body) because the receiving endpoint would otherwise see
 * this server's own HTTP client, not the agent — and an endpoint that cannot tell which agent
 * pinged cannot discover a new one.
 *
 * No analytics platform is named here, in the data files, or in the documentation. The receiving
 * side stays private to the adopter's own configuration.
 */

/**
 * The fixed forwarding header. Its value is the raw, unmodified incoming User-Agent.
 *
 * @type {string}
 */
export const PAGEVIEW_PING_HEADER = 'x-agent-signpost-original-user-agent';

/**
 * @type {number}
 */
export const DEFAULT_PAGEVIEW_TIMEOUT_MS = 750;

/**
 * @typedef {object} CustomPageviewAgent
 * @property {string} [name]
 * @property {string[]} userAgentTokens  Case-insensitive User-Agent substrings that identify it.
 *   A non-empty array of non-empty strings; any deviation invalidates the configuration.
 *   This is how an unknown agent is picked up before it has a curated entry.
 */

/**
 * @typedef {object} PageviewMethod
 * @property {string} id            Stable kebab-case identifier.
 * @property {string} name          The public name.
 * @property {string} description   What the method is.
 */

/**
 * @typedef {object} PageviewPingOptions
 * @property {string} endpoint            Absolute `http://` or `https://` URL to POST to. Missing
 *   or non-http(s) values leave the pinger disabled.
 * @property {string|string[]} [agents]   Stable id(s) of curated agents to ping on (see
 *   `KNOWN_AI_AGENTS`). Unknown ids are ignored; a non-string member invalidates the
 *   configuration (inert).
 * @property {CustomPageviewAgent[]} [customAgents]
 * @property {PageviewMethod[]} [methods] Configuration-supplied method entries, extending the
 *   curated vocabulary (an adopter's own additions, no release required). Entries with a curated
 *   id override that record. Invalid entries leave the pinger inert.
 * @property {string|string[]} [patterns] Extra case-insensitive User-Agent substrings.
 * @property {object} [payload]           JSON body template, which must be JSON-serializable; a
 *   template that cannot be serialised (circular, BigInt) leaves the pinger inert. Any string
 *   anywhere in it may contain `{path}` and `{userAgent}` placeholders, replaced recursively.
 *   Defaults to `{ path: '{path}', userAgent: '{userAgent}' }`.
 * @property {number} [timeoutMs]         Abort timeout for the detached request. Default 750;
 *   invalid values fall back to the default.
 */

/**
 * @typedef {object} PageviewPing
 * @property {boolean} enabled            False for absent or invalid configuration, which leaves
 *   nothing installed, no client created, no request ever sent, and no measurable behavior.
 * @property {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, next: () => void) => void} [middleware]
 *   Connect-compatible; present only when enabled. Calls `next` synchronously and never blocks
 *   on the ping.
 * @property {(userAgent: string | null | undefined) => boolean} matches  Whether this User-Agent
 *   would trigger a ping. Exposed so a host can test it without a request.
 * @property {readonly PageviewMethod[]} methods  The effective method vocabulary: the curated
 *   records plus any configuration-supplied entries.
 */

/**
 * @param {PageviewPingOptions|undefined|null} options
 * @returns {PageviewPing}
 */
export function createPageviewPing(options) {
    const endpoint = endpointOf(options);

    if (!endpoint || !matchersValid(options)) {
        return inert();
    }

    const tokens = tokensOf(options);

    if (tokens.length === 0) {
        return inert();
    }

    // Narrowed local: the `middleware` closure below would otherwise see `string | null`.
    const target = endpoint;
    const lowered = tokens.map((token) => token.toLowerCase());
    const timeoutMs =
        options && typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
            ? options.timeoutMs
            : DEFAULT_PAGEVIEW_TIMEOUT_MS;
    const template = options && options.payload !== undefined ? options.payload : { path: '{path}', userAgent: '{userAgent}' };

    /**
     * @param {string|null|undefined} userAgent
     */
    function matches(userAgent) {
        if (typeof userAgent !== 'string' || userAgent === '') {
            return false;
        }

        const candidate = userAgent.toLowerCase();

        return lowered.some((token) => candidate.includes(token));
    }

    /**
     * The response path comes first, every time: `next()` runs before anything the ping does — even
     * the ping's construction is deferred past it, so nothing here can stand between the request
     * and its answer.
     *
     * @param {import('node:http').IncomingMessage} req
     * @param {import('node:http').ServerResponse} _res
     * @param {() => void} next
     */
    function middleware(req, _res, next) {
        next();

        if (req.method === 'GET') {
            const raw = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';

            if (matches(raw)) {
                fire(target, template, raw, pathnameOf(req.url), timeoutMs);
            }
        }

        return undefined;
    }

    return Object.freeze({ enabled: true, methods: methodsOf(options), middleware, matches });
}

/**
 * The inert shape: no middleware to install, no client created, no request ever sent, nothing
 * measurable. Absent or invalid configuration leaves no surface behind at all.
 *
 * @returns {PageviewPing}
 */
function inert() {
    return Object.freeze({
        enabled: false,
        methods: methodsOf(undefined),
        /** @param {string|null|undefined} _userAgent */
        matches: (_userAgent) => false,
    });
}

/**
 * @param {PageviewPingOptions|undefined|null} options
 * @returns {string|null}
 */
function endpointOf(options) {
    if (!options || typeof options.endpoint !== 'string' || options.endpoint === '') {
        return null;
    }

    try {
        const url = new URL(options.endpoint);

        return url.protocol === 'http:' || url.protocol === 'https:' ? options.endpoint : null;
    } catch {
        return null;
    }
}

/**
 * The matcher fields are trusted only when well-shaped; anything else leaves the pinger inert
 * rather than guessing what was meant. Invalid never means "approximately".
 *
 * @param {PageviewPingOptions|undefined|null} options
 * @returns {boolean}
 */
function matchersValid(options) {
    if (!options) {
        return true; // no options at all: no matchers to invalidate
    }

    if (options.agents !== undefined && !isStringOrStringList(options.agents)) {
        return false;
    }

    if (options.patterns !== undefined && !isStringOrStringList(options.patterns)) {
        return false;
    }

    if (options.customAgents !== undefined) {
        if (!Array.isArray(options.customAgents)) {
            return false;
        }

        for (const agent of options.customAgents) {
            if (agent === null || typeof agent !== 'object' || Array.isArray(agent)) {
                return false;
            }

            if (agent.name !== undefined && typeof agent.name !== 'string') {
                return false;
            }

            if (!isNonEmptyStringArray(agent.userAgentTokens)) {
                return false;
            }
        }
    }

    if (options.methods !== undefined) {
        if (!Array.isArray(options.methods)) {
            return false;
        }

        for (const entry of options.methods) {
            if (
                entry === null ||
                typeof entry !== 'object' ||
                Array.isArray(entry) ||
                typeof entry.id !== 'string' ||
                entry.id === '' ||
                typeof entry.name !== 'string' ||
                entry.name === '' ||
                typeof entry.description !== 'string' ||
                entry.description === ''
            ) {
                return false;
            }
        }
    }

    if (options.payload !== undefined) {
        if (options.payload === null || typeof options.payload !== 'object') {
            return false;
        }

        try {
            JSON.stringify(options.payload);
        } catch {
            return false; // circular or otherwise unserialisable: it could never be delivered
        }
    }

    return true;
}

/**
 * @param {unknown} value
 * @returns {boolean} true for a non-empty string, or a non-empty array of non-empty strings.
 */
function isStringOrStringList(value) {
    if (typeof value === 'string') {
        return value !== '';
    }

    return isNonEmptyStringArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isNonEmptyStringArray(value) {
    return Array.isArray(value) && value.length > 0 && value.every((entry) => typeof entry === 'string' && entry !== '');
}

/**
 * @param {PageviewPingOptions|undefined|null} options
 * @returns {string[]}
 */
function tokensOf(options) {
    if (!options) {
        return [];
    }

    /** @type {string[]} */
    const tokens = [];

    for (const id of asStringList(options.agents)) {
        const agent = KNOWN_AI_AGENTS.find((candidate) => candidate.id === id);

        if (agent) {
            tokens.push(...agent.userAgentTokens);
        }
    }

    for (const agent of options.customAgents ?? []) {
        tokens.push(...agent.userAgentTokens);
    }

    for (const pattern of asStringList(options.patterns)) {
        tokens.push(pattern);
    }

    return [...new Set(tokens)];
}

/**
 * @param {string|string[]|undefined} value
 * @returns {string[]}
 */
function asStringList(value) {
    if (Array.isArray(value)) {
        return value;
    }

    return typeof value === 'string' ? [value] : [];
}

/**
 * The effective method vocabulary: the curated records plus any configuration-supplied entries,
 * which win on id collision. Pure data — the pinger gates on nothing method-shaped; the facility
 * exists so an adopter's vocabulary stays extendable without a release.
 *
 * @param {PageviewPingOptions|undefined|null} options
 * @returns {readonly PageviewMethod[]}
 */
function methodsOf(options) {
    /** @type {Map<string, PageviewMethod>} */
    const byId = new Map(ACCESS_METHODS.map((method) => [method.id, method]));

    for (const entry of options?.methods ?? []) {
        byId.set(entry.id, entry);
    }

    return Object.freeze([...byId.values()]);
}

/**
 * Fire-and-forget, and deferred a full event-loop turn: `next()` returns first, the loop then
 * completes its I/O phase (so a response written in the same tick is dispatched), and only on the
 * next turn is the ping even constructed — rendering, serialising, the fetch itself. Every failure
 * mode — DNS, refused connection, timeout, redirect, a rejected body, even a header value the
 * platform refuses — is swallowed, never logged, and never surfaces into the response.
 *
 * @param {string} endpoint
 * @param {unknown} template
 * @param {string} rawUserAgent
 * @param {string} pathname
 * @param {number} timeoutMs
 */
function fire(endpoint, template, rawUserAgent, pathname, timeoutMs) {
    setImmediate(() => {
        try {
            const body = render(template, { path: pathname, userAgent: rawUserAgent });

            fetch(endpoint, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    [PAGEVIEW_PING_HEADER]: rawUserAgent,
                },
                body: JSON.stringify(body),
                redirect: 'manual',
                signal: AbortSignal.timeout(timeoutMs),
            }).catch(() => {});
        } catch {
            // A ping that cannot even be constructed is dropped without a trace.
        }
    });
}

/**
 * The path the ping reports is the request path with no query string — what was read, not how
 * it was reached.
 *
 * @param {string|undefined} url
 * @returns {string}
 */
function pathnameOf(url) {
    if (typeof url !== 'string' || url === '') {
        return '/';
    }

    try {
        return new URL(url, 'http://localhost').pathname;
    } catch {
        return '/';
    }
}

/**
 * Recursively replace `{path}` and `{userAgent}` in any string anywhere in the template.
 *
 * @param {unknown} value
 * @param {{ path: string, userAgent: string }} values
 * @returns {unknown}
 */
function render(value, values) {
    if (typeof value === 'string') {
        return value.replaceAll('{path}', values.path).replaceAll('{userAgent}', values.userAgent);
    }

    if (Array.isArray(value)) {
        return value.map((item) => render(item, values));
    }

    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(/** @type {Record<string, unknown>} */ (value)).map(([key, entry]) => [
                render(key, values),
                render(entry, values),
            ]),
        );
    }

    return value;
}
