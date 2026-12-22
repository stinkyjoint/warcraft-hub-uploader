'use strict';
// Test only, never packaged: starts the real app, drives its window for test/smoke.js, then quits.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

require('../src/lib/find').likelyRoots = () => []; // never look at the real game folder
const run = JSON.parse(process.env.WHU_SMOKE);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Automatic sending waits 15 seconds for the game to finish writing. Shorten only that wait.
const realTimeout = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => realTimeout(fn, ms === 15_000 ? 300 : ms, ...args);

app.on('browser-window-created', (_e, win) => win.webContents.once('did-finish-load', async () => {
    const out = { ok: false };
    try {
        out.defaultSite = await win.webContents.executeJavaScript('hub.state().then((s) => s.site)');
        out.steps = await win.webContents.executeJavaScript(`(async () => {
            const steps = {};
            steps.saved = (await hub.save({ site: ${JSON.stringify(run.site)}, token: 'whu_${'a'.repeat(40)}' })).hasToken;
            steps.ping = await hub.test();
            const list = await hub.scan();
            steps.found = list.map((f) => f.account + ' ' + f.addon);
            steps.leaks = ${JSON.stringify(run.secrets)}.some((name) => JSON.stringify(list).includes(name));
            steps.sent = [];
            for (const f of list) steps.sent.push((await hub.upload(f.id)).observations);
            steps.after = (await hub.scan()).every((f) => f.uploadedAt !== null);
            await hub.save({ auto: true });
            return steps;
        })()`);
        for (const save of run.saves) {
            for (const [addon, text] of Object.entries(save)) fs.writeFileSync(run.files[addon], text);
            await wait(1500);
        }
        fs.writeFileSync(run.shot, (await win.webContents.capturePage()).toPNG());
        out.ok = true;
    } catch (e) { out.error = String(e.message || e); }
    fs.writeFileSync(run.result, JSON.stringify(out));
    app.quit();
}));

require(path.join(__dirname, '..', 'src', 'main.js'));
