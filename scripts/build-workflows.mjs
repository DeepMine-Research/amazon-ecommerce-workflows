import { readFileSync, writeFileSync } from 'node:fs';

const api = 'https://api.apify.com/v2';
const auth = { authentication: 'genericCredentialType', genericAuthType: 'httpBearerAuth' };
const request = { options: { timeout: 30_000 } };
const inputs = JSON.parse(readFileSync(new URL('../examples/inputs.json', import.meta.url), 'utf8'));
const priceInput = {
  asins: ['B0DCH8VDXF', 'B00JUM4DKC'], domain: 'www.amazon.com',
  maxItemsPerStartUrl: 10, scrapeProductDetails: true, maxOffers: 0,
};
const reviewInput = {
  preview: { actor: 'deepmine/amazon-asin-scraper', input: {
    asins: inputs.reviews.input.asins, domain: 'www.amazon.co.uk', maxOffers: 0,
  } },
  reviews: inputs.reviews,
};
const dataset = String.raw`
const rows = $input.first().json.body;
if (!Array.isArray(rows)) throw new Error('Expected an array of Amazon results.');
const amazonLink = (url) => typeof url === 'string' &&
  /^https:\/\/(?:(?:www|smile|m)\.)?amazon\.[a-z.]{2,8}\/(?!\/)[^\s<>|\\]+$/i.test(url) ? url : null;
const marketplace = (url) => url.split('/')[2].toLowerCase().replace(/^(?:www|smile|m)\./, '');
`.trim();

const compareProducts = dataset + String.raw`
const ttl = 30 * 86_400_000;
const now = Date.now();
const prior = $getWorkflowStaticData('global').products ?? {};
const next = Object.fromEntries(Object.entries(prior).filter(([, p]) => p.seen >= now - ttl));
const observed = new Set();
const records = [];
for (const row of rows) {
  const url = amazonLink(row?.url);
  if (!url || !/^[A-Z0-9]{10}$/.test(row?.asin) || row.noResults) continue;
  const store = marketplace(url);
  const key = store + ':' + row.asin;
  if (observed.has(key)) continue;

  // A price range is not an individual featured price.
  const hasPrice = Number.isFinite(row.priceValue) && row.priceValue >= 0 && !row.priceRange
    && typeof row.currency === 'string' && /^[A-Z]{3}$/.test(row.currency);
  const hasStock = typeof row.inStock === 'boolean';
  if (!hasPrice && !hasStock) continue;
  observed.add(key);

  const previous = prior[key] ?? {};
  const condition = typeof row.condition === 'string' ? row.condition : null;
  const samePriceContext = hasPrice && previous.priceAt >= now - ttl
    && previous.currency === row.currency && previous.condition === condition;
  const previousStock = previous.stockAt >= now - ttl ? previous.stock : null;
  const priceDrop = samePriceContext && row.priceValue < previous.price;
  const stockChange = hasStock && previousStock !== null && previousStock !== row.inStock;
  next[key] = {
    ...previous, seen: now,
    ...(hasPrice ? { priceAt: now, price: row.priceValue, currency: row.currency, condition } : {}),
    ...(hasStock ? { stockAt: now, stock: row.inStock } : {}),
  };
  records.push({
    observed_at: new Date(now).toISOString(), marketplace: store, asin: row.asin,
    currency: hasPrice ? row.currency : '', price: hasPrice ? row.priceValue : '',
    previous_price: samePriceContext ? previous.price : '',
    in_stock: hasStock ? row.inStock : '', previous_in_stock: previousStock ?? '',
    signal: [priceDrop ? 'price_drop' : '', stockChange ? 'stock_change' : ''].filter(Boolean).join(','),
    product_url: url,
  });
}
if (!records.length) return [];
return [{ json: { records, next } }];`;

