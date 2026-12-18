// Short links: https://<keeper-site>/s/<code> sends you to the full link saved in a Link list.
// One small read per visit (the blob `link/<code>`, written by sync.mjs). No login needed to follow a link.
import { getStore } from '@netlify/blobs';

const notFound = () => new Response('This short link does not exist (yet). If you just made it, open Keeper so it can sync.', {
  status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
});

export default async req => {
  const code = decodeURIComponent(new URL(req.url).pathname.replace(/^\/s\//, '').replace(/\/+$/, '')).toLowerCase();
  if (!/^[a-z0-9-]{1,30}$/.test(code)) return notFound();
  const hit = await getStore({ name: 'keeper' }).get('link/' + code, { type: 'json' }).catch(() => null);
  if (!hit || !/^https?:\/\/\S+$/i.test(hit.url || '')) return notFound();
  return new Response(null, { status: 302, headers: { location: hit.url, 'cache-control': 'private, max-age=300' } });
};

export const config = { path: '/s/*' };
