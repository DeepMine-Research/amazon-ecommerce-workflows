import assert from 'node:assert/strict';
import test from 'node:test';
import { actorRequests, expression, node, PRICE, REVIEW, useNode, workflow } from './workflow-inputs.mjs';

const price = workflow(PRICE);
const review = workflow(REVIEW);
const date = Date.now();
const asin = 'B00JUM4DKC';
const productUrl = 'https://www.amazon.com/dp/' + asin;
const input = (body, state = {}) => ({ items: [{ json: { body } }], state });
const row = { asin, url: productUrl, currency: 'USD', priceValue: 20, condition: 'New', inStock: true };
const code = (flow, name) => node(flow, name).parameters.jsCode;
const main = (flow, name) => flow.connections[name].main.map(([target]) => target.node);

test('n8n exports have the expected structure and reachable destinations', () => {
  const types = {
    scheduleTrigger: 1.2, manualTrigger: 1, httpRequest: 4.2, wait: 1.1, if: 2.2,
    code: 2, googleSheets: 4.7, slack: 2.3,
  };
  for (const flow of [price, review]) {
    assert.equal(typeof flow.name, 'string');
    assert.equal(flow.active, false);
    assert.equal(flow.settings.timezone, 'UTC');
    assert.ok(Number.isInteger(flow.settings.executionTimeout) && flow.settings.executionTimeout > 240);
    const nodes = new Map(flow.nodes.map((n) => [n.name, n]));
    assert.equal(nodes.size, flow.nodes.length, 'node names must be unique');
    const ids = new Set(flow.nodes.map((n) => n.id));
    assert.equal(ids.size, flow.nodes.length, 'node IDs must be unique');
    for (const entry of flow.nodes) {
      assert.match(entry.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
      assert.match(entry.type, /^n8n-nodes-base\./);
      assert.equal(entry.typeVersion, types[entry.type.split('.')[1]]);
      assert.equal(entry.position.length, 2);
      assert.ok(entry.position.every(Number.isInteger));
      assert.equal(typeof entry.parameters, 'object');
      assert.ok(!('credentials' in entry), 'credentials must be set after import');
      assert.ok(!entry.continueOnFail && !entry.onError);
      if (entry.type.endsWith('.code')) assert.doesNotThrow(() => new Function(entry.parameters.jsCode));
    }
    for (const [from, outputs] of Object.entries(flow.connections)) {
      const source = nodes.get(from);
      assert.ok(source, from);
      assert.equal(outputs.main.length, source.type.endsWith('.if') ? 2 : 1);
      for (const targets of outputs.main) {
        assert.equal(targets.length, 1);
        for (const edge of targets) {
          assert.ok(nodes.has(edge.node));
          assert.equal(edge.index, 0);
          assert.equal(edge.type, 'main');
        }
      }
    }
    const reached = new Set();
    const visit = (name) => {
      if (reached.has(name)) return;
      reached.add(name);
      flow.connections[name]?.main.flat().forEach((target) => visit(target.node));
    };
    visit('Schedule');
    visit('Run Manually');
    assert.deepEqual(reached, new Set(nodes.keys()));
    for (const name of ['Start Actor', 'Get Run Status', 'Read Dataset']) {
      assert.equal(node(flow, name).parameters.genericAuthType, 'httpBearerAuth');
    }
    assert.deepEqual(main(flow, 'Run Still Active?'), ['Wait 15 Seconds', 'Check Actor Success']);
    assert.throws(() => useNode(flow, 'Check Actor Success', { items: [{ json: { data: { status: 'FAILED' } } }] }),
      /FAILED/);
    assert.deepEqual(useNode(flow, 'Check Actor Success', {
      items: [{ json: { data: { status: 'SUCCEEDED', defaultDatasetId: 'dataset-id' } } }],
    }), [{ json: { datasetId: 'dataset-id' } }]);
  }
  assert.equal(actorRequests().length, 3);
  assert.deepEqual(main(price, 'Changes Found?'), [
    'Post Price and Stock Alert to Slack', 'Remember Product Observations',
  ]);
  assert.deepEqual(main(price, 'Check Slack Delivery'), ['Remember Product Observations']);
  assert.equal(node(price, 'Append Observations to Google Sheets').parameters.operation, 'append');
  assert.equal(node(price, 'Append Observations to Google Sheets').parameters.options.cellFormat, 'RAW');
  assert.deepEqual(main(review, 'Use CRM Webhook?'), ['Send Review to CRM Webhook', 'Create Notion Page']);
  assert.equal(node(review, 'Send Review to CRM Webhook').parameters.url, 'https://example.invalid/amazon-reviews');
});

test('price monitor saves a baseline, ignores gaps, and detects price and stock changes', () => {
  const compare = (rows, state) => useNode(price, 'Compare Product Observations', input(rows, state));
  const baseline = compare([row, row]);
  assert.equal(baseline[0].json.records.length, 1);
  assert.equal(baseline[0].json.records[0].signal, '');
  const state = {};
  useNode(price, 'Remember Product Observations', { state, outputs: { 'Compare Product Observations': baseline } });
  assert.equal(state.products['amazon.com:' + asin].price, 20);
  assert.deepEqual(compare([{ ...row, priceValue: null, inStock: null }, {}, { ...row, noResults: true }], state), []);

  const stockOnly = compare([{ ...row, priceValue: null, inStock: false }], state);
  assert.equal(stockOnly[0].json.records[0].signal, 'stock_change');
  assert.equal(stockOnly[0].json.next['amazon.com:' + asin].price, 20);
  const lower = compare([{ ...row, priceValue: 14, inStock: false }], state);
  assert.equal(lower[0].json.records[0].signal, 'price_drop,stock_change');
  assert.equal(lower[0].json.records[0].previous_price, 20);

  const digest = (records) => useNode(price, 'Prepare Slack Digest', {
    outputs: { 'Compare Product Observations': records },
  })[0].json;
  assert.equal(digest(baseline).send, false);
  assert.match(digest(lower).text, /USD 20 to 14, out of stock/);
  assert.throws(() => useNode(price, 'Check Slack Delivery', { items: [{ json: { ok: false } }] }), /confirm/);
});

test('price monitor never infers drops across currency, condition, markets, or expired rows', () => {
  const state = { products: {
    ['amazon.com:' + asin]: { seen: date, priceAt: date, stockAt: date, stock: true,
      price: 20, currency: 'USD', condition: 'New' },
  } };
  for (const update of [
    { condition: 'Used' }, { currency: 'EUR' }, { priceRange: '$10 to $18' },
    { url: 'https://www.amazon.de/dp/' + asin },
  ]) {
    const [{ json }] = useNode(price, 'Compare Product Observations',
      input([{ ...row, priceValue: 10, ...update }], state));
    assert.equal(json.records[0].signal, '');
    assert.equal(json.records[0].previous_price, '');
  }
  const old = structuredClone(state);
  old.products['amazon.com:' + asin].priceAt -= 31 * 86_400_000;
  const [{ json }] = useNode(price, 'Compare Product Observations', input([{ ...row, priceValue: 10 }], old));
  assert.equal(json.records[0].signal, '');
  assert.equal(json.records[0].previous_price, '');
});

test('review signals support preview strings and review rows, with honest verification and deduplication', () => {
  const r = { id: 'R123456789', stars: 2, verifiedPurchase: false, date: '2026-11-01', text: 'Does not fit.',
    title: 'Size', url: 'https://www.amazon.com/gp/customer-reviews/R123456789', reviewerName: 'Skip me' };
  const previews = { asin, url: productUrl, topReviews: [JSON.stringify(r), '{broken', {
    ...r, id: 'R987654321', stars: 5, verifiedPurchase: true,
  }, { ...r, id: 'R345678901', stars: 3 }] };
  const direct = { asin, productUrl, reviewId: r.id, rating: 2, reviewUrl: r.url, text: r.text };
  const unknownVerification = { ...direct, reviewId: 'R234567890', reviewUrl: 'https://example.invalid/review' };
  const rows = [previews, direct, unknownVerification, { asin, topReviews: [] }];
  const result = useNode(review, 'Extract Review Signals', input(rows));
  assert.equal(result.length, 3);
  assert.deepEqual(result.map(({ json }) => [json.low_rating, json.verified_purchase]), [
    [true, false], [false, true], [true, null],
  ]);
  assert.equal(result[0].json.source_url, r.url);
  assert.equal(result[2].json.source_url, productUrl);
  assert.equal(result[0].json.review_key, 'amazon.com:' + asin + ':' + r.id);
  assert.ok(result.every(({ json }) => !Object.hasOwn(json, 'reviewerName')));
  const state = {};
  useNode(review, 'Remember Delivered Reviews', { state, outputs: { 'Extract Review Signals': result } });
  assert.deepEqual(useNode(review, 'Extract Review Signals', input(rows, state)), []);
  state.reviews[result[0].json.review_key] -= 31 * 86_400_000;
  assert.equal(useNode(review, 'Extract Review Signals', input(rows, state)).length, 1);
});

test('Notion and CRM bodies retain source and distinguish unknown verification', () => {
  const item = {
    review_key: 'amazon.com:' + asin + ':R234567890', asin, marketplace: 'amazon.com', rating: 2,
    low_rating: true, verified_purchase: null, review_date: '', source_url: productUrl,
    title: 'Review title', excerpt: 'Review body',
  };
  const notion = expression(node(review, 'Create Notion Page').parameters.jsonBody, item);
  assert.equal(notion.parent.type, 'data_source_id');
  assert.equal(notion.properties['Review Key'].title[0].text.content, item.review_key);
  assert.equal(notion.properties['Verification'].rich_text[0].text.content, 'Unknown');
  assert.equal(notion.properties['Source'].url, productUrl);
  assert.deepEqual(notion.properties['Review Date'].rich_text, []);
  assert.deepEqual(expression(node(review, 'Send Review to CRM Webhook').parameters.jsonBody, item), item);
  assert.match(code(review, 'Choose Review Source'), /const destination = 'notion';/);
});
