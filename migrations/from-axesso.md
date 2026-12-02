# Migrate from Axesso Amazon Scrapers

Use a saved JSON input from [Axesso Product Details](https://apify.com/axesso_data/amazon-product-details-scraper) or [Axesso Reviews](https://apify.com/axesso_data/amazon-reviews-scraper). Convert the product URL list to [Amazon ASIN Scraper](https://apify.com/deepmine/amazon-asin-scraper) to get product rows, or to [Amazon Seller Contacts Scraper](https://apify.com/deepmine/amazon-seller-contacts-scraper) to find third-party sellers for those products.

```sh
python3 migrations/convert_input.py axesso-product migrations/examples/axesso-products.json
node migrations/convert-input.mjs axesso-sellers migrations/examples/axesso-products.json
node migrations/convert-input.mjs axesso-reviews migrations/examples/axesso-reviews.json
```

The commands read a file or `-` for standard input. They print `runs` and `warnings` without contacting Apify. Submit each run's `input` object to its listed Actor when ready.

| Use case | Source | Converted input |
| --- | --- | --- |
| Product details | `urls` array of Amazon product links | `productUrls` as URL objects, with `maxOffers` set to 0 |
| Third-party seller lookup | Reuse the product export's `urls` array | `startUrls` as URL objects, with `maxSellersPerInput` set to 10 and `maxFeedbackPerSeller` set to 0 |
| Product reviews | `input` array of objects with `asin` and `domainCode` | One proposed run per distinct converted request, using `asins`, `country`, `sortBy`, and `filterByStar` |

The reviews converter maps `all_stars` to `all` and keeps supported star filters such as `one_star`. It keeps `helpful` and `recent` sort selection. It uses a starter cap of 20 reviews per run; `maxPages` has no direct match. It accepts the exported values `all_reviews`, `current_format`, and `all_contents`. Check variant coverage because the target has no matching format setting. Other reviewer, format, or media filters require manual review and stop conversion.

Review runs require access to `deepmine/amazon-reviews-scraper`. The public ASIN Actor exposes `topReviews` previews as an alternative. Compare a sample on your existing marketplace and child ASINs before switching. A preview may show few or no reviews. Seller results cover third-party sellers, and available contact details vary by marketplace.

[Back to the workflows](../README.md).
