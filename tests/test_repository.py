import json
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from migrations.convert_input import CONTRACTS, PROFILES, validate

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_KEYS = frozenset("""
    type enum default minimum maximum exclusiveMinimum exclusiveMaximum pattern items
    minItems maxItems uniqueItems minLength maxLength required properties additionalProperties
    anyOf oneOf allOf format const multipleOf minProperties maxProperties not if then else
""".split())
REVIEW = "amazon-reviews-scraper"
PRODUCT = "amazon-asin-scraper"
SEARCH = "amazon-search-scraper"
SELLERS = "amazon-seller-contacts-scraper"
CORE = "amazon-scraper"


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate JSON key: {key}")
        result[key] = value
    return result


def invalid_constant(value):
    raise ValueError(f"Invalid JSON constant: {value}")


def strict_json(text):
    return json.loads(text, object_pairs_hook=unique_object, parse_constant=invalid_constant)


def read_json(path):
    return strict_json(path.read_text(encoding="utf-8"))


def repo_files(extension):
    for directory, dirs, files in os.walk(ROOT):
        dirs[:] = sorted(d for d in dirs if d not in {".git", ".venv", "__pycache__", "node_modules"})
        yield from (Path(directory) / f for f in sorted(files) if f.endswith(extension))


def project_schema(schema):
    result = {key: value for key, value in schema.items() if key in SCHEMA_KEYS}
    if "properties" in result:
        result["properties"] = {name: project_schema(spec) for name, spec in result["properties"].items()}
    if isinstance(result.get("items"), dict):
        result["items"] = project_schema(result["items"])
    return result


def run(*command, source=None):
    env = {key: value for key, value in os.environ.items() if key != "APIFY_TOKEN"}
    return subprocess.run(command, input=source, text=True, capture_output=True, cwd=ROOT, env=env, timeout=15)


class RepositoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.schemas = CONTRACTS
        cls.source_schemas = {}
        if path := os.environ.get("AMAZON_SCHEMA_MAP"):
            base = Path(path).resolve()
            schema_paths = read_json(base)
            if set(schema_paths) != set(CONTRACTS):
                raise ValueError("AMAZON_SCHEMA_MAP must list every Actor in the checked-in contracts")
            cls.schemas = {}
            for slug, file in schema_paths.items():
                schema_path = base.parent / file
                cls.schemas[slug] = read_json(schema_path)
                cls.source_schemas[slug] = schema_path

    def check_request(self, request):
        self.assertEqual(set(request), {"actor", "input"})
        actor = request["actor"]
        self.assertTrue(actor.startswith("deepmine/"))
        slug = actor.split("/")[1]
        schema = self.schemas[slug]
        data = request["input"]
        validate(actor, data, schema)
        self.assertTrue(set(schema.get("required", ())) <= data.keys())
        for field, value in data.items():
            if field in {"categoryOrProductUrls", "productUrls", "startUrls"}:
                self.assertTrue(value)
                for entry in value:
                    self.assertEqual(set(entry), {"url"})
                    self.assertRegex(entry["url"], r"^https?://\S+$")
            if field in {"asins", "keywords", "searchUrls", "sellerIds"}:
                self.assertTrue(all(type(v) is str and v.strip() for v in value))

    def test_json_and_local_schema_contracts(self):
        files = list(repo_files(".json"))
        self.assertGreaterEqual(len(files), 8)
        for path in files:
            with self.subTest(path=path.relative_to(ROOT)):
                read_json(path)
        for slug, schema in self.schemas.items():
            with self.subTest(slug=slug):
                self.assertEqual(CONTRACTS[slug], project_schema(schema))
                if slug in self.source_schemas:
                    metadata = self.source_schemas[slug].with_name("actor.json")
                    if metadata.is_file():
                        self.assertEqual(read_json(metadata)["name"], slug)

    def test_markdown_and_actor_links(self):
        repo = "https://github.com/DeepMine-Research/amazon-ecommerce-workflows"
        public_slugs = set(CONTRACTS) - {REVIEW}
        readme = (ROOT / "README.md").read_text()
        listed = set(re.findall(r"https://apify\.com/deepmine/([a-z-]+)\)", readme))
        self.assertEqual(listed, public_slugs)
        for path in repo_files(".md"):
            with self.subTest(path=path.relative_to(ROOT)):
                content = path.read_text(encoding="utf-8")
                self.assertTrue(content.endswith("\n"))
                self.assertNotIn("\u2014", content)
                outside = []
                in_code = False
                for line in content.splitlines():
                    self.assertEqual(line, line.rstrip())
                    if line.startswith("\u0060\u0060\u0060"):
                        in_code = not in_code
                    elif not in_code:
                        outside.append(line)
                self.assertFalse(in_code, "Unclosed code fence")
                for link in re.findall(r"\[[^\]\n]+\]\(([^)\s]+)\)", "\n".join(outside)):
                    if link.startswith(repo + "#"):
                        link = "README.md#" + link.partition("#")[2]
                        path_root = ROOT
                    else:
                        path_root = path.parent
                    parts = urlsplit(link)
                    if parts.scheme:
                        self.assertEqual(parts.scheme, "https")
                        self.assertTrue(parts.hostname)
                        if parts.hostname == "apify.com" and parts.path.startswith("/deepmine/"):
                            self.assertIn(parts.path.removeprefix("/deepmine/"), public_slugs)
                        continue
                    self.assertFalse(parts.netloc)
                    target = (path_root / unquote(parts.path)).resolve() if parts.path else path
                    self.assertTrue(target.is_relative_to(ROOT))
                    self.assertTrue(target.exists(), link)
                    if parts.fragment:
                        headings = re.findall(r"^#{1,6} (.+)$", target.read_text(), re.M)
                        anchors = {re.sub(r"[^\w -]", "", heading.lower()).replace(" ", "-") for heading in headings}
                        self.assertIn(parts.fragment, anchors, link)

        config = read_json(ROOT / "mcp/apify-mcp-config.json")["mcpServers"]["amazon-ecommerce-workflows"]
        self.assertEqual(config["type"], "http")
        endpoint = urlsplit(config["url"])
        self.assertEqual(endpoint.hostname, "mcp.apify.com")
        tools = parse_qs(endpoint.query)["tools"][0].split(",")
        self.assertEqual(set(tools), {"fetch-actor-details", "call-actor", "get-dataset-items"} |
                         {"deepmine/" + slug for slug in public_slugs})

        for line in readme.splitlines():
            match = re.search(r"https://apify\.com/deepmine/([a-z-]+)\) \|", line)
            if match:
                slug = match[1]
                self.assertIn(f"deepmine/{slug}", line)
                for field in re.findall(r"\u0060([A-Za-z][A-Za-z0-9]*)\u0060", line):
                    self.assertIn(field, self.schemas[slug]["properties"])

    def test_quickstarts_emit_expected_actor_requests(self):
        expected = read_json(ROOT / "examples/inputs.json")
        for example, slug in {"search": SEARCH, "product": PRODUCT, "reviews": REVIEW}.items():
            for cli in ((sys.executable, "examples/python/quickstart.py"), ("node", "examples/node/quickstart.mjs")):
                with self.subTest(example=example, cli=cli[0]):
                    output = run(*cli, example, "--print-input")
                    self.assertEqual(output.returncode, 0, output.stderr)
                    request = strict_json(output.stdout)
                    self.assertEqual(request, expected[example])
                    self.assertEqual(request["actor"], "deepmine/" + slug)
                    self.check_request(request)

    def test_all_n8n_actor_payloads(self):
        output = run("node", "tests/workflow-inputs.mjs")
        self.assertEqual(output.returncode, 0, output.stderr)
        requests = strict_json(output.stdout)
        self.assertEqual([r["actor"] for r in requests], ["deepmine/" + slug for slug in (CORE, PRODUCT, REVIEW)])
        for request in requests:
            self.check_request(request)
        self.assertTrue(requests[0]["input"]["scrapeProductDetails"])
        self.assertEqual(requests[2], read_json(ROOT / "examples/inputs.json")["reviews"])

    def test_documented_conversion_examples(self):
        inputs = ROOT / "migrations/examples"
        urls = [{"url": "https://www.amazon.de/dp/B00LH3DMUO"}, {"url": "https://www.amazon.com/dp/B00JUM4DKC"}]
        reviews = [
            {"asins": ["B00JUM4DKC"], "country": "US", "sortBy": "recent", "filterByStar": "all"},
            {"asins": ["B0CG1LGWR6"], "country": "US", "sortBy": "helpful", "filterByStar": "one_star"},
        ]
        cases = {
            "junglee-product": ("junglee.json", [{"categoryOrProductUrls": [
                {"url": "https://www.amazon.com/s?k=wireless+earbuds"}], "maxItemsPerStartUrl": 10,
                "scrapeProductDetails": False, "maxOffers": 0, "scrapeSellers": False}]),
            "junglee-search": ("junglee.json", [{"searchUrls": ["https://www.amazon.com/s?k=wireless+earbuds"],
                                                "maxItemsPerQuery": 10, "maxPagesPerQuery": 1}]),
            "axesso-product": ("axesso-products.json", [{"productUrls": urls, "maxOffers": 0}]),
            "axesso-sellers": ("axesso-products.json", [{"startUrls": urls, "maxSellersPerInput": 10,
                                                         "maxFeedbackPerSeller": 0}]),
            "axesso-reviews": ("axesso-reviews.json", [{**r, "maxReviewsPerProduct": 20, "maxItems": 20} for r in reviews]),
        }
        self.assertEqual(set(cases), set(PROFILES))
        for profile, (file, expected) in cases.items():
            with self.subTest(profile=profile):
                plan = self.check_conversion(profile, (inputs / file).read_text(), inputs / file)
                self.assertEqual([request["input"] for request in plan["runs"]], expected)
                if profile == "junglee-product":
                    self.assertIn("maxSearchPagesPerStartUrl", plan["warnings"][0])
                if profile == "axesso-reviews":
                    self.assertEqual(len(plan["warnings"]), 2)

    def test_extra_supported_options_and_unsafe_or_lossy_inputs(self):
        options = {"keywords": ["usb c cable"], "domain": "www.amazon.de", "zipCode": "10115", "countryCode": "DE"}
        product = {**options, "asins": ["B00JUM4DKC"], "maxProductVariantsAsSeparateResults": 2,
                   "scrapeSellers": True, "maxOffers": 2, "scrapeProductDetails": True}
        for profile, data in [("junglee-product", product), ("junglee-search", options)]:
            self.assertEqual(self.check_conversion(profile, json.dumps(data))["runs"][0]["input"], data)
        duplicate = self.check_conversion("axesso-reviews", json.dumps({
            "input": [{"asin": "b00jum4dkc", "domainCode": "co.uk"}] * 2,
        }))
        self.assertEqual(len(duplicate["runs"]), 1)
        self.assertEqual(duplicate["runs"][0]["input"]["country"], "GB")

        for profile, data in [
            ("junglee-product", {}),
            ("junglee-product", {"asins": [3]}),
            ("junglee-product", {"keywords": ["x"], "maxItemsPerStartUrl": True}),
            ("junglee-product", {"keywords": ["x"], "zipCode": 1234}),
            ("junglee-search", {"keywords": ["x"], "scrapeSellers": True}),
            ("junglee-search", {"categoryOrProductUrls": [{"url": "https://www.amazon.com/dp/B00JUM4DKC"}]}),
            ("junglee-search", {"categoryOrProductUrls": [{"url": "https://www.amazon.com/s?k=x", "headers": {}}]}),
            ("axesso-product", {"urls": ["https://www.amazon.com@other.invalid/dp/B00JUM4DKC"]}),
            ("axesso-sellers", {"urls": ["https://www.amazon.com/s?k=phone"]}),
            ("axesso-reviews", {"input": [{"asin": "B00JUM4DKC", "domainCode": "nl"}]}),
            ("axesso-reviews", {"input": [{"asin": "B00JUM4DKC", "domainCode": "com", "sortBy": "top"}]}),
            ("axesso-reviews", {"input": [{"asin": "B00JUM4DKC", "domainCode": "com", "mediaType": "images"}]}),
            ("axesso-reviews", {"input": [{"asin": "B00JUM4DKC", "domainCode": "com", "maxPages": 0}]}),
        ]:
            with self.subTest(profile=profile, data=data):
                for cli in ((sys.executable, "migrations/convert_input.py"), ("node", "migrations/convert-input.mjs")):
                    output = run(*cli, profile, "-", source=json.dumps(data))
                    self.assertEqual(output.returncode, 2, output.stderr)
                    self.assertFalse(output.stdout)

    def check_conversion(self, profile, source, file=None):
        python = run(sys.executable, "migrations/convert_input.py", profile, str(file or "-"), source=source)
        node = run("node", "migrations/convert-input.mjs", profile, "-", source=source)
        self.assertEqual(python.returncode, 0, python.stderr)
        self.assertEqual(node.returncode, 0, node.stderr)
        plan = strict_json(python.stdout)
        self.assertEqual(plan, strict_json(node.stdout))
        for request in plan["runs"]:
            self.assertEqual(request["actor"], PROFILES[profile]["actor"])
            self.check_request(request)
        return plan


if __name__ == "__main__":
    unittest.main()
