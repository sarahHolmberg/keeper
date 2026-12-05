// RemoteStore: talks to the Netlify sync function. Same shape as MockRemoteStore: pull(since), push(body, since).
export class RemoteStore {
  constructor(token, base = '/api/sync') { this.token = token; this.base = base; }

  async request(method, url, body) {
    const text = body ? JSON.stringify(body) : undefined;
    const res = await fetch(url, {
      method,
      body: text,
      cache: 'no-store',
      keepalive: !!text && text.length < 60000, // lets a save finish even if the app is closed right away
      headers: { Authorization: `Bearer ${this.token}`, ...(text ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (res.status === 401) throw Object.assign(new Error('Wrong sync code'), { auth: true });
    if (!res.ok) throw new Error(`Server error ${res.status}`);
    return res.json();
  }

  pull(since = 0) { return this.request('GET', `${this.base}?since=${encodeURIComponent(since)}`); }
  push(body, since) { return this.request('POST', this.base, { ...body, since }); }
}
