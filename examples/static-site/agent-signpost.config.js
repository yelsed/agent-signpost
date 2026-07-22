import { defineSignpost } from 'agent-signpost';

/**
 * The shape any server-rendered app uses — Laravel, Rails, Django, Hugo. Nothing runs at request
 * time: the generator writes files into the web root and the existing web server serves them.
 */
export default defineSignpost({
    site: {
        name: 'Example Bookshop',
        description: 'A small bookshop that sells second-hand paperbacks.',
        url: process.env.APP_URL ?? 'https://bookshop.example',
        contact: 'mailto:hello@bookshop.example',
    },

    channels: [
        {
            name: 'Catalog API',
            type: 'openapi',
            url: '/api',
            spec: '/api/openapi.json',
            description: 'Search stock and check availability without rendering a page.',
        },
        {
            name: 'Ordering channel',
            type: 'custom',
            status: 'planned',
            availableFrom: 'when we finish deciding its shape',
            description: 'Place an order as an agent, on behalf of a customer.',
        },
    ],

    documents: [
        { title: 'Home', url: '/', description: 'What we sell and where we are.' },
        { title: 'Shipping', url: '/shipping', description: 'Delivery times and costs per region.' },
    ],

    policy: {
        rateLimits: [{ scope: 'catalog API', limit: 60, window: 'minute' }],
        authentication: 'None for reads. Ordering will need a key.',
        licence: 'Catalog data is CC BY 4.0.',
        attribution: 'Link back to the product page you quote.',
        contact: 'mailto:agents@bookshop.example',
    },

    output: {
        directory: 'public',
        robotsTxt: 'public/robots.txt',
        headPartial: 'public/head-tags.html',
        apacheConfig: 'public/.htaccess',
    },
});
