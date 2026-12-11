#!/usr/bin/env node
/**
 * Pulls the latest posts of a Facebook Page via the Graph API and writes
 *   data/facebook.json   (what the website widget reads)
 *   img/fb/*             (local copies of photos / videos, because Facebook's
 *                         CDN links expire after a few days)
 *
 * Needs two environment variables (GitHub repo secrets FB_ID and FB_TOKEN):
 *   FB_ID     Facebook Page ID
 *   FB_TOKEN  Page access token
 *
 * Optional: FB_MAX_POSTS (default 9), FB_MAX_VIDEO_MB (default 25),
 *           FB_API_VERSION (default v23.0)
 */
import { mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_JSON = path.join(ROOT, 'data', 'facebook.json');
const MEDIA_DIR = path.join(ROOT, 'img', 'fb');
const MEDIA_URL = 'img/fb';

// tolerate stray whitespace/newlines/quotes pasted into the GitHub secrets
const clean = (v) => (v || '').trim().replace(/^["']+|["']+$/g, '').trim();
const FB_ID = clean(process.env.FB_ID);
const FB_TOKEN = clean(process.env.FB_TOKEN);
if (!FB_ID || !FB_TOKEN) {
  console.error('Missing FB_ID or FB_TOKEN. Add them as GitHub repository secrets.');
  process.exit(1);
}

console.log(`FB_ID length: ${FB_ID.length}, FB_TOKEN length: ${FB_TOKEN.length}, token prefix: ${FB_TOKEN.slice(0, 3)}`);
if (FB_TOKEN.length < 100 || !FB_TOKEN.startsWith('EA')) {
  console.warn('::warning::FB_TOKEN does not look like a Page access token (should be 150+ characters starting with "EA").');
}

const GRAPH = (process.env.GRAPH_BASE ||
  `https://graph.facebook.com/${process.env.FB_API_VERSION || 'v23.0'}`).replace(/\/$/, '');
const MAX_POSTS = Number(process.env.FB_MAX_POSTS) || 9;
const MAX_VIDEO_BYTES = (Number(process.env.FB_MAX_VIDEO_MB) || 25) * 1024 * 1024;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const EXT = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/webm': 'webm',
};

/* ---------- Graph API ---------- */
async function api(endpoint, params = {}) {
  const url = new URL(`${GRAPH}/${endpoint}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('access_token', FB_TOKEN);
  let res;
  try { res = await fetch(url); }
  catch { throw new Error(`Network error calling Graph API (${endpoint})`); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    const e = body.error || {};
    const hint = e.code === 190
      ? ' -> The token is invalid or expired. Generate a new Page access token and update the FB_TOKEN secret.'
      : '';
    throw new Error(`Graph API error on ${endpoint}: ${e.message || res.status} (code ${e.code ?? '?'})${hint}`);
  }
  return body;
}

const MEDIA_FIELDS = 'media_type,type,url,media{image{src,width,height},source}';
const POST_FIELDS = [
  'id', 'message', 'created_time', 'permalink_url', 'full_picture',
  `attachments{${MEDIA_FIELDS},subattachments.limit(10){${MEDIA_FIELDS}}}`,
  'reactions.summary(total_count).limit(0)',
  'comments.summary(total_count).limit(0)',
  'shares',
].join(',');

/* ---------- media download ---------- */
await mkdir(MEDIA_DIR, { recursive: true });
const existing = new Set(await readdir(MEDIA_DIR));
const used = new Set(['.gitkeep']);

async function save(url, base, { maxBytes, force = false } = {}) {
  if (!url) return null;
  if (!force) {
    const hit = [...existing].find((f) => f.startsWith(base + '.'));
    if (hit) { used.add(hit); return `${MEDIA_URL}/${hit}`; }
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const ext = EXT[(res.headers.get('content-type') || '').split(';')[0].trim()];
    if (!ext) return null;
    const declared = Number(res.headers.get('content-length') || 0);
    if (maxBytes && declared > maxBytes) { console.log(`skip ${base}: ${declared} bytes is over the size cap`); return null; }
    const buf = Buffer.from(await res.arrayBuffer());
    if (maxBytes && buf.length > maxBytes) return null;
    const name = `${base}.${ext}`;
    // replace any older copy with a different extension
    for (const f of existing) if (f.startsWith(base + '.') && f !== name) await rm(path.join(MEDIA_DIR, f), { force: true });
    await writeFile(path.join(MEDIA_DIR, name), buf);
    existing.add(name);
    used.add(name);
    return `${MEDIA_URL}/${name}`;
  } catch {
    return null;
  }
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9_-]/g, '');

/* ---------- build one post ---------- */
async function buildPost(p) {
  const att = p.attachments?.data?.[0];
  const parts = att?.subattachments?.data?.length ? att.subattachments.data : att ? [att] : [];
  const media = [];

  for (let i = 0; i < parts.length; i++) {
    const a = parts[i];
    const img = a.media?.image;
    const isVideo = /video/.test(`${a.media_type || ''} ${a.type || ''}`);
    const base = `${slug(p.id)}-${i}`;

    if (isVideo) {
      const poster = await save(img?.src, `${base}-poster`, { maxBytes: MAX_IMAGE_BYTES });
      const src = await save(a.media?.source, base, { maxBytes: MAX_VIDEO_BYTES });
      if (poster || src) media.push({ type: 'video', src, poster, width: img?.width, height: img?.height });
    } else if (img?.src) {
      const src = await save(img.src, base, { maxBytes: MAX_IMAGE_BYTES });
      if (src) media.push({ type: 'image', src, width: img.width, height: img.height });
    }
  }

  // text-only attachment fallback (e.g. shared link with only full_picture)
  if (!media.length && p.full_picture) {
    const src = await save(p.full_picture, `${slug(p.id)}-0`, { maxBytes: MAX_IMAGE_BYTES });
    if (src) media.push({ type: 'image', src });
  }

  return {
    id: p.id,
    created: p.created_time,
    url: p.permalink_url || `https://www.facebook.com/${p.id}`,
    text: p.message || '',
    media,
    reactions: p.reactions?.summary?.total_count ?? 0,
    comments: p.comments?.summary?.total_count ?? 0,
    shares: p.shares?.count ?? 0,
  };
}

/* ---------- main ---------- */
const previous = await readFile(OUT_JSON, 'utf8').then(JSON.parse).catch(() => ({}));

// Page header info (non-fatal: keep old values if it fails)
let page = previous.page || {};
try {
  const info = await api(FB_ID, {
    fields: 'name,about,category,link,followers_count,fan_count,picture.width(200).height(200){url}',
  });
  const avatar = await save(info.picture?.data?.url, 'page-profile', { maxBytes: MAX_IMAGE_BYTES, force: true });
  page = {
    name: info.name,
    about: info.about || info.category || '',
    url: info.link || `https://www.facebook.com/${FB_ID}`,
    followers: info.followers_count ?? info.fan_count ?? null,
    avatar: avatar || page.avatar || null,
  };
} catch (e) {
  console.warn('Page info skipped:', e.message);
  if (page.avatar) used.add(path.basename(page.avatar));
}

let feed;
try {
  feed = await api(`${FB_ID}/posts`, { fields: POST_FIELDS, limit: String(MAX_POSTS + 5) });
} catch (e) {
  console.error(`::error::${e.message}`);
  process.exit(1);
}
const posts = [];
for (const raw of feed.data || []) {
  if (posts.length >= MAX_POSTS) break;
  const post = await buildPost(raw);
  if (post.text || post.media.length) posts.push(post);
}

// remove media no longer referenced
for (const f of await readdir(MEDIA_DIR)) if (!used.has(f)) await rm(path.join(MEDIA_DIR, f), { force: true });

// only touch the JSON when something actually changed (avoids empty commits)
const strip = ({ updated, ...rest }) => JSON.stringify(rest);
const next = { page, posts };
if (strip(previous) === strip(next)) {
  console.log(`No changes (${posts.length} posts).`);
} else {
  await mkdir(path.dirname(OUT_JSON), { recursive: true });
  await writeFile(OUT_JSON, JSON.stringify({ updated: new Date().toISOString(), ...next }, null, 2) + '\n');
  console.log(`Saved ${posts.length} posts.`);
}
