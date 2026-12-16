"""Convert a saved Amazon Actor input. Prints a run plan and makes no requests."""

import argparse
import json
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

HERE = Path(__file__).resolve().parent
PROFILES = json.loads((HERE / "profiles.json").read_text(encoding="utf-8"))
CONTRACTS = json.loads((HERE.parent / "schemas/actor-input-contracts.json").read_text(encoding="utf-8"))
ASIN = r"[A-Za-z0-9]{10}"
HOST = r"(?:(?:www|smile|m)\.)?amazon\.[a-z.]{2,8}"
PRODUCT = rf"/(?:dp|gp/product|gp/aw/d)/{ASIN}(?:/|$)"
REVIEW_COUNTRIES = {"com": "US", "co.uk": "GB", "de": "DE", "ca": "CA", "fr": "FR",
                    "es": "ES", "it": "IT", "co.jp": "JP", "com.au": "AU"}
STARS = ("all_stars", "five_star", "four_star", "three_star", "two_star", "one_star", "positive", "critical")
TYPES = {"array": list, "boolean": bool, "integer": int, "string": str, "object": dict}


def ensure(condition, message):
    if not condition:
        raise ValueError(message)


def keys(value, allowed):
    ensure(type(value) is dict, "Expected a JSON object")
    extra = set(value) - set(allowed)
    ensure(not extra, "Unsupported input fields: " + ", ".join(sorted(extra)))


def validate(actor, data, contract=None):
    fields = (CONTRACTS[actor.split("/")[1]] if contract is None else contract)["properties"]
    keys(data, fields)
    for key, value in data.items():
        spec = fields[key]
        ensure(type(value) is TYPES[spec["type"]], f"{key}: expected {spec['type']}")
        ensure("enum" not in spec or value in spec["enum"], f"{key}: unsupported value")
        ensure("pattern" not in spec or re.fullmatch(spec["pattern"], value), f"{key}: invalid format")
        ensure("minimum" not in spec or value >= spec["minimum"], f"{key}: below minimum")
        ensure("maximum" not in spec or value <= spec["maximum"], f"{key}: above maximum")


def strings(value, field, pattern=None):
    ensure(type(value) is list and all(
        type(item) is str and item.strip() and (not pattern or re.fullmatch(pattern, item))
        for item in value
    ), f"{field}: expected a list of valid strings")


def urls(value, kind, allow_objects):
    ensure(type(value) is list, "Expected a list of Amazon URLs")
    out = []
    for entry in value:
        url = entry.get("url") if allow_objects and type(entry) is dict and set(entry) == {"url"} else entry
        ensure(type(url) is str and not re.search(r"[\s\\]", url), "Expected a plain Amazon URL")
        ensure(re.match(r"^https?://[^/?#]+", url), "Expected an HTTP(S) Amazon URL")
        parsed = urlsplit(url)
        ensure(re.fullmatch(HOST, parsed.netloc, re.I), "Expected an HTTP(S) Amazon URL")
        if kind == "product":
            ensure(re.search(PRODUCT, parsed.path, re.I), "Expected an Amazon product URL")
        if kind == "search":
            is_search = parsed.path.rstrip("/") == "/s" and parse_qs(parsed.query).get("k")
            is_category = parsed.path.rstrip("/") == "/b" and parse_qs(parsed.query).get("node")
            ensure(is_search or is_category, "Expected an Amazon keyword search or category URL")
        out.append(url)
    return list(dict.fromkeys(out))


