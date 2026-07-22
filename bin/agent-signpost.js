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

const [command = 'build', ...rest] = process.argv.slice(2);

/** @param {string[]} argv */
function flag(argv, name) {
    const index = argv.indexOf(`--${name}`);

    return index === -1 ? undefined : argv[index + 1];
}

try {
    if (command === 'init') {
        const target = path.resolve(process.cwd(), 'agent-signpost.config.js');

        await writeFile(target, TEMPLATE, { flag: 'wx' });
        console.log(`Wrote ${path.relative(process.cwd(), target)}. Edit it, then run \`agent-signpost build\`.`);
    } else if (command === 'build') {
        const { config, configPath } = await loadSignpostConfig({ configPath: flag(rest, 'config') });
        const results = await writeSignpost(config);
        const changed = results.filter((result) => result.changed);

        console.log(`agent-signpost: ${results.length} files from ${path.relative(process.cwd(), configPath)}`);

        for (const result of results) {
            console.log(`  ${result.changed ? 'updated' : 'unchanged'}  ${path.relative(process.cwd(), result.path)}`);
        }

        if (changed.length === 0) {
            console.log('  nothing to do — already in sync');
        }
    } else if (command === 'print') {
        const { config } = await loadSignpostConfig({ configPath: flag(rest, 'config') });
        const what = rest.find((argument) => !argument.startsWith('--')) ?? 'manifest';

        const printers = {
            manifest: () => JSON.stringify(renderManifest(config), null, 4),
            llms: () => renderLlmsTxt(config),
            head: () => renderHeadTags(config),
            headers: () => renderLinkHeaders(config).join(', '),
            robots: () => renderRobotsBlock(config),
            apache: () => renderApacheBlock(config),
            nginx: () => renderNginxSnippet(config),
        };

        const printer = printers[what];

        if (!printer) {
            throw new Error(`Unknown surface "${what}". Try: ${Object.keys(printers).join(', ')}.`);
        }

        console.log(printer());
    } else {
        console.log('Usage: agent-signpost <init|build|print> [--config path] [surface]');
        process.exitCode = command === 'help' || command === '--help' ? 0 : 1;
    }
} catch (error) {
    console.error(`agent-signpost: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
}
