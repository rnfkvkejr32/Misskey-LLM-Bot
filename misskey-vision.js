// Attachment-only vision adapter. No Misskey or LLM credentials are accepted by the downloader.
import http from 'node:http';
import https from 'node:https';

const SUPPORTED = new Set(['image/png', 'image/jpeg', 'image/webp']);
const fail = (code) => { throw new Error(code); };
const fileObjects = (note) => Array.isArray(note?.files) ? note.files.filter(f => f && typeof f === 'object') : [];
const fileIds = (note) => Array.isArray(note?.fileIds) ? note.fileIds.filter(id => typeof id === 'string' && id) : [];
const mime = (value) => String(value || '').split(';')[0].trim().toLowerCase();
export function attachmentMime(file) {
  const declared = mime(file?.type);
  if (declared && declared !== 'application/octet-stream') return declared;
  const ext = String(file?.name || '').toLowerCase().match(/\.(png|jpe?g|webp|gif|svg|avif|heic|heif|bmp|tiff?)$/)?.[1];
  return ext ? `image/${['jpg','jpeg'].includes(ext) ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext}` : declared;
}
export function attachmentUrl(file, thumbnails = false) {
  const urls = thumbnails ? [file.thumbnailUrl, file.url, file.webpublicUrl] : [file.url, file.webpublicUrl, file.thumbnailUrl];
  return urls.find(url => typeof url === 'string' && url.trim()) || '';
}
function incomplete(note) {
  const files = fileObjects(note), ids = fileIds(note);
  if (!Array.isArray(note?.files) && !Array.isArray(note?.fileIds)) return true;
  if (ids.some(id => !files.some(f => f.id === id))) return true;
  return files.some(f => !attachmentMime(f) || (SUPPORTED.has(attachmentMime(f)) && !attachmentUrl(f)));
}
export async function resolveNoteAttachments(note, fetchNote) {
  if (!incomplete(note)) return { files: fileObjects(note), refreshed: false };
  const full = await fetchNote(note.id);
  if (!full || full.id !== note.id || incomplete(full)) fail('attachment-metadata-incomplete');
  const expected = new Set([...fileIds(note), ...fileObjects(note).map(f => f.id).filter(Boolean)]);
  if ([...expected].some(id => !fileObjects(full).some(f => f.id === id))) fail('attachment-metadata-incomplete');
  return { files: fileObjects(full), refreshed: true };
}
export function selectImages(files, maxImages) {
  const images = files.filter(f => SUPPORTED.has(attachmentMime(f)));
  const unsupported = files.filter(f => attachmentMime(f).startsWith('image/') && !SUPPORTED.has(attachmentMime(f))).length;
  return { selected: images.slice(0, maxImages), omitted: Math.max(0, images.length - maxImages), unsupported };
}
export function validateAttachmentUrl(raw, base, allowedHosts = []) {
  let url;
  try { url = new URL(raw, base); } catch { fail('invalid-attachment-url'); }
  const origin = new URL(base).origin;
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 16384) fail('invalid-attachment-url');
  url.hash = '';
  const sameOrigin = url.origin === origin;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!sameOrigin && allowedHosts.length && !allowedHosts.includes(host)) fail('attachment-host-not-allowed');
  if (!sameOrigin && url.port) fail('attachment-port-not-allowed');
  return { url, sameOrigin, host };
}
export function sniffImage(buffer) {
  if (buffer.length >= 24 && buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && buffer.toString('ascii',12,16) === 'IHDR') return 'image/png';
  if (buffer.length >= 4 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return 'image/jpeg';
  if (buffer.length >= 16 && buffer.toString('ascii',0,4) === 'RIFF' && buffer.toString('ascii',8,12) === 'WEBP' && ['VP8 ','VP8L','VP8X'].includes(buffer.toString('ascii',12,16))) return 'image/webp';
  return '';
}
function waitWithSignal(promise, signal) {
  if (signal.aborted) return Promise.reject(new Error('attachment-timeout'));
  return new Promise((resolve, reject) => {
    const abort = () => { cleanup(); reject(new Error('attachment-timeout')); };
    const cleanup = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, {once:true});
    Promise.resolve(promise).then(v => { cleanup(); resolve(v); }, e => { cleanup(); reject(e); });
  });
}
function getResponse(url, agent, signal) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    // Native HTTP bypasses proxy env and Axios global headers; no auth, cookies or referer.
    const req = client.get(url, {agent, signal, headers: {Accept:'image/png,image/jpeg,image/webp,application/octet-stream', 'Accept-Encoding':'identity'}}, resolve);
    req.on('error', reject);
  });
}
export async function downloadAttachment(file, options, { resolveTarget, createAgent, request = getResponse }) {
  const { base, allowedHosts = [], maxBytes, timeoutMs, useThumbnails = false, maxRedirects = 3 } = options;
  const declaredMime = attachmentMime(file);
  if (!SUPPORTED.has(declaredMime)) fail('unsupported-image-type');
  const raw = attachmentUrl(file, useThumbnails);
  if (!raw) fail('missing-attachment-url');
  const thumbnail = raw === file.thumbnailUrl && raw !== file.url;
  if (!thumbnail && Number(file.size) > maxBytes) fail('attachment-too-large');
  const signal = AbortSignal.timeout(timeoutMs);
  let current = validateAttachmentUrl(raw, base, allowedHosts);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const target = await waitWithSignal(resolveTarget(current), signal);
    const agent = createAgent(current.url, target);
    let response;
    try {
      response = await waitWithSignal(request(current.url, agent, signal), signal);
      const status = Number(response.statusCode);
      if ([301,302,303,307,308].includes(status)) {
        if (!response.headers.location || hop === maxRedirects) fail('attachment-redirect-limit');
        let nextUrl;
        try { nextUrl = new URL(response.headers.location, current.url); } catch { fail('invalid-attachment-url'); }
        if (current.url.protocol === 'https:' && nextUrl.protocol !== 'https:') fail('attachment-insecure-redirect');
        current = validateAttachmentUrl(nextUrl.href, base, allowedHosts);
        continue;
      }
      if (status !== 200) fail(`attachment-http-${Number.isInteger(status) ? status : 'error'}`);
      const contentType = mime(response.headers['content-type']);
      const encoding = String(response.headers['content-encoding'] || 'identity').toLowerCase();
      if (encoding !== 'identity') fail('unsupported-attachment-encoding');
      if (contentType && contentType !== 'application/octet-stream' && !SUPPORTED.has(contentType)) fail('unsupported-response-type');
      if (Number(response.headers['content-length']) > maxBytes) fail('attachment-too-large');
      let length = 0;
      const chunks = [];
      for await (const chunk of response) {
        if (signal.aborted) fail('attachment-timeout');
        const bytes = Buffer.from(chunk);
        length += bytes.length;
        if (length > maxBytes) fail('attachment-too-large');
        chunks.push(bytes);
      }
      const buffer = Buffer.concat(chunks, length);
      const actual = sniffImage(buffer);
      // Thumbnails can legitimately have a different image format from the original.
      if (!actual || (SUPPORTED.has(contentType) && actual !== contentType) || (!thumbnail && actual !== declaredMime)) fail('attachment-signature-mismatch');
      return { dataUrl:`data:${actual};base64,${buffer.toString('base64')}`, bytes:length, mimeType:actual, storage: current.sameOrigin ? 'misskey-origin' : 'external', host: current.host, thumbnail };
    } finally {
      response?.destroy?.();
      agent?.destroy?.();
    }
  }
  fail('attachment-redirect-limit');
}
export function buildVisionContent(text, images, defaultPrompt) {
  return [{type:'text',text:String(text || '').trim() || defaultPrompt}, ...images.map(image => ({type:'image_url',image_url:{url:image.dataUrl}}))];
}
