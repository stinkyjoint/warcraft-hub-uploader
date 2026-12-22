'use strict';
// Test only, never packaged: starts the real app, drives its window for test/smoke.js, then quits.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

require('../src/lib/find').likelyRoots = () => []; // never look at the real game folder
const run = JSON.parse(process.env.WHU_SMOKE);

app.on('browser-window-created', (_e, win) => win.webContents.once('did-finish-load', async () => {
    const out = { ok: false };
    try {
        out.defaultSite = await win.webContents.executeJavaScript('hub.state().then((s) => s.site)');
        out.steps = await win.webContents.executeJavaScript(`(async () => {
            const steps = {};
            steps.saved = (await hub.save({ site: ${JSON.stringify(run.site)}, token: 'whu_${'a'.repeat(40)}' })).hasToken;
            steps.ping = await hub.test();
            const list = await hub.scan();
            steps.found = list.length;
            steps.account = list[0] && list[0].account;
            steps.leaksAccount = JSON.stringify(list).includes(${JSON.stringify(run.secret)});
            steps.sent = (await hub.upload(list[0].id)).observations;
            steps.after = (await hub.scan())[0].uploadedAt !== null;
            return steps;
        })()`);
        await new Promise((r) => setTimeout(r, 400));
        fs.writeFileSync(run.shot, (await win.webContents.capturePage()).toPNG());
        out.ok = true;
    } catch (e) { out.error = String(e.message || e); }
    fs.writeFileSync(run.result, JSON.stringify(out));
    app.quit();
}));

require(path.join(__dirname, '..', 'src', 'main.js'));
