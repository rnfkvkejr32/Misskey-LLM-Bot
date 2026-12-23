import { parse } from 'parse5';

const ignored = new Set([
  'script', 'style', 'noscript', 'svg', 'canvas', 'iframe', 'form', 'button',
  'input', 'select', 'textarea', 'template', 'nav', 'footer', 'aside',
]);
const priority = [
  'article', 'main', '[role=main]', '.markdown-body', '.entry-content',
  '.post-content', '.article-content', '#content', '.content', 'body',
];

// Iterate in document order without recursing into untrusted document depth.
function* visibleNodes(root) {
  const pending = [root];
  while (pending.length) {
    const node = pending.pop();
    if (ignored.has(node.tagName)) continue;
    yield node;
    const children = node.childNodes;
    if (!children) continue;
    for (let i = children.length - 1; i >= 0; --i) pending.push(children[i]);
  }
}

function textOf(root) {
  const chunks = [];
  for (const node of visibleNodes(root)) {
    if (node.nodeName === '#text') chunks.push(node.value);
  }
  return chunks.join('').replace(/\s+/g, ' ').trim();
}

export function readPageFields(html) {
  const first = new Map();
  const meta = new Map();
  for (const node of visibleNodes(parse(String(html || '')))) {
    if (!node.tagName) continue;
    const attr = name => node.attrs.find(a => a.name === name)?.value;
    if (node.tagName === 'meta') {
      for (const key of ['name', 'property']) {
        const id = key + ':' + attr(key);
        if (!meta.has(id)) meta.set(id, attr('content'));
      }
    }
    const remember = selector => {
      if (!first.has(selector)) first.set(selector, node);
    };
    if (['article', 'main', 'body', 'title'].includes(node.tagName)) remember(node.tagName);
    if (attr('role') === 'main') remember('[role=main]');
    if (attr('id') === 'content') remember('#content');
    for (const name of attr('class')?.split(/\s+/) || []) {
      if (priority.includes('.' + name)) remember('.' + name);
    }
  }

  // Preserve the previous preference for a substantial article over the full body.
  let body = '';
  for (const selector of priority) {
    if (!first.has(selector)) continue;
    const candidate = textOf(first.get(selector));
    if (candidate.length > body.length) body = candidate;
    if (body.length >= 1000) break;
  }
  const title = meta.get('property:og:title') || meta.get('name:twitter:title') ||
    (first.has('title') ? textOf(first.get('title')) : '');
  const description = meta.get('name:description') || meta.get('property:og:description') || '';
  return { title, text: [description, body].filter(Boolean).join('\n').replace(/\u0000/g, '') };
}
