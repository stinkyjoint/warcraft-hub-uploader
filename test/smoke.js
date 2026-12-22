'use strict';
// Runs the real window with made-up files and a fake site: node test/smoke.js
// Never looks at the real game folder (see smoke-app.js) and uses its own settings folder.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const electron = require('electron');

const SECRET = '999#1'; // stands in for an account folder name; it must never reach the window or the site
const SAMPLE = `WarcraftHubCollectorDB = { ["version"] = 1, ["collector"] = "0123456789abcdef",
  ["builds"] = { ["1.60.1.71427"] = { ["npcs"] = { [288] = { ["name"] = "Jitters" } }, ["vendors"] = { [288] = { [159] = 5 } } } } }`;

(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whu-smoke-'));
    const vars = path.join(tmp, 'game', '_forever_', 'WTF', 'Account', SECRET, 'SavedVariables');
    fs.mkdirSync(vars, { recursive: true });
    fs.writeFileSync(path.join(vars, 'WarcraftHubCollector.lua'), SAMPLE);
    const data = path.join(tmp, 'data');
    fs.mkdirSync(data);
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ roots: [path.join(tmp, 'game')] }));

    const received = [];
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
            received.push({ url: req.url, auth: req.headers.authorization, body });
            res.setHeader('Content-Type', 'application/json');
            res.end(req.url.includes('ping') ? '{"ok":true,"account":"Tester"}' : '{"ok":true,"observations":2}');
        });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));

    const result = path.join(tmp, 'result.json');
    const shot = path.join(tmp, 'window.png');
    const env = { ...process.env, WHU_SMOKE: JSON.stringify({ site: `http://127.0.0.1:${server.address().port}`, secret: SECRET, shot, result }) };
    const child = spawn(electron, [path.join(__dirname, 'smoke-app.js'), `--user-data-dir=${data}`], { env, stdio: 'ignore' });
    const exit = await new Promise((r) => { const t = setTimeout(() => { child.kill(); r('timeout'); }, 60_000); child.on('exit', (c) => { clearTimeout(t); r(c); }); });
    server.close();

    const out = fs.existsSync(result) ? JSON.parse(fs.readFileSync(result, 'utf8')) : { ok: false, error: `no result (${exit})` };
    const upload = received.find((r) => r.url === '/api/uploader/collector');
    const checks = {
        windowRan: out.ok,
        found: out.steps?.found === 1,
        defaultSite: out.defaultSite === 'https://warcrafthub.com',
        accountHidden: out.steps?.account === 'Account 1' && out.steps?.leaksAccount === false,
        sent: out.steps?.sent === 2 && !!upload,
        bodyIsOnlyTheFile: upload?.body === SAMPLE,
        tokenSent: upload?.auth === `Bearer whu_${'a'.repeat(40)}`,
        accountFolderNeverSent: !received.some((r) => r.body.includes(SECRET) || r.url.includes(SECRET)),
        remembered: out.steps?.after === true,
    };
    console.log(JSON.stringify(checks, null, 1), out.error || '');
    console.log('screenshot:', shot);
    process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
})();
