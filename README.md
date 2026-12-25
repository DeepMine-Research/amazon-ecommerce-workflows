# Amazon Ecommerce Workflows

## Switch from Junglee in 10 seconds

**From $0.19/1K Amazon products, all-in, $0 start, no login. 15x cheaper than the most used Amazon product scraper on Apify.** Across the four jobs below the gap is 6x to 17x. For the first row, change one Actor ID and keep your input:

```diff
- run = client.actor("junglee/Amazon-crawler").call(run_input=run_input)
+ run = client.actor("deepmine/amazon-scraper").call(run_input=run_input)
```

<!-- price-sync: ignore -->
| Job | You use today | Preternix Actor | Starter | Business | Cheaper |
| --- | --- | --- | ---: | ---: | ---: |
| Products | `junglee/Amazon-crawler` | [`deepmine/amazon-scraper`](https://apify.com/deepmine/amazon-scraper) | $4.00 to **$0.25** | $3.00 to **$0.19** | **15x** |
| Search results, organic | `santamaria-automations/amazon-search-scraper` | [`deepmine/amazon-search-scraper`](https://apify.com/deepmine/amazon-search-scraper) | $1.80 to **$0.24** | $1.50 to **$0.18** | **7x** |
| Best Sellers lists | `junglee/amazon-bestsellers` | [`deepmine/amazon-best-sellers-scraper`](https://apify.com/deepmine/amazon-best-sellers-scraper) | $5.00 to **$0.24** | $3.20 to **$0.18** | **17x** |
| Seller contacts | `memo23/amazon-sellers-scraper` | [`deepmine/amazon-seller-contacts-scraper`](https://apify.com/deepmine/amazon-seller-contacts-scraper) | $4.00 to **$0.59** | $3.20 to **$0.39** | **6x** |

USD per 1,000 results, Apify Store list prices checked December 24, 2026. "Cheaper" is the smallest gap over the Free, Starter, Scale and Business plans, rounded down. Start fees and add-ons of the other Actors are left out. [Amazon Search Scraper](https://apify.com/deepmine/amazon-search-scraper) adds $0.79 per 1,000 products on every plan, only when you turn on sponsored results.

**Input mapping, first row:** `categoryOrProductUrls`, `maxItemsPerStartUrl`, `scrapeProductDetails`, `maxOffers` and `scrapeSellers` keep their names. Seller offers, seller details and a delivery ZIP are in the price. Not offered: full review lists.

What you pay on each plan, with a $0 start fee:

| Preternix price per 1,000 | Free | Starter | Scale | Business |
| --- | ---: | ---: | ---: | ---: |
| `deepmine/amazon-scraper` (Amazon products) | $0.25 | $0.25 | $0.22 | $0.19 |
| `deepmine/amazon-search-scraper` (search results) | $0.24 | $0.24 | $0.22 | $0.18 |
| `deepmine/amazon-best-sellers-scraper` (products) | $0.24 | $0.24 | $0.21 | $0.18 |
| `deepmine/amazon-seller-contacts-scraper` (sellers) | $0.59 | $0.59 | $0.49 | $0.39 |

You need an Apify account and token to run the Actors. The other rows can use different field names, so check the [Junglee guide](migrations/from-junglee.md) before you switch them.

**Ready to import:** [n8n](https://github.com/Preternix/apify-n8n-templates/blob/main/drop-in/n8n/amazon.json), [Make](https://github.com/Preternix/apify-n8n-templates/blob/main/drop-in/make/amazon.json) and [MCP](https://github.com/Preternix/apify-n8n-templates/blob/main/drop-in/mcp/amazon.json) files for this job, the [switch guide](https://preternix.com/switch/amazon/) on [preternix.com](https://preternix.com), or [all templates](https://preternix.com/templates/).

Find Amazon products, watch prices and stock, and send review signals to your team. This kit includes Python and Node.js quickstarts, two n8n workflows, offline migration converters, and setup for AI assistants.

- [Choose an Actor](#choose-an-actor)
- [Run a quickstart](#run-a-quickstart)
- [Migrate from Junglee](migrations/from-junglee.md) or [Axesso](migrations/from-axesso.md)
- [Import an n8n workflow](#import-an-n8n-workflow)
- [Connect MCP and install the skill](#connect-mcp-and-install-the-skill)

> **Running 100k+ rows a month?** Email enterprise@preternix.com for a free 1,000-row side-by-side test and a Business plan cost projection.

### Switch from Curious Coder in 10 seconds

Change the Actor ID the same way. The last column says what happens to a saved input.

<!-- price-sync: ignore -->
| Job | You use today | Change to | Starter | Business | Cheaper | Your input |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Products by ASIN | `junglee/amazon-asins-scraper` | `deepmine/amazon-asin-scraper` | $4.00 to **$0.24** | $3.00 to **$0.19** | **15x** | `asins` and `amazonDomain` keep their names |
| Amazon products | `curious_coder/amazon-scraper` | `deepmine/amazon-scraper` | $0.75 to **$0.25** | $0.75 to **$0.19** | **3x** | Paste links into `categoryOrProductUrls` |

USD per 1,000 results, Apify Store list prices checked December 24, 2026. "Cheaper" is the smallest gap over the Free, Starter, Scale and Business plans, rounded down. Start fees and add-ons of the other Actors are left out. Compare a small run with the columns your code reads before you move a schedule.

## Copy-paste quickstart

<!-- price-sync: actor=deepmine/amazon-scraper -->
**Price, checked December 24, 2026:** [Amazon Scraper](https://apify.com/deepmine/amazon-scraper) costs $0.25 on Free and $0.19 on Business per 1,000 products, with no start fee.

Each snippet runs it by its permanent Actor ID, `GsN8igy4o34xIpKM8`, which stays the same even if the Actor is renamed. `maxTotalChargeUsd` stops the run at $0.05, well above what this small test costs.

Copy your `APIFY_TOKEN` from the [Apify integrations settings](https://console.apify.com/settings/integrations) first.

**Python** (`pip install "apify-client>=2.5"`)

```python
import os
from decimal import Decimal

from apify_client import ApifyClient

client = ApifyClient(os.environ["APIFY_TOKEN"])
run = client.actor("GsN8igy4o34xIpKM8").call(  # Amazon Scraper
    run_input={
        "keywords": ["insulated water bottle"],
        "maxItemsPerStartUrl": 10,
    },
    max_total_charge_usd=Decimal("0.05"),
)
if not isinstance(run, dict):  # apify-client 3 returns an object
    run = {"defaultDatasetId": run.default_dataset_id}
for item in client.dataset(run["defaultDatasetId"]).iterate_items():
    print(item)
```

**Node.js or TypeScript** (`npm install apify-client`, save as `quickstart.mjs` or `quickstart.mts`)

```typescript
import { ApifyClient } from 'apify-client';

const client = new ApifyClient({ token: process.env.APIFY_TOKEN });
const run = await client.actor('GsN8igy4o34xIpKM8').call( // Amazon Scraper
  {
    keywords: ['insulated water bottle'],
    maxItemsPerStartUrl: 10,
  },
  { maxTotalChargeUsd: 0.05 },
);
const { items } = await client.dataset(run.defaultDatasetId).listItems();
console.log(items);
```

**cURL** (waits for the run, then prints the dataset as JSON)

```bash
curl -sS -X POST "https://api.apify.com/v2/acts/GsN8igy4o34xIpKM8/run-sync-get-dataset-items?maxTotalChargeUsd=0.05" \
  -H "Authorization: Bearer $APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"keywords":["insulated water bottle"],"maxItemsPerStartUrl":10}'
```

**n8n** (copy the block, click the canvas, press Ctrl+V)

```json
{
  "nodes": [
    {
      "parameters": {
        "method": "POST",
        "url": "https://api.apify.com/v2/acts/GsN8igy4o34xIpKM8/run-sync-get-dataset-items?maxTotalChargeUsd=0.05",
        "authentication": "genericCredentialType",
        "genericAuthType": "httpBearerAuth",
        "sendBody": true,
        "specifyBody": "json",
        "jsonBody": "{\"keywords\":[\"insulated water bottle\"],\"maxItemsPerStartUrl\":10}",
        "options": {
          "timeout": 310000
        }
      },
      "id": "5406bd3f-8637-5a7d-95cd-51c699a587df",
      "name": "Amazon Scraper",
      "type": "n8n-nodes-base.httpRequest",
      "typeVersion": 4.2,
      "position": [
        0,
        0
      ]
    }
  ],
  "connections": {}
}
```

Open the node and create a **Bearer Auth** credential with your Apify token. Every result row becomes one n8n item.

**Make** (add the **HTTP** app, module **Make a request**)

| Setting | Value |
| --- | --- |
| URL | `https://api.apify.com/v2/acts/GsN8igy4o34xIpKM8/run-sync-get-dataset-items?maxTotalChargeUsd=0.05` |
| Method | `POST` |
| Header | Name `Authorization`, value `Bearer YOUR_APIFY_TOKEN` |
| Body type | `Raw`, content type `JSON (application/json)` |
| Request content | `{"keywords":["insulated water bottle"],"maxItemsPerStartUrl":10}` |
| Parse response | `Yes` |
| Timeout | `300` |

Add an **Iterator** on `Data` to get one bundle per row. The n8n node and the Make module wait up to 5 minutes. For longer runs, start the run with `/runs` and read its dataset when it has finished.

**Claude, Cursor and other MCP clients** (sign in to Apify when asked)

```json
{
  "mcpServers": {
    "apify-amazon-scraper": {
      "type": "http",
      "url": "https://mcp.apify.com/?tools=call-actor,deepmine/amazon-scraper"
    }
  }
}
```

`call-actor` is the tool that accepts a spend cap, so ask your assistant to cap the run at $0.05.

Ready inputs in [examples/presets](examples/presets), each checked against the Actor's input schema on December 24, 2026:

- [`quickstart.json`](examples/presets/quickstart.json): the input above, 10 products for one keyword.
- [`best-sellers-electronics.json`](examples/presets/best-sellers-electronics.json): the top 20 of the Electronics Best Sellers list with prices and rank.
- [`uk-price-watch.json`](examples/presets/uk-price-watch.json): 20 standing desks on amazon.co.uk with up to 3 seller offers each.

The same ID is on the Actor's **API** tab in Apify Console. The name `deepmine/amazon-scraper` works too (`deepmine~amazon-scraper` in REST URLs).

## Choose an Actor

| Apify Store listing | Actor slug | Use it for | Starting inputs |
| --- | --- | --- | --- |
| [Amazon Scraper](https://apify.com/deepmine/amazon-scraper) | `deepmine/amazon-scraper` | Search, product, and ranked-list pages: prices, availability, offers, review previews, and Best Sellers rank | `categoryOrProductUrls`, `keywords`, or `asins` |
| [Amazon Search Scraper](https://apify.com/deepmine/amazon-search-scraper) | `deepmine/amazon-search-scraper` | Keyword results, prices shown on result cards, and rank | `keywords` or `searchUrls` |
| [Amazon Best Sellers Scraper](https://apify.com/deepmine/amazon-best-sellers-scraper) | `deepmine/amazon-best-sellers-scraper` | Best Sellers and related charts with optional product details | `categoryUrls` |
| [Amazon Seller Contacts Scraper](https://apify.com/deepmine/amazon-seller-contacts-scraper) | `deepmine/amazon-seller-contacts-scraper` | Third-party seller profiles and the products they sell | `startUrls`, `sellerIds`, or `asins` |

For reviews, Amazon Scraper returns the reviews visible on each product page in `topReviews`. Amazon may show a short preview or no reviews to signed-out visitors, including when ratings are visible.

## Run a quickstart

Use Python 3.10+ or Node.js 20+. Install the [Apify client](https://docs.apify.com/platform/integrations/programming) for your language. Create an [Apify API token](https://console.apify.com/settings/integrations) and set `APIFY_TOKEN` in your environment. In Bash, `read -rs APIFY_TOKEN` lets you paste the token without echoing it. Then run `export APIFY_TOKEN`.

[Python quickstart](examples/python/quickstart.py):

```sh
python3 -m pip install 'apify-client>=2.5,<4'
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

Both scripts read [examples/inputs.json](examples/inputs.json) and print up to 100 rows as JSON Lines. Edit the keyword, marketplace, or ASINs there. Add `--print-input` to check the request offline. Running without that flag starts a billable Actor run. The `reviews` command runs the ASIN Actor on a UK product so you can inspect `topReviews`.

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

Import [Amazon Review Intelligence](workflows/n8n/amazon-review-intelligence-notion.json). It runs daily at 09:00 UTC. In **Choose Review Source**, set the ASINs and marketplace under `preview`.

The workflow keeps reviews rated two stars or less and reviews marked as verified purchases. It sends the rating, verification status, excerpt, and source link. It omits reviewer profile fields. The first run can include older reviews from the visible sample. It remembers delivered review keys for 30 days, so a long gap or a partial delivery failure can produce repeats.

- **Notion:** Keep `destination` set to `notion`. Share your Notion data source with an integration that can insert pages. In **Create Notion Page**, select the integration's Bearer Auth credential and replace the data source ID in the JSON body. Create these properties: `Review Key` (title), `Rating` (number), `Low Rating` (checkbox), `Source` (URL), and `ASIN`, `Marketplace`, `Verification`, `Review Date`, `Review Title`, and `Excerpt` (text).
- **CRM:** Set `destination` to `crm`. In **Send Review to CRM Webhook**, replace the sample URL with your HTTPS receiver and set its Header Auth credential. Use `review_key` as the receiver's upsert key.

## Connect MCP and install the skill

1. Merge [mcp/apify-mcp-config.json](mcp/apify-mcp-config.json) into a client that supports remote HTTP MCP and Apify OAuth. For Claude Code, merge it into the project's `.mcp.json` and connect with `/mcp`. For Cursor, use the project's `.cursor/mcp.json` and connect from its MCP settings. See the [Apify MCP setup guide](https://docs.apify.com/platform/integrations/mcp).
2. Copy the [amazon-ecommerce skill](skills/amazon-ecommerce/SKILL.md) folder into `.claude/skills/` for Claude Code or `.cursor/skills/` for Cursor. In another agent, provide the skill file as project instructions.
3. Try asking: “Find up to ten Amazon UK results for wireless earbuds. Give me the ASINs and source URLs. Note any missing prices.” Fetch the Actor schema and confirm the run limit first.

The MCP config lists every Actor in the table above. For reviews, ask the agent to read `topReviews` from Amazon Scraper.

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
