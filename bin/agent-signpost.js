#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { loadSignpostConfig } from '../src/config.js';
import {
    renderApacheBlock,
    renderHeadTags,
    renderLinkHeaders,
    renderLlmsTxt,
    renderManifest,
    renderNginxSnippet,
    renderRobotsBlock,
} from '../src/render.js';
import { writeSignpost } from '../src/write.js';

const TEMPLATE = `import { defineSignpost } from 'agent-signpost';

export default defineSignpost({
    site: {
        name: 'My app',
        description: 'One sentence an agent can act on.',
        url: process.env.APP_URL ?? 'http://localhost:3000',
        contact: 'mailto:hello@example.com',
    },

    // The other way to talk to this app. A channel you have not built yet belongs here too —
    // mark it planned and agents learn to come back for it.
    channels: [
        {
            name: 'Machine channel',
            type: 'custom',
            status: 'planned',
            description: 'Describe what an agent will be able to do without rendering a page.',
        },
    ],

    documents: [{ title: 'Home', url: '/', description: 'What this app does.' }],

    policy: {
        rateLimits: [{ scope: 'all endpoints', limit: 60, window: 'minute' }],
        authentication: 'None required.',
        contact: 'mailto:hello@example.com',
    },

    output: {
        directory: 'public',
        robotsTxt: 'public/robots.txt',
    },
});
`;

const USAGE = 'Usage: agent-signpost <init|build|print> [--config path] [surface]';

/** @param {string[]} argv */
function flag(argv, name) {
    const index = argv.indexOf(`--${name}`);

    return index === -1 ? undefined : argv[index + 1];
}

/** @type {Record<string, (rest: string[]) => Promise<void>|void>} */
const COMMANDS = {
    async init() {
        const target = path.resolve(process.cwd(), 'agent-signpost.config.js');

        await writeFile(target, TEMPLATE, { flag: 'wx' });
        console.log(`Wrote ${path.relative(process.cwd(), target)}. Edit it, then run \`agent-signpost build\`.`);
    },

    async build(rest) {
        const { config, configPath } = await loadSignpostConfig({ configPath: flag(rest, 'config') });
        const results = await writeSignpost(config);

        console.log(`agent-signpost: ${results.length} files from ${path.relative(process.cwd(), configPath)}`);

        for (const result of results) {
            console.log(`  ${result.changed ? 'updated' : 'unchanged'}  ${path.relative(process.cwd(), result.path)}`);
        }

        if (results.every((result) => !result.changed)) {
            console.log('  nothing to do — already in sync');
        }
    },

    async print(rest) {
        const { config } = await loadSignpostConfig({ configPath: flag(rest, 'config') });
        const surface = rest.find((argument) => !argument.startsWith('--')) ?? 'manifest';

        /** @type {Record<string, () => string>} */
        const SURFACES = {
            manifest: () => JSON.stringify(renderManifest(config), null, 4),
            llms: () => renderLlmsTxt(config),
            head: () => renderHeadTags(config),
            headers: () => renderLinkHeaders(config).join(', '),
            robots: () => renderRobotsBlock(config),
            apache: () => renderApacheBlock(config),
            nginx: () => renderNginxSnippet(config),
        };

        const render = SURFACES[surface];

        if (!render) {
            throw new Error(`Unknown surface "${surface}". Try: ${Object.keys(SURFACES).join(', ')}.`);
        }

        console.log(render());
    },

    help: () => console.log(USAGE),
};

COMMANDS['--help'] = COMMANDS.help;
COMMANDS['-h'] = COMMANDS.help;

const [command = 'build', ...rest] = process.argv.slice(2);
const run = COMMANDS[command];

try {
    if (run) {
        await run(rest);
    } else {
        console.log(USAGE);
        process.exitCode = 1;
    }
} catch (error) {
    console.error(`agent-signpost: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
}
