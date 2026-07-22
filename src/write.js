import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { LLMS_TXT_PATH, MANIFEST_PATH } from './config.js';
import { mergeManagedBlock } from './merge.js';
import {
    renderApacheBlock,
    renderHeadTags,
    renderLlmsTxt,
    renderManifest,
    renderRobotsBlock,
    renderWellKnownAliases,
} from './render.js';

/** @typedef {import('./config.js').ResolvedSignpostConfig} ResolvedSignpostConfig */

/**
 * Every file the config produces, as web-root-relative paths.
 *
 * @param {ResolvedSignpostConfig} config
 * @returns {Record<string, string>}
 */
export function renderArtifacts(config) {
    return {
        [LLMS_TXT_PATH]: renderLlmsTxt(config),
        [MANIFEST_PATH]: `${JSON.stringify(renderManifest(config), null, 4)}\n`,
        ...renderWellKnownAliases(config),
    };
}

/**
 * @param {ResolvedSignpostConfig} config
 * @param {{cwd?: string}} [options]
 * @returns {Promise<{path: string, changed: boolean}[]>}
 */
export async function writeSignpost(config, { cwd = process.cwd() } = {}) {
    const results = [];

    for (const [webPath, contents] of Object.entries(renderArtifacts(config))) {
        const target = path.join(cwd, config.output.directory, webPath);

        results.push(await writeIfChanged(target, contents));
    }

    if (config.output.headPartial) {
        const partial = `${renderHeadTags(config)}\n`;

        results.push(await writeIfChanged(path.resolve(cwd, config.output.headPartial), partial));
    }

    if (config.output.robotsTxt) {
        results.push(await mergeIntoFile(path.resolve(cwd, config.output.robotsTxt), renderRobotsBlock(config)));
    }

    if (config.output.apacheConfig) {
        results.push(await mergeIntoFile(path.resolve(cwd, config.output.apacheConfig), renderApacheBlock(config)));
    }

    return results;
}

/**
 * Leaves the file untouched when the bytes match, so a regeneration in a clean tree stays clean.
 *
 * @param {string} target
 * @param {string} contents
 */
async function writeIfChanged(target, contents) {
    const current = await readFile(target, 'utf8').catch(() => null);

    if (current === contents) {
        return { path: target, changed: false };
    }

    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents, 'utf8');

    return { path: target, changed: true };
}

/**
 * @param {string} target
 * @param {string} block
 */
async function mergeIntoFile(target, block) {
    const existing = await readFile(target, 'utf8').catch(() => '');

    return writeIfChanged(target, mergeManagedBlock(existing, block));
}
