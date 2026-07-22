export const BLOCK_START = '>>> agent-signpost >>>';
export const BLOCK_END = '<<< agent-signpost <<<';

/**
 * Writes a managed block into a file we do not own — robots.txt, .htaccess — replacing any block
 * already there. Re-running with the same body has to produce byte-identical output, otherwise
 * every regeneration shows up as a diff and the generated files stop being safe to commit.
 *
 * @param {string} existing      Current file contents ('' when the file does not exist yet).
 * @param {string} body          Block contents, without the markers.
 * @param {{commentPrefix?: string}} [options]
 */
export function mergeManagedBlock(existing, body, { commentPrefix = '# ' } = {}) {
    const start = `${commentPrefix}${BLOCK_START}`;
    const end = `${commentPrefix}${BLOCK_END}`;
    const block = `${start}\n${body.trim()}\n${end}`;

    const startIndex = existing.indexOf(start);
    const endIndex = existing.indexOf(end);

    if (startIndex !== -1 && endIndex > startIndex) {
        const before = existing.slice(0, startIndex);
        const after = existing.slice(endIndex + end.length);

        return `${before}${block}${after}`;
    }

    if (existing.trim() === '') {
        return `${block}\n`;
    }

    return `${existing.replace(/\s*$/, '')}\n\n${block}\n`;
}

/**
 * @param {string} existing
 * @param {{commentPrefix?: string}} [options]
 */
export function stripManagedBlock(existing, { commentPrefix = '# ' } = {}) {
    const start = `${commentPrefix}${BLOCK_START}`;
    const end = `${commentPrefix}${BLOCK_END}`;

    const startIndex = existing.indexOf(start);
    const endIndex = existing.indexOf(end);

    if (startIndex === -1 || endIndex < startIndex) {
        return existing;
    }

    return `${existing.slice(0, startIndex).replace(/\s*$/, '\n')}${existing.slice(endIndex + end.length).replace(/^\s*/, '')}`;
}
