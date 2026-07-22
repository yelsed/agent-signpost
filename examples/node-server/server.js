import { createServer } from 'node:http';

import { identifyAgent, loadSignpostConfig } from 'agent-signpost';
import { createSignpostHandler, signpostLinkHeader } from 'agent-signpost/server';

const { config } = await loadSignpostConfig({ cwd: import.meta.dirname });
const handleSignpost = createSignpostHandler(config);
const linkHeader = signpostLinkHeader(config);

createServer(async (request, response) => {
    const url = new URL(request.url, `http://${request.headers.host}`);
    const signposted = handleSignpost(new Request(url, { headers: request.headers }));

    if (signposted) {
        response.writeHead(signposted.status, Object.fromEntries(signposted.headers));
        response.end(await signposted.text());

        return;
    }

    // Every other response advertises the manifest too, so an agent that only reads headers still
    // finds it — and one we recognise gets pointed at the channel in words it will actually read.
    const agent = identifyAgent(request.headers['user-agent']);

    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', link: linkHeader });
    response.end(
        agent
            ? `<p>Hello ${agent.name}. This service also speaks MCP — see <a href="/llms.txt">/llms.txt</a>.</p>\n`
            : '<p>A page for people. Agents: see <a href="/llms.txt">/llms.txt</a>.</p>\n',
    );
}).listen(3000, () => console.log('http://localhost:3000'));
