import { loadSignpostConfig } from './config.js';
import { signpostMiddleware } from './server.js';
import { writeSignpost } from './write.js';

/** @typedef {import('./config.js').ResolvedSignpostConfig} ResolvedSignpostConfig */

/**
 * Regenerates the signpost whenever Vite starts — dev and build both — and serves the paths from
 * the dev server so they are reachable before anything is written to disk.
 *
 * @param {ResolvedSignpostConfig|{configPath?: string}} [options]
 */
export function agentSignpost(options = {}) {
    /** @type {ResolvedSignpostConfig|null} */
    let config = 'site' in options ? /** @type {ResolvedSignpostConfig} */ (options) : null;
    const configPath = 'configPath' in options ? options.configPath : undefined;

    return {
        name: 'agent-signpost',

        async buildStart() {
            if (!config) {
                ({ config } = await loadSignpostConfig({ configPath }));
            }

            await writeSignpost(config);
        },

        /** @param {{middlewares: {use: (handler: unknown) => void}}} server */
        async configureServer(server) {
            if (!config) {
                ({ config } = await loadSignpostConfig({ configPath }));
            }

            server.middlewares.use(signpostMiddleware(config));
        },
    };
}

export default agentSignpost;
