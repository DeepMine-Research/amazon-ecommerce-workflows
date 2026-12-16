---
name: amazon-ecommerce
description: Use DeepMine Amazon Actors through Apify MCP for product discovery, price and stock research, category ranks, seller research, and product reviews.
---

# Amazon ecommerce research

Use the Apify MCP connection in [the repository setup guide](https://github.com/DeepMine-Research/amazon-ecommerce-workflows#connect-mcp-and-install-the-skill). Ask which Amazon marketplace and delivery location to use when that changes the result. Use a small sample first and agree on an upper limit before starting a billable run.

| Goal | Actor | Starting inputs |
| --- | --- | --- |
| Discover products or check search rank | `deepmine/amazon-search-scraper` | `keywords` or `searchUrls`, then `maxItemsPerQuery` |
| Look up current price and stock | `deepmine/amazon-scraper` | `asins` or `categoryOrProductUrls`; set `maxOffers` to 0 if you only need the featured offer |
| Start from search and collect full details in one run | `deepmine/amazon-scraper` | `categoryOrProductUrls` or `keywords`, plus `scrapeProductDetails` |
| Research bestseller lists | `deepmine/amazon-best-sellers-scraper` | `categoryUrls`, `maxItemsPerStartUrl` |
| Track a list's ranks | `deepmine/amazon-scraper` | Best Sellers list URLs in `categoryOrProductUrls`, `maxItemsPerStartUrl`, `scrapeProductDetails: false`; read `position` |
| Find third-party sellers | `deepmine/amazon-seller-contacts-scraper` | `startUrls` or `sellerIds`, then `maxSellersPerInput` |
| Inspect review signals | `deepmine/amazon-scraper` | `asins` and `domain`, or `categoryOrProductUrls`; set `maxOffers` to 0 and read `topReviews` |

1. Fetch the selected Actor's input schema before calling it. The review Actor requires separate access.
2. Read the run's dataset after success. Keep product or review URLs as citations and report the marketplace.
3. Compare prices in the same currency, delivery location, and offer conditions. Treat an absent price or stock value as unknown. Recheck candidate ASINs on product pages before drawing price conclusions from search cards.
4. For reviews, distinguish individual ratings from the product's average. Only label a review verified when Amazon marked it. Signed-out pages may show only a sample or no written reviews. Avoid forwarding reviewer profiles.
5. For repeated checks, match by marketplace and ASIN (and by `reviewKey` for reviews). Record the observation time. Ask before sending results to another service.
