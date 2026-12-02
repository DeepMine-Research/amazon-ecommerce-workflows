# Migrate from Junglee Amazon Crawler

Start with a saved JSON input from [Junglee's Amazon Crawler](https://apify.com/junglee/Amazon-crawler). Use `junglee-product` with [Amazon Scraper](https://apify.com/deepmine/amazon-scraper) to keep product pages, ranked lists, and full details. Choose `junglee-search` with [Amazon Search Scraper](https://apify.com/deepmine/amazon-search-scraper) when you only need search cards.

```sh
python3 migrations/convert_input.py junglee-product migrations/examples/junglee.json
node migrations/convert-input.mjs junglee-search migrations/examples/junglee.json
```

Both commands read a file or `-` for standard input. They print JSON with a `runs` array and `warnings`. Use each run's `actor` and pass just its `input` object to Apify. The converters never start a run.

| Junglee field | Amazon Scraper | Amazon Search Scraper |
| --- | --- | --- |
| `categoryOrProductUrls` | Amazon URL objects in `categoryOrProductUrls` | Search or category URLs as strings in `searchUrls`; keeps URL filters |
| `maxItemsPerStartUrl` | Same field | `maxItemsPerQuery` |
| `maxSearchPagesPerStartUrl` | Not carried over | `maxPagesPerQuery` |
| `scrapeProductDetails`, `maxOffers`, `scrapeSellers` | Preserved when present | Use the product route if details, offers, or seller profiles are enabled |
| `domain`, `zipCode`, `countryCode` | Preserved when present | Preserved when present |

The search converter accepts keyword search URLs with `k` and category URLs with `node`. Use the product route for other Amazon URLs or ASINs. The converter rejects unknown options rather than dropping them. When supplied, language, proxy country, and CAPTCHA settings are listed in the warnings and left out of the new request.

Compare a small sample at the same delivery location before switching. Search card prices can be missing; check product pages for price and stock. Review any transformations that depended on Junglee's nested price fields: the Amazon Scraper includes `priceValue` and `currency` alongside the displayed `price`.

[Back to the workflows](../README.md).
