import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const profiles = read('./profiles.json');
const contracts = read('../schemas/actor-input-contracts.json');
const asinPattern = /^[A-Za-z0-9]{10}$/;
const hostPattern = /^(?:(?:www|smile|m)\.)?amazon\.[a-z.]{2,8}$/i;
const productPattern = /\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Za-z0-9]{10}(?:\/|$)/i;
const countries = { com: 'US', 'co.uk': 'GB', de: 'DE', ca: 'CA', fr: 'FR', es: 'ES',
  it: 'IT', 'co.jp': 'JP', 'com.au': 'AU' };
const stars = ['all_stars', 'five_star', 'four_star', 'three_star', 'two_star', 'one_star', 'positive', 'critical'];
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const types = {
  array: Array.isArray, object, integer: Number.isInteger,
  string: (v) => typeof v === 'string', boolean: (v) => typeof v === 'boolean',
};

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function keys(value, allowed) {
  ensure(object(value), 'Expected a JSON object');
  const extra = Object.keys(value).filter((key) => !allowed.includes(key)).sort();
  ensure(!extra.length, 'Unsupported input fields: ' + extra.join(', '));
}

function validate(actor, data) {
  const { properties } = contracts[actor.split('/')[1]];
  keys(data, Object.keys(properties));
  for (const [key, value] of Object.entries(data)) {
    const spec = properties[key];
    ensure(types[spec.type](value), key + ': expected ' + spec.type);
    ensure(!spec.enum || spec.enum.includes(value), key + ': unsupported value');
    ensure(!spec.pattern || new RegExp(spec.pattern).test(value), key + ': invalid format');
    ensure(spec.minimum === undefined || value >= spec.minimum, key + ': below minimum');
    ensure(spec.maximum === undefined || value <= spec.maximum, key + ': above maximum');
  }
}