const priceDigest = String.raw`
const changes = $('Compare Product Observations').first().json.records.filter((row) => row.signal);
const sample = changes.slice(0, 20);
const lines = sample.map((row) => {
  const details = [];
  if (row.signal.includes('price_drop')) {
    details.push(row.currency + ' ' + row.previous_price + ' to ' + row.price);
  }
  if (row.signal.includes('stock_change')) details.push(row.in_stock ? 'back in stock' : 'out of stock');
  return row.marketplace + ' ' + row.asin + ': ' + details.join(', ');
});
if (changes.length > sample.length) lines.push('See the sheet for ' + (changes.length - sample.length) + ' more.');
return [{ json: { send: changes.length > 0, text: ['Amazon price and stock changes', ...lines].join('\n') } }];`.trim();

const reviewSignals = dataset + String.raw`
const now = Date.now();
const cutoff = now - 30 * 86_400_000;
const delivered = $getWorkflowStaticData('global').reviews ?? {};
const seen = new Set();
const out = [];
const text = (value, limit) => typeof value === 'string' ? [...value.trim()].slice(0, limit).join('') : '';
const fromJson = (value) => {
  try { return typeof value === 'string' ? JSON.parse(value) : value; }
  catch { return null; }
};

for (const row of rows) {
  const asin = row?.asin;
  if (typeof asin !== 'string' || !/^[A-Z0-9]{10}$/.test(asin)) continue;
  const preview = Array.isArray(row.topReviews);
  const productUrl = amazonLink(preview ? row.url : row.productUrl);
  if (!productUrl) continue;
  const store = marketplace(productUrl);
  for (const raw of preview ? row.topReviews : [row]) {
    const r = fromJson(raw);
    if (!r) continue;
    const id = preview ? r.id : r.reviewId;
    const rating = preview ? r.stars : r.rating;
    const verified = typeof r.verifiedPurchase === 'boolean' ? r.verifiedPurchase : null;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)
        || !Number.isFinite(rating) || rating < 1 || rating > 5) continue;
    const low = rating <= 2;
    if (!low && verified !== true) continue;
    const key = [store, asin, id].join(':');
    if (seen.has(key) || delivered[key] >= cutoff) continue;
    const source = amazonLink(preview ? r.url : r.reviewUrl) ?? productUrl;
    seen.add(key);
    out.push({ json: {
      review_key: key, asin, marketplace: store, rating, low_rating: low,
      verified_purchase: verified, review_date: text(r.date, 32), source_url: source,
      title: text(r.title, 120), excerpt: text(r.text, 1400),
    } });
  }
}
return out;`;

const rememberReviews = String.raw`
const state = $getWorkflowStaticData('global');
const now = Date.now();
const cutoff = now - 30 * 86_400_000;
const reviews = Object.fromEntries(Object.entries(state.reviews ?? {}).filter(([, time]) => time >= cutoff));
for (const { json } of $('Extract Review Signals').all()) reviews[json.review_key] = now;
state.reviews = reviews;
return $input.all();`.trim();

const toNotion = String.raw`
const r = $json;
const richText = (content) => content ? [{ text: { content } }] : [];
return {
  parent: { type: 'data_source_id', data_source_id: 'REPLACE_WITH_NOTION_DATA_SOURCE_ID' },
  properties: {
    'Review Key': { title: richText(r.review_key) },
    'ASIN': { rich_text: richText(r.asin) },
    'Marketplace': { rich_text: richText(r.marketplace) },
    'Rating': { number: r.rating },
    'Low Rating': { checkbox: r.low_rating },
    'Verification': { rich_text: richText(r.verified_purchase === null ? 'Unknown' : r.verified_purchase ? 'Verified' : 'Not marked') },
    'Review Date': { rich_text: richText(r.review_date) },
    'Source': { url: r.source_url },
    'Review Title': { rich_text: richText(r.title) },
    'Excerpt': { rich_text: richText(r.excerpt) },
  },
};`.trim();

