'use strict';
const $ = (id) => document.getElementById(id);

// Everything shown is set as text, never as markup.
function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    Object.assign(n, props);
    kids.forEach((k) => n.append(k));
    return n;
}
const when = (iso) => new Date(iso).toLocaleString();
const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function renderState(s) {
    $('site').value = s.site;
    $('auto').checked = s.auto;
    $('token').placeholder = s.hasToken ? 'A token is saved. Paste a new one to replace it.' : 'whu_… (create one on the site\'s Collector page)';
    $('roots').textContent = s.roots.length ? `Extra folders: ${s.roots.join(', ')}` : 'Looking in the usual install folders.';
    $('version').textContent = `v${s.version}`;
    $('encNote').textContent = s.encrypted ? 'The token is stored encrypted for your Windows account.' : 'This computer cannot encrypt the token, so it is kept only until you close the app.';
    renderHistory(s.history);
}

function renderHistory(items) {
    const list = $('history');
    list.replaceChildren(...(items.length ? items.map((h) => el('li', { className: h.ok ? 'ok' : 'bad' }, el('span', { className: 'muted', textContent: `${when(h.at)}  ` }), h.message))
        : [el('li', { className: 'muted', textContent: 'Nothing sent yet.' })]));
}

async function scan() {
    const box = $('files');
    box.replaceChildren(el('p', { className: 'muted', textContent: 'Looking…' }));
    const list = await hub.scan();
    if (!list.length) {
        box.replaceChildren(el('p', { className: 'empty', textContent: 'No recorded data found. Play with the Companion or Collector addon on, log out, then scan again. If the game is somewhere unusual, use Add folder.' }));
        return;
    }
    box.replaceChildren(...list.map(card));
}

function card(f) {
    const i = f.info;
    const facts = i ? [`${i.builds.join(', ') || 'No supported game build'}`, ...Object.entries(i.totals).filter(([, n]) => n).map(([k, n]) => `${n.toLocaleString()} ${k}`)].join(' · ') : f.error;
    const status = f.error ? 'Cannot be sent' : f.uploadedAt && !f.changed ? `Already sent ${when(f.uploadedAt)}` : f.changed ? 'New since the last send' : '';
    const button = el('button', { textContent: f.uploadedAt && !f.changed ? 'Send again' : 'Send', disabled: !!f.error || !!i?.empty });
    const msg = el('span', { className: 'muted' });
    button.onclick = async () => {
        button.disabled = true;
        msg.textContent = 'Sending…';
        try {
            const r = await hub.upload(f.id);
            msg.textContent = `Sent ${r.observations} observations for review.`;
            msg.className = 'ok';
        } catch (e) {
            msg.textContent = cleanError(e);
            msg.className = 'bad';
        }
        button.disabled = false;
    };
    return el('div', { className: 'card' },
        el('div', { className: 'row' }, el('strong', { textContent: `${f.install} · ${f.account} · ${f.addon}` }), el('span', { className: 'muted small', textContent: `${size(f.size)} · saved ${when(f.modified)}` })),
        el('p', { className: f.error ? 'bad' : 'muted', textContent: facts }),
        el('div', { className: 'row' }, button, msg, el('span', { className: 'muted small', textContent: status })));
}

const cleanError = (e) => String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

$('scan').onclick = scan;
$('addFolder').onclick = async () => { renderState(await hub.addFolder()); scan(); };
$('saveSettings').onclick = async () => {
    const msg = $('settingsMsg');
    try {
        const token = $('token').value.trim();
        const s = await hub.save({ site: $('site').value, auto: $('auto').checked, ...(token ? { token } : {}) });
        $('token').value = '';
        renderState(s);
        msg.textContent = 'Saved.';
        msg.className = 'ok';
    } catch (e) { msg.textContent = cleanError(e); msg.className = 'bad'; }
};
$('test').onclick = async () => {
    const msg = $('settingsMsg');
    msg.textContent = 'Checking…';
    try { msg.textContent = await hub.test(); msg.className = 'ok'; } catch (e) { msg.textContent = cleanError(e); msg.className = 'bad'; }
};
hub.on('history', renderHistory);
hub.on('rescan', scan);
hub.state().then((s) => { renderState(s); scan(); });