function urls(value, kind, allowObjects) {
  ensure(Array.isArray(value), 'Expected a list of Amazon URLs');
  return [...new Set(value.map((entry) => {
    const url = allowObjects && object(entry) && Object.keys(entry).length === 1 && Object.hasOwn(entry, 'url')
      ? entry.url : entry;
    ensure(typeof url === 'string' && !/[\s\\]/.test(url), 'Expected a plain Amazon URL');
    const authority = /^https?:\/\/([^/?#]+)/.exec(url)?.[1];
    ensure(authority && hostPattern.test(authority), 'Expected an HTTP(S) Amazon URL');
    const parsed = new URL(url);
    if (kind === 'product') ensure(productPattern.test(parsed.pathname), 'Expected an Amazon product URL');
    if (kind === 'search') {
      const path = parsed.pathname.replace(/\/+$/, '');
      const has = (key) => parsed.searchParams.getAll(key).some(Boolean);
      ensure((path === '/s' && has('k')) || (path === '/b' && has('node')),
        'Expected an Amazon keyword search or category URL');
    }
    return url;
  }))];
}

function junglee(mode, profile, source, warnings) {
  const { copy, ignored, rename = {}, allowOnly = {} } = profile;
  keys(source, [...copy, ...ignored, ...Object.keys(rename), ...Object.keys(allowOnly), 'categoryOrProductUrls']);
  for (const [key, expected] of Object.entries(allowOnly)) {
    if (Object.hasOwn(source, key)) ensure(source[key] === expected, key + ': use junglee-product to preserve this setting');
  }
  for (const key of ignored) if (Object.hasOwn(source, key)) warnings.push(key + ' is not carried over.');
  const data = Object.fromEntries([...copy, ...Object.keys(rename)]
    .filter((key) => Object.hasOwn(source, key)).map((key) => [rename[key] ?? key, source[key]]));
  for (const field of ['keywords', 'asins']) {
    if (Object.hasOwn(data, field)) {
      ensure(Array.isArray(data[field]) && data[field].every((item) =>
        typeof item === 'string' && item.trim() && (field !== 'asins' || asinPattern.test(item))),
      field + ': expected a list of valid strings');
    }
  }
  const search = mode === 'junglee-search';
  const links = urls(Object.hasOwn(source, 'categoryOrProductUrls') ? source.categoryOrProductUrls : [],
    search ? 'search' : null, true);
  if (links.length) {
    if (search) data.searchUrls = links;
    else data.categoryOrProductUrls = links.map((url) => ({ url }));
  }
  ensure(links.length || data.keywords?.length || data.asins?.length, 'Supply at least one Amazon input');
  return [data];
}

function axessoReviews(source, warnings) {
  keys(source, ['input']);
  ensure(Array.isArray(source.input) && source.input.length, 'Supply a nonempty Axesso review input list');
  const groups = new Map();
  const defaulted = (row, key, fallback) => Object.hasOwn(row, key) ? row[key] : fallback;
  for (const row of source.input) {
    keys(row, ['asin', 'domainCode', 'sortBy', 'maxPages', 'filterByStar', 'reviewerType', 'formatType', 'mediaType']);
    ensure(typeof row.asin === 'string' && asinPattern.test(row.asin), 'asin: expected a 10-character ASIN');
    ensure(typeof row.domainCode === 'string' && Object.hasOwn(countries, row.domainCode),
      'domainCode: unsupported review marketplace');
    ensure(['helpful', 'recent'].includes(defaulted(row, 'sortBy', 'helpful')), 'sortBy: unsupported value');
    ensure(stars.includes(defaulted(row, 'filterByStar', 'all_stars')), 'filterByStar: unsupported value');
    ensure(defaulted(row, 'reviewerType', 'all_reviews') === 'all_reviews', 'reviewerType: unsupported filter');
    ensure(defaulted(row, 'formatType', 'current_format') === 'current_format', 'formatType: unsupported filter');
    ensure(defaulted(row, 'mediaType', 'all_contents') === 'all_contents', 'mediaType: unsupported filter');
    ensure(!Object.hasOwn(row, 'maxPages') || (Number.isInteger(row.maxPages) && row.maxPages >= 1),
      'maxPages: expected a positive integer');
    if (!groups.has(row.domainCode)) groups.set(row.domainCode, []);
    const asins = groups.get(row.domainCode);
    if (!asins.includes(row.asin.toUpperCase())) asins.push(row.asin.toUpperCase());
  }
  warnings.push('Reviews come from the preview on each product page (topReviews). '
    + 'Amazon may show a short sample or none to signed-out visitors.');
  if (source.input.some((row) => ['sortBy', 'filterByStar', 'maxPages', 'formatType'].some((key) => Object.hasOwn(row, key)))) {
    warnings.push('sortBy, filterByStar, maxPages, and formatType have no equivalent. Filter topReviews after the run.');
  }
  return [...groups].map(([domain, asins]) => ({ asins, domain: 'www.amazon.' + domain, maxOffers: 0 }));
}

export function convert(mode, source) {
  ensure(Object.hasOwn(profiles, mode), 'Unknown migration profile');
  const profile = profiles[mode];
  const { actor } = profile;
  const warnings = [];
  let inputs;
  if (mode.startsWith('junglee-')) {
    inputs = junglee(mode, profile, source, warnings);
  } else if (mode === 'axesso-reviews') {
    inputs = axessoReviews(source, warnings);
  } else {
    keys(source, ['urls']);
    const links = urls(source.urls, 'product', false);
    ensure(links.length, 'Supply at least one Amazon product URL');
    const objects = links.map((url) => ({ url }));
    inputs = mode === 'axesso-sellers'
      ? [{ startUrls: objects, maxSellersPerInput: 10, maxFeedbackPerSeller: 0 }]
      : [{ categoryOrProductUrls: objects, maxOffers: 0 }];
  }
  return { runs: inputs.map((input) => {
    validate(actor, input);
    return { actor, input };
  }), warnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [profile, file, ...extra] = process.argv.slice(2);
  try {
    ensure(Object.hasOwn(profiles, profile) && file && !extra.length,
      'Usage: node migrations/convert-input.mjs <' + Object.keys(profiles).join('|') + '> <file|->');
    const source = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
    console.log(JSON.stringify(convert(profile, source), null, 2));
  } catch (error) {
    console.error('Conversion failed: ' + error.message);
    process.exitCode = 2;
  }
}