function buildWorkflow(kind) {
  const price = kind === 'price';
  const nodes = [];
  const connections = {};
  const id = (n) => '571d45a9-b25d-4a0e-a30c-' + (price ? '1' : '2') + String(n).padStart(11, '0');
  const node = (name, type, typeVersion, x, y, parameters, extra = {}) => {
    nodes.push({ name, id: id(nodes.length + 1), type: 'n8n-nodes-base.' + type,
      typeVersion, position: [x * 240, y * 155], parameters, ...extra });
  };
  const connect = (from, ...targets) => {
    connections[from] = { main: targets.map((target) => [{ node: target, type: 'main', index: 0 }]) };
  };
  const http = (name, x, y, params, extra) => node(name, 'httpRequest', 4.2, x, y, params, extra);
  const code = (name, x, y, jsCode) => node(name, 'code', 2, x, y, { jsCode });
  const decide = (name, x, y, expr) => node(name, 'if', 2.2, x, y, {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
      conditions: [{ id: id(nodes.length + 900), leftValue: expr, rightValue: '',
        operator: { type: 'boolean', operation: 'true', singleValue: true } }],
      combinator: 'and',
    },
    options: {},
  });

  node('Schedule', 'scheduleTrigger', 1.2, 0, 0, {
    rule: { interval: [{ field: 'cronExpression', expression: price ? '0 8 * * *' : '0 9 * * *' }] },
  });
  node('Run Manually', 'manualTrigger', 1, 0, 1, {});
  if (!price) {
    code('Choose Review Source', 1, 0, [
      "// Use 'preview' for public product-page reviews or 'reviews' if you have access.",
      "const source = 'preview';",
      "// Use 'crm' to send to the webhook instead of Notion.",
      "const destination = 'notion';",
      'const sources = ' + JSON.stringify(reviewInput, null, 2) + ';',
      "if (!Object.hasOwn(sources, source) || !['notion', 'crm'].includes(destination)) throw new Error('Check the source and destination.');",
      'return [{ json: { ...sources[source], destination } }];',
    ].join('\n'));
  }
  const runParams = '/runs?timeout=240&maxTotalChargeUsd=0.20';
  http('Start Actor', 2, 0, {
    ...auth, method: 'POST',
    url: price ? api + '/acts/deepmine~amazon-scraper' + runParams
      : '={{ "' + api + '/acts/" + $json.actor.replace("/", "~") + "' + runParams + '" }}',
    sendBody: true, specifyBody: 'json',
    jsonBody: price ? JSON.stringify(priceInput, null, 2) : '={{ $json.input }}',
    ...request,
  });
  node('Wait 15 Seconds', 'wait', 1.1, 3, 0, { resume: 'timeInterval', amount: 15, unit: 'seconds' });
  http('Get Run Status', 4, 0, { ...auth, url: '=' + api + '/actor-runs/{{ $json.data.id }}', ...request });
  decide('Run Still Active?', 5, 0, "={{ ['READY', 'RUNNING', 'TIMING-OUT', 'ABORTING'].includes($json.data?.status) }}");
  code('Check Actor Success', 6, 1, [
    'const run = $input.first().json.data;',
    "if (run?.status !== 'SUCCEEDED' || !run.defaultDatasetId) {",
    "  throw new Error('Apify run ended with ' + (run?.status ?? 'unknown status') + '.');",
    '}',
    'return [{ json: { datasetId: run.defaultDatasetId } }];',
  ].join('\n'));
  http('Read Dataset', 7, 1, {
    ...auth, url: '=' + api + '/datasets/{{ $json.datasetId }}/items?limit=100',
    options: { timeout: 30_000, response: { response: { fullResponse: true, responseFormat: 'json' } } },
  });
  const first = price ? 'Start Actor' : 'Choose Review Source';
  connect('Schedule', first);
  connect('Run Manually', first);
  if (!price) connect(first, 'Start Actor');
  connect('Start Actor', 'Wait 15 Seconds');
  connect('Wait 15 Seconds', 'Get Run Status');
  connect('Get Run Status', 'Run Still Active?');
  connect('Run Still Active?', 'Wait 15 Seconds', 'Check Actor Success');
  connect('Check Actor Success', 'Read Dataset');

  if (price) {
    code('Compare Product Observations', 8, 1, compareProducts);
    code('Prepare Sheet Rows', 9, 1, 'return $input.first().json.records.map((json) => ({ json }));');
    node('Append Observations to Google Sheets', 'googleSheets', 4.7, 10, 1, {
      operation: 'append',
      documentId: { __rl: true, value: 'REPLACE_WITH_SPREADSHEET_ID', mode: 'id' },
      sheetName: { __rl: true, value: 'Observations', mode: 'name' },
      columns: { mappingMode: 'autoMapInputData', matchingColumns: [] },
      options: { cellFormat: 'RAW', handlingExtraData: 'error' },
    }, { alwaysOutputData: true });
    code('Prepare Slack Digest', 11, 1, priceDigest);
    decide('Changes Found?', 12, 1, '={{ $json.send }}');
    node('Post Price and Stock Alert to Slack', 'slack', 2.3, 13, 0, {
      authentication: 'oAuth2', resource: 'message', operation: 'post', select: 'channel',
      channelId: { __rl: true, value: 'REPLACE_WITH_SLACK_CHANNEL_ID', mode: 'id' },
      text: '={{ $json.text }}',
      otherOptions: { includeLinkToWorkflow: false, unfurl_links: false, unfurl_media: false },
    });
    code('Check Slack Delivery', 14, 0, [
      "if ($input.first().json.ok !== true) throw new Error('Slack did not confirm delivery.');",
      'return $input.all();',
    ].join('\n'));
    code('Remember Product Observations', 15, 1, [
      "const compared = $('Compare Product Observations').first().json;",
      "$getWorkflowStaticData('global').products = compared.next;",
      'return [{ json: { observations: compared.records.length } }];',
    ].join('\n'));
    connect('Read Dataset', 'Compare Product Observations');
    connect('Compare Product Observations', 'Prepare Sheet Rows');
    connect('Prepare Sheet Rows', 'Append Observations to Google Sheets');
    connect('Append Observations to Google Sheets', 'Prepare Slack Digest');
    connect('Prepare Slack Digest', 'Changes Found?');
    connect('Changes Found?', 'Post Price and Stock Alert to Slack', 'Remember Product Observations');
    connect('Post Price and Stock Alert to Slack', 'Check Slack Delivery');
    connect('Check Slack Delivery', 'Remember Product Observations');
  } else {
    code('Extract Review Signals', 8, 1, reviewSignals);
    decide('Use CRM Webhook?', 9, 1, "={{ $('Choose Review Source').first().json.destination === 'crm' }}");
    http('Send Review to CRM Webhook', 10, 0, {
      authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
      method: 'POST', url: 'https://example.invalid/amazon-reviews',
      sendBody: true, specifyBody: 'json', jsonBody: '={{ $json }}',
      options: { timeout: 30_000, batching: { batch: { batchSize: 1, batchInterval: 350 } } },
    }, { alwaysOutputData: true });
    http('Create Notion Page', 10, 2, {
      ...auth, method: 'POST', url: 'https://api.notion.com/v1/pages',
      sendHeaders: true, headerParameters: { parameters: [{ name: 'Notion-Version', value: '2025-09-03' }] },
      sendBody: true, specifyBody: 'json', jsonBody: '={{ (() => {\n' + toNotion + '\n})() }}',
      options: { timeout: 30_000, batching: { batch: { batchSize: 1, batchInterval: 350 } } },
    });
    code('Remember Delivered Reviews', 11, 1, rememberReviews);
    connect('Read Dataset', 'Extract Review Signals');
    connect('Extract Review Signals', 'Use CRM Webhook?');
    connect('Use CRM Webhook?', 'Send Review to CRM Webhook', 'Create Notion Page');
    connect('Send Review to CRM Webhook', 'Remember Delivered Reviews');
    connect('Create Notion Page', 'Remember Delivered Reviews');
  }
  return {
    name: price ? 'Amazon Price and Stock Alerts to Slack and Sheets' : 'Amazon Review Intelligence to Notion or CRM',
    nodes, connections, settings: { executionOrder: 'v1', timezone: 'UTC', executionTimeout: 420 }, active: false,
  };
}

for (const [kind, file] of [
  ['price', 'amazon-price-stock-alert-slack-sheets.json'],
  ['review', 'amazon-review-intelligence-notion.json'],
]) {
  const path = new URL('../workflows/n8n/' + file, import.meta.url);
  const expected = JSON.stringify(buildWorkflow(kind), null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(path, 'utf8') !== expected) {
      console.error(file + ' differs from the generated workflow.');
      process.exitCode = 1;
    }
  } else {
    writeFileSync(path, expected);
  }
}
