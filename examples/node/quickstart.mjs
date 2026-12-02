import { readFileSync } from 'node:fs';

const [name, ...flags] = process.argv.slice(2);
if (!['search', 'product', 'reviews'].includes(name) ||
    (flags.length && (flags.length !== 1 || flags[0] !== '--print-input'))) {
  console.error('Usage: node examples/node/quickstart.mjs search|product|reviews [--print-input]');
  process.exit(2);
}
const { actor, input } = JSON.parse(readFileSync(new URL('../inputs.json', import.meta.url), 'utf8'))[name];
if (flags.length) {
  console.log(JSON.stringify({ actor, input }));
} else {
  const token = process.env.APIFY_TOKEN;
  if (!token) throw new Error('Set APIFY_TOKEN before running an Actor.');
  const { ApifyClient } = await import('apify-client');
  const client = new ApifyClient({ token });
  const run = await client.actor(actor).call(input, { timeout: 240 });
  if (run?.status !== 'SUCCEEDED' || !run.defaultDatasetId) {
    throw new Error('Actor did not succeed: ' + (run?.status ?? 'unknown'));
  }
  const { items } = await client.dataset(run.defaultDatasetId).listItems({ limit: 100 });
  for (const row of items) {
    console.log(JSON.stringify(row));
  }
}
