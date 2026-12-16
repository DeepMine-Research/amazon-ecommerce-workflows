# Migrate from Axesso Amazon Scrapers

Use a saved JSON input from [Axesso Product Details](https://apify.com/axesso_data/amazon-product-details-scraper) or [Axesso Reviews](https://apify.com/axesso_data/amazon-reviews-scraper). Convert the product URL list to [Amazon Scraper](https://apify.com/deepmine/amazon-scraper) to get product rows, or to [Amazon Seller Contacts Scraper](https://apify.com/deepmine/amazon-seller-contacts-scraper) to find third-party sellers for those products.

```sh
python3 migrations/convert_input.py axesso-product migrations/examples/axesso-products.json
node migrations/convert-input.mjs axesso-sellers migrations/examples/axesso-products.json
node migrations/convert-input.mjs axesso-reviews migrations/examples/axesso-reviews.json
```

The commands read a file or `-` for standard input. They print `runs` and `warnings` without contacting Apify. Submit each run's `input` object to its listed Actor when ready.

| Use case | Source | Converted input |
| --- | --- | --- |
| Product details | `urls` array of Amazon product links | `categoryOrProductUrls` as URL objects, with `maxOffers` set to 0 |
| Third-party seller lookup | Reuse the product export's `urls` array | `startUrls` as URL objects, with `maxSellersPerInput` set to 10 and `maxFeedbackPerSeller` set to 0 |
| Product reviews | `input` array of objects with `asin` and `domainCode` | One Amazon Scraper run per marketplace, using `asins` and `domain`, with `maxOffers` set to 0 |

The reviews converter groups ASINs by marketplace and reads the reviews shown on each product page from `topReviews`. Sort, star filter, `maxPages`, and format settings have no direct match, so the converter warns and you filter `topReviews` after the run. It accepts the exported values `all_reviews`, `current_format`, and `all_contents`. Other reviewer, format, or media filters require manual review and stop conversion.

Compare a sample on your existing marketplace and child ASINs before switching. Amazon may show few or no reviews to signed-out visitors. Seller results cover third-party sellers, and available contact details vary by marketplace.

[Back to the workflows](../README.md).