def junglee(mode, profile, source, warnings):
    rename = profile.get("rename", {})
    neutral = profile.get("allowOnly", {})
    keys(source, [*profile["copy"], *profile["ignored"], *rename, *neutral, "categoryOrProductUrls"])
    for key, expected in neutral.items():
        if key in source:
            ensure(type(source[key]) is type(expected) and source[key] == expected,
                   f"{key}: use junglee-product to preserve this setting")
    for key in profile["ignored"]:
        if key in source:
            warnings.append(f"{key} is not carried over.")
    data = {rename.get(key, key): source[key] for key in (*profile["copy"], *rename) if key in source}
    for field in ("keywords", "asins"):
        if field in data:
            strings(data[field], field, ASIN if field == "asins" else None)
    search = mode == "junglee-search"
    links = urls(source.get("categoryOrProductUrls", []), "search" if search else None, True)
    if links:
        data["searchUrls" if search else "categoryOrProductUrls"] = links if search else [{"url": u} for u in links]
    ensure(links or data.get("keywords") or data.get("asins"), "Supply at least one Amazon input")
    return [data]


def axesso_reviews(source, warnings):
    keys(source, ["input"])
    rows = source.get("input")
    ensure(type(rows) is list and rows, "Supply a nonempty Axesso review input list")
    groups = {}
    for row in rows:
        keys(row, ["asin", "domainCode", "sortBy", "maxPages", "filterByStar", "reviewerType", "formatType", "mediaType"])
        asin, domain = row.get("asin"), row.get("domainCode")
        ensure(type(asin) is str and re.fullmatch(ASIN, asin), "asin: expected a 10-character ASIN")
        ensure(type(domain) is str and domain in REVIEW_COUNTRIES, "domainCode: unsupported review marketplace")
        ensure(row.get("sortBy", "helpful") in ("helpful", "recent"), "sortBy: unsupported value")
        ensure(row.get("filterByStar", "all_stars") in STARS, "filterByStar: unsupported value")
        ensure(row.get("reviewerType", "all_reviews") == "all_reviews", "reviewerType: unsupported filter")
        ensure(row.get("formatType", "current_format") == "current_format", "formatType: unsupported filter")
        ensure(row.get("mediaType", "all_contents") == "all_contents", "mediaType: unsupported filter")
        ensure("maxPages" not in row or (type(row["maxPages"]) is int and row["maxPages"] >= 1),
               "maxPages: expected a positive integer")
        asins = groups.setdefault(domain, [])
        if asin.upper() not in asins:
            asins.append(asin.upper())
    warnings.append("Reviews come from the preview on each product page (topReviews). "
                    "Amazon may show a short sample or none to signed-out visitors.")
    if any(key in row for row in rows for key in ("sortBy", "filterByStar", "maxPages", "formatType")):
        warnings.append("sortBy, filterByStar, maxPages, and formatType have no equivalent. "
                        "Filter topReviews after the run.")
    return [{"asins": asins, "domain": "www.amazon." + domain, "maxOffers": 0} for domain, asins in groups.items()]


def convert(mode, source):
    ensure(mode in PROFILES, "Unknown migration profile")
    profile = PROFILES[mode]
    actor, warnings = profile["actor"], []
    if mode.startswith("junglee-"):
        inputs = junglee(mode, profile, source, warnings)
    elif mode == "axesso-reviews":
        inputs = axesso_reviews(source, warnings)
    else:
        keys(source, ["urls"])
        links = urls(source.get("urls"), "product", False)
        ensure(links, "Supply at least one Amazon product URL")
        objects = [{"url": url} for url in links]
        if mode == "axesso-sellers":
            inputs = [{"startUrls": objects, "maxSellersPerInput": 10, "maxFeedbackPerSeller": 0}]
        else:
            inputs = [{"categoryOrProductUrls": objects, "maxOffers": 0}]
    for data in inputs:
        validate(actor, data)
    return {"runs": [{"actor": actor, "input": data} for data in inputs], "warnings": warnings}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("profile", choices=PROFILES)
    parser.add_argument("file", help="Saved JSON input path, or - to read standard input")
    args = parser.parse_args()
    try:
        raw = sys.stdin.read() if args.file == "-" else Path(args.file).read_text(encoding="utf-8")
        print(json.dumps(convert(args.profile, json.loads(raw)), ensure_ascii=False, indent=2))
    except (OSError, ValueError) as exc:
        parser.exit(2, f"Conversion failed: {exc}\n")


if __name__ == "__main__":
    main()
