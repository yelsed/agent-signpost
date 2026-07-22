import { defineSignpost } from 'agent-signpost';

export default defineSignpost({
    site: {
        name: 'Example Node service',
        description: 'Serves its signpost from memory instead of from disk.',
        url: process.env.APP_URL ?? 'http://localhost:3000',
        contact: 'mailto:hello@example.com',
    },

    channels: [
        {
            name: 'Tools',
            type: 'mcp',
            url: '/mcp',
            description: 'The same operations the web pages perform, as MCP tools.',
        },
    ],

    documents: [{ title: 'Home', url: '/', description: 'The one page this example serves.' }],

    policy: {
        rateLimits: [{ scope: 'everything', limit: 60, window: 'minute' }],
        authentication: 'None.',
        contact: 'mailto:agents@example.com',
    },
});
