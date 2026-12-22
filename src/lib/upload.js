'use strict';

/** The site address must be https, except for a test site on this computer. Returns the origin or throws. */
function siteOrigin(input) {
    let url;
    try { url = new URL(String(input).trim()); } catch { throw new Error('Enter the site address, for example https://warcrafthub.com'); }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('The site address must start with https://');
    if (url.username || url.password) throw new Error('Do not put a name or password in the address.');
    return url.origin;
}

async function call(origin, token, method, route, body) {
    let res;
    try {
        res = await fetch(`${origin}${route}`, {
            method,
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'text/plain; charset=utf-8' } : {}) },
            body,
            redirect: 'error', // a redirect could carry the token somewhere else
            signal: AbortSignal.timeout(60_000),
        });
    } catch (e) {
        throw new Error(`Could not reach the site (${e.cause?.code || e.name}).`);
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(res.status === 429 ? 'Too many uploads. Try again in a few minutes.' : json.error || `The site answered ${res.status}.`);
    return json;
}

const ping = (origin, token) => call(origin, token, 'GET', '/api/uploader/ping');
const send = (origin, token, text) => call(origin, token, 'POST', '/api/uploader/collector', text);

module.exports = { siteOrigin, ping, send };
