"""Run one small Amazon search, product lookup, or review preview."""

import argparse
import json
import os
from pathlib import Path


def example(name):
    return json.loads((Path(__file__).resolve().parents[1] / "inputs.json").read_text(encoding="utf-8"))[name]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("example", choices=("search", "product", "reviews"))
    parser.add_argument("--print-input", action="store_true", help="Print the request without contacting Apify.")
    args = parser.parse_args()
    request = example(args.example)
    if args.print_input:
        print(json.dumps(request))
        return

    token = os.environ.get("APIFY_TOKEN")
    if not token:
        parser.error("Set APIFY_TOKEN before running an Actor.")
    from apify_client import ApifyClient

    client = ApifyClient(token=token)
    run = client.actor(request["actor"]).call(run_input=request["input"], timeout_secs=240, logger=None)
    if not run or run.get("status") != "SUCCEEDED" or not run.get("defaultDatasetId"):
        raise SystemExit(f"Actor did not succeed: {(run or {}).get('status', 'unknown')}")
    for row in client.dataset(run["defaultDatasetId"]).iterate_items(limit=100):
        print(json.dumps(row, ensure_ascii=False))


if __name__ == "__main__":
    main()
