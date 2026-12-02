# Amazon Ecommerce Workflows

Find Amazon products, watch prices and stock, and send review signals to your team. This kit includes Python and Node.js quickstarts, two n8n workflows, offline migration converters, and setup for AI assistants.

- [Choose an Actor](#choose-an-actor)
- [Run a quickstart](#run-a-quickstart)
- [Migrate from Junglee](migrations/from-junglee.md) or [Axesso](migrations/from-axesso.md)
- [Import an n8n workflow](#import-an-n8n-workflow)
- [Connect MCP and install the skill](#connect-mcp-and-install-the-skill)

## Choose an Actor

| Apify Store listing | Actor slug | Use it for | Starting inputs |
| --- | --- | --- | --- |
| [Amazon Scraper](https://apify.com/deepmine/amazon-scraper) | `deepmine/amazon-scraper` | Search, product, and ranked-list pages with optional full product details | `categoryOrProductUrls`, `keywords`, or `asins` |
| [Amazon Search Scraper](https://apify.com/deepmine/amazon-search-scraper) | `deepmine/amazon-search-scraper` | Keyword results, prices shown on result cards, and rank | `keywords` or `searchUrls` |
| [Amazon ASIN Scraper](https://apify.com/deepmine/amazon-asin-scraper) | `deepmine/amazon-asin-scraper` | Product prices, availability, offers, and review previews | `asins` or `productUrls` |
| [Amazon Best Sellers Scraper](https://apify.com/deepmine/amazon-best-sellers-scraper) | `deepmine/amazon-best-sellers-scraper` | Best Sellers and related charts with optional product details | `categoryUrls` |
| [Amazon Best Sellers Rank Tracker](https://apify.com/deepmine/amazon-best-sellers-rank-tracker) | `deepmine/amazon-best-sellers-rank-tracker` | Repeated snapshots of category rank | `categoryUrls` |
| [Amazon Seller Contacts Scraper](https://apify.com/deepmine/amazon-seller-contacts-scraper) | `deepmine/amazon-seller-contacts-scraper` | Third-party seller profiles and the products they sell | `startUrls`, `sellerIds`, or `asins` |

The individual review Actor, `deepmine/amazon-reviews-scraper`, requires separate account access. The public ASIN Actor exposes the reviews visible on a product page in `topReviews`. Amazon may show a short preview or no reviews to signed-out visitors, including when ratings are visible.

## Run a quickstart

Use Python 3.10+ or Node.js 20+. Install the [Apify client](https://docs.apify.com/platform/integrations/programming) for your language. Create an [Apify API token](https://console.apify.com/settings/integrations) and set `APIFY_TOKEN` in your environment. In Bash, `read -rs APIFY_TOKEN` lets you paste the token without echoing it. Then run `export APIFY_TOKEN`.

[Python quickstart](examples/python/quickstart.py):

```sh
python3 -m pip install 'apify-client>=2,<3'
python3 examples/python/quickstart.py search
python3 examples/python/quickstart.py product
python3 examples/python/quickstart.py reviews
```

[Node.js quickstart](examples/node/quickstart.mjs):

```sh
npm install --no-save --no-package-lock 'apify-client@^2.26.1'
node examples/node/quickstart.mjs search
node examples/node/quickstart.mjs product
node examples/node/quickstart.mjs reviews
```

Both scripts read [examples/inputs.json](examples/inputs.json) and print up to 100 rows as JSON Lines. Edit the keyword, marketplace, or ASINs there. Add `--print-input` to check the request offline. Running without that flag starts a billable Actor run. The `reviews` command needs access to the individual review Actor; use `product` and inspect `topReviews` for the public preview.

## Import an n8n workflow

1. In n8n, choose **Import from File** and select a template below. Both import inactive.
2. Create an n8n **Bearer Auth** credential for Apify. Select it on **Start Actor**, **Get Run Status**, and **Read Dataset**.
3. Configure the inputs and destination below. A manual test can start a billable run and write to the destination. The templates read the first 100 rows of each successful run.
4. Activate when ready. Schedules use UTC. Run one execution at a time. n8n saves workflow history for these comparisons only after successful active executions. A manual test will not establish a saved baseline or deduplication history.

### Price and stock alerts in Slack and Sheets

Import [Amazon Price and Stock Alerts](workflows/n8n/amazon-price-stock-alert-slack-sheets.json). It runs daily at 08:00 UTC. In **Start Actor**, replace `asins` with your product IDs, or use `keywords` for a search. Keep `scrapeProductDetails` on for availability. Keep the marketplace and delivery location consistent. Import a fresh copy for a different delivery location so old prices are not compared with new ones.

Create a Google Sheet with a tab named `Observations`. Paste these headers into A1, then select the spreadsheet and Google Sheets credential in **Append Observations to Google Sheets**:

```text
observed_at	marketplace	asin	currency	price	previous_price	in_stock	previous_in_stock	signal	product_url
```

Select a Slack OAuth2 credential and channel ID in **Post Price and Stock Alert to Slack**. Give the Slack app permission to post there. The first observation sets a baseline. Later polls append observations and send a Slack digest for lower prices in the same currency and condition, or an observed change in stock. Missing data does not count as a change. Comparisons expire after 30 days without a usable value; if delivery fails after the sheet append, a retry can append another observation.

### Review signals in Notion or a CRM

Import [Amazon Review Intelligence](workflows/n8n/amazon-review-intelligence-notion.json). It runs daily at 09:00 UTC. In **Choose Review Source**, set the ASINs and marketplace under `preview`. If your account has access to the individual review Actor, set `source` to `reviews` and edit that input instead.

The workflow keeps reviews rated two stars or less and reviews marked as verified purchases. It sends the rating, verification status, excerpt, and source link. It omits reviewer profile fields. The first run can include older reviews from the visible sample. It remembers delivered review keys for 30 days, so a long gap or a partial delivery failure can produce repeats.

- **Notion:** Keep `destination` set to `notion`. Share your Notion data source with an integration that can insert pages. In **Create Notion Page**, select the integration's Bearer Auth credential and replace the data source ID in the JSON body. Create these properties: `Review Key` (title), `Rating` (number), `Low Rating` (checkbox), `Source` (URL), and `ASIN`, `Marketplace`, `Verification`, `Review Date`, `Review Title`, and `Excerpt` (text).
- **CRM:** Set `destination` to `crm`. In **Send Review to CRM Webhook**, replace the sample URL with your HTTPS receiver and set its Header Auth credential. Use `review_key` as the receiver's upsert key.

## Connect MCP and install the skill

1. Merge [mcp/apify-mcp-config.json](mcp/apify-mcp-config.json) into a client that supports remote HTTP MCP and Apify OAuth. For Claude Code, merge it into the project's `.mcp.json` and connect with `/mcp`. For Cursor, use the project's `.cursor/mcp.json` and connect from its MCP settings. See the [Apify MCP setup guide](https://docs.apify.com/platform/integrations/mcp).
2. Copy the [amazon-ecommerce skill](skills/amazon-ecommerce/SKILL.md) folder into `.claude/skills/` for Claude Code or `.cursor/skills/` for Cursor. In another agent, provide the skill file as project instructions.
3. Try asking: “Find up to ten Amazon UK results for wireless earbuds. Give me the ASINs and source URLs. Note any missing prices.” Fetch the Actor schema and confirm the run limit first.

The MCP config lists the public Actors. If you have access to `deepmine/amazon-reviews-scraper`, add it to the server URL's comma-separated `tools` list.

## Verify locally

```sh
python3 -m unittest discover -s tests
node --test tests/workflows.test.mjs
node scripts/build-workflows.mjs --check
```

The tests are offline and use the checked-in input contracts by default. To compare against local Actor schemas, set `AMAZON_SCHEMA_MAP` to a JSON file mapping unqualified Actor slugs to schema file paths. Paths can be relative to the map file. The test suite compares the local fields, defaults, and constraints and validates the payloads against the local files.

To repeat the offline import check with the n8n 2.50.6 Docker image already installed, run this from the repository root. It imports both files into a disposable container with networking disabled.

```sh
docker run --rm --pull never --network none -v "$PWD/workflows/n8n:/imports:ro" -e N8N_DIAGNOSTICS_ENABLED=false n8nio/n8n:2.50.6 import:workflow --separate --input=/imports
```

Code is [MIT licensed](LICENSE).
