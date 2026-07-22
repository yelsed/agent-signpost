# Static-site / server-rendered example

The pattern for any app whose pages are not rendered by Node: generate the files once, commit them,
let the web server you already run serve them.

```bash
npm install
npm run signpost
```

Writes into `public/`:

| File | Who reads it |
| --- | --- |
| `llms.txt` | language models fetching a whole-site map in one request |
| `.well-known/agent-interface.json` | anything that wants the channel list as data |
| `.well-known/api-catalog` | agents following RFC 9727 |
| `head-tags.html` | paste or include into your layout's `<head>` |
| `robots.txt` | gets a managed block pointing crawlers at `llms.txt` |
| `.htaccess` | gets a managed block setting the `Link` headers |

Run it twice — the second run reports everything as `unchanged`. That is the point: generated files
stay committable, and a regeneration in a clean tree leaves the tree clean.

Not on Apache? `agent-signpost print nginx` gives you the same headers, and `print headers` gives you
the bare value if you would rather set it from your application framework.
