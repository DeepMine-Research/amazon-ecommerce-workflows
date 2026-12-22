"""Run one small Amazon search, product lookup, or review preview."""

import argparse
import json
import os
from datetime import timedelta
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
    import apify_client

    client = apify_client.ApifyClient(token=token)
    # apify-client 3 renamed timeout_secs to run_timeout
    time_limit = {"timeout_secs": 240} if apify_client.__version__.startswith("2.") else {"run_timeout": timedelta(minutes=4)}
    run = client.actor(request["actor"]).call(run_input=request["input"], logger=None, **time_limit)
    # apify-client 3 returns the run as an object, older versions as a dict
    if run is not None and not isinstance(run, dict):
        run = {"status": run.status, "defaultDatasetId": run.default_dataset_id}
    if not run or run.get("status") != "SUCCEEDED" or not run.get("defaultDatasetId"):
        raise SystemExit(f"Actor did not succeed: {(run or {}).get('status', 'unknown')}")
    for row in client.dataset(run["defaultDatasetId"]).iterate_items(limit=100):
        print(json.dumps(row, ensure_ascii=False))


if __name__ == "__main__":
    main()
