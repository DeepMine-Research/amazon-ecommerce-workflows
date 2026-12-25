"""Offline checks for the README quickstart and examples/presets. No network, no token."""
import ast
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FENCE = "`" * 3


def fail(message):
    sys.exit(f"check_examples: {message}")


def nocode(part, quick, blocks, cap):
    """The n8n node, the Make settings and the MCP address start the same Actor with the same input and cap."""
    actor = re.search(r'client\.actor\("(\w+)"\)', blocks["python"]).group(1)
    url = f"https://api.apify.com/v2/acts/{actor}/run-sync-get-dataset-items?maxTotalChargeUsd={cap}"
    n8n, mcp = (json.loads(block) for block in re.findall("^" + FENCE + r"json\n(.*?)^" + FENCE + "$", part, re.S | re.M))
    (node,) = n8n["nodes"]
    if node["parameters"]["url"] != url or json.loads(node["parameters"]["jsonBody"]) != quick or "credentials" in node:
        fail("the n8n node differs from the quickstart, or carries a credential")
    make = dict(re.findall(r"^\| ([\w ]+) \| (.+) \|$", part, re.M))
    if make.get("URL") != f"`{url}`" or json.loads(make.get("Request content", "null").strip("`")) != quick:
        fail("the Make settings differ from the quickstart")
    (server,) = mcp["mcpServers"].values()
    if not re.fullmatch(r"https://mcp\.apify\.com/\?tools=call-actor,deepmine/[\w-]+", server["url"]):
        fail("the MCP address must load call-actor and one Actor")


def main():
    presets = sorted((ROOT / "examples" / "presets").glob("*.json"))
    if len(presets) < 3:
        fail("examples/presets needs at least 3 JSON inputs")
    for path in presets:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or not data:
            fail(f"{path.relative_to(ROOT)} must be a non-empty JSON object")
    quick = json.loads((ROOT / "examples" / "presets" / "quickstart.json").read_text(encoding="utf-8"))

    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    if "## Copy-paste quickstart" not in readme:
        fail("README.md has no Copy-paste quickstart section")
    part = readme.split("## Copy-paste quickstart", 1)[1].split("\n## ", 1)[0]
    blocks = dict(re.findall("^" + FENCE + r"(python|typescript|bash)\n(.*?)^" + FENCE + "$", part, re.S | re.M))
    if set(blocks) != {"python", "typescript", "bash"}:
        fail("the quickstart needs one python, one typescript and one bash block")

    tree = ast.parse(blocks["python"])
    run_input = next(kw.value for node in ast.walk(tree) if isinstance(node, ast.Call)
                     for kw in node.keywords if kw.arg == "run_input")
    if ast.literal_eval(run_input) != quick:
        fail("the Python snippet input differs from examples/presets/quickstart.json")
    body = re.search(r"-d '(.*)'", blocks["bash"])
    if not body or json.loads(body.group(1)) != quick:
        fail("the cURL body differs from examples/presets/quickstart.json")
    caps = set(re.findall(r'Decimal\("([0-9.]+)"\)|maxTotalChargeUsd[=:] ?([0-9.]+)', part))
    if len({value for pair in caps for value in pair if value}) != 1:
        fail("all snippets must use the same maxTotalChargeUsd cap")

    nocode(part, quick, blocks, {value for pair in caps for value in pair if value}.pop())

    with tempfile.TemporaryDirectory() as tmp:
        script = Path(tmp, "quickstart.mjs")
        script.write_text(blocks["typescript"], encoding="utf-8")
        subprocess.run(["node", "--check", str(script)], check=True)
        shell = Path(tmp, "quickstart.sh")
        shell.write_text(blocks["bash"], encoding="utf-8")
        subprocess.run(["bash", "-n", str(shell)], check=True)
    print(f"check_examples: {len(presets)} presets and 6 quickstart snippets OK")


if __name__ == "__main__":
    main()
