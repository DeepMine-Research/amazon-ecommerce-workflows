import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const PRICE = 'amazon-price-stock-alert-slack-sheets';
export const REVIEW = 'amazon-review-intelligence-notion';

export function workflow(name) {
  return JSON.parse(readFileSync(new URL('../workflows/n8n/' + name + '.json', import.meta.url), 'utf8'));
}

export function node(flow, name) {
  const found = flow.nodes.find((item) => item.name === name);
  if (!found) throw new Error('Missing node: ' + name);
  return found;
}

export function useNode(flow, name, {
  items = [], state = {}, outputs = {}, configure = (code) => code,
} = {}) {
  const code = configure(node(flow, name).parameters.jsCode);
  const named = (key) => ({
    first: () => outputs[key][0],
    all: () => outputs[key],
  });
  return new Function('$input', '$getWorkflowStaticData', '$', code)(
    { first: () => items[0], all: () => items },
    (scope) => {
      if (scope !== 'global') throw new Error('Unexpected state scope');
      return state;
    },
    named,
  );
}

export function expression(text, data) {
  if (!text.startsWith('={{') || !text.endsWith('}}')) throw new Error('Expected an n8n expression');
  return new Function('$json', 'return (' + text.slice(3, -2) + ');')(data);
}

export function actorRequests() {
  const price = node(workflow(PRICE), 'Start Actor').parameters;
  const reviewFlow = workflow(REVIEW);
  const reviews = node(reviewFlow, 'Start Actor').parameters;
  return [
    { url: price.url, input: JSON.parse(price.jsonBody) },
    ...['preview', 'reviews'].map((source) => {
      const [{ json }] = useNode(reviewFlow, 'Choose Review Source', {
        configure: (code) => code.replace("const source = 'preview';", "const source = '" + source + "';"),
      });
      return { url: expression(reviews.url, json), input: expression(reviews.jsonBody, json) };
    }),
  ].map(({ url, input }) => {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://api.apify.com') throw new Error('Unexpected Actor route');
    const match = /^\/v2\/acts\/(deepmine)~(amazon-[a-z-]+)\/runs$/.exec(parsed.pathname);
    if (!match) throw new Error('Unexpected Actor route');
    return { actor: match[1] + '/' + match[2], input };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(actorRequests()));
}
