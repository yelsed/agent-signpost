import { API_CATALOG_PATH, LLMS_TXT_PATH, MANIFEST_PATH } from './config.js';
import { renderLinkHeaders } from './render.js';
import { renderArtifacts } from './write.js';

/** @typedef {import('./config.js').ResolvedSignpostConfig} ResolvedSignpostConfig */

/** @type {Record<string, string>} */
const CONTENT_TYPES = {
    [LLMS_TXT_PATH]: 'text/markdown; charset=utf-8',
    [MANIFEST_PATH]: 'application/json; charset=utf-8',
    [API_CATALOG_PATH]: 'application/linkset+json; charset=utf-8',
};

/**
 * Serves the signpost straight from memory, for runtimes that route requests themselves instead of
 * handing static files to a web server.
 *
 * @param {ResolvedSignpostConfig} config
 * @returns {(request: Request) => Response|null} `null` when the path is not ours, so the caller
 *   can fall through to its own routing.
 */
export function createSignpostHandler(config) {
    const artifacts = renderArtifacts(config);
    const linkHeader = renderLinkHeaders(config).join(', ');

    return (request) => {
        const { pathname } = new URL(request.url);
        const body = artifacts[pathname];

        if (body === undefined) {
            return null;
        }

        return new Response(body, {
            headers: {
                'content-type': CONTENT_TYPES[pathname] ?? 'application/json; charset=utf-8',
                link: linkHeader,
            },
        });
    };
}

/**
 * The `Link` header value to attach to every other response, so agents that never fetch the
 * manifest still learn it exists.
 *
 * @param {ResolvedSignpostConfig} config
 */
export function signpostLinkHeader(config) {
    return renderLinkHeaders(config).join(', ');
}

/**
 * connect/express middleware wrapper.
 *
 * @param {ResolvedSignpostConfig} config
 */
export function signpostMiddleware(config) {
    const artifacts = renderArtifacts(config);
    const linkHeader = signpostLinkHeader(config);

    /**
     * @param {{url?: string}} request
     * @param {{setHeader: (name: string, value: string) => void, end: (body?: string) => void}} response
     * @param {() => void} next
     */
    return (request, response, next) => {
        const pathname = (request.url ?? '/').split('?')[0];

        response.setHeader('Link', linkHeader);

        const body = artifacts[pathname];

        if (body === undefined) {
            next();

            return;
        }

        response.setHeader('Content-Type', CONTENT_TYPES[pathname] ?? 'application/json; charset=utf-8');
        response.end(body);
    };
}
