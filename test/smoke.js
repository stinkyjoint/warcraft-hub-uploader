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
const CHARACTER = 'Madeupname-Somerealm'; // in the Companion's settings; it must never reach the window or the site either
const companion = (table) => `WHGuideAccount = { ["chars"] = { ["${CHARACTER}"] = { ["level"] = 12 } } }\n${table ? `WHCompanionCollectorDB = ${table}\n` : ''}`;
const TABLE = SAMPLE.slice(SAMPLE.indexOf('{')).replace('Jitters', 'Marshal McBride');

(async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'whu-smoke-'));
    const folder = (account) => {
        const vars = path.join(tmp, 'game', '_forever_', 'WTF', 'Account', account, 'SavedVariables');
        fs.mkdirSync(vars, { recursive: true });
        return vars;
    };
    const files = { collector: path.join(folder(SECRET), 'WarcraftHubCollector.lua'), companion: path.join(folder(SECRET), 'WHCompanion.lua') };
    fs.writeFileSync(files.collector, SAMPLE);
    fs.writeFileSync(files.companion, companion(TABLE));
    fs.writeFileSync(path.join(folder('111#1'), 'WHCompanion.lua'), companion('')); // nothing recorded, so not listed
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
    const env = { ...process.env, WHU_SMOKE: JSON.stringify({ site: `http://127.0.0.1:${server.address().port}`, secrets: [SECRET, CHARACTER], shot, result, files,
        // What the game saves while automatic sending is on: new facts in both files at once, then only a changed setting.
        saves: [{ collector: SAMPLE.replace('= 5', '= 6'), companion: companion(TABLE.replace('= 5', '= 6')) }, { companion: companion(TABLE.replace('= 5', '= 6')).replace('12', '13') }] }) };
    const child = spawn(electron, [path.join(__dirname, 'smoke-app.js'), `--user-data-dir=${data}`], { env, stdio: 'ignore' });
    const exit = await new Promise((r) => { const t = setTimeout(() => { child.kill(); r('timeout'); }, 60_000); child.on('exit', (c) => { clearTimeout(t); r(c); }); });
    server.close();

    const out = fs.existsSync(result) ? JSON.parse(fs.readFileSync(result, 'utf8')) : { ok: false, error: `no result (${exit})` };
    const bodies = received.filter((r) => r.url === '/api/uploader/collector').map((r) => r.body);
    const sentTable = (table) => `WarcraftHubCollectorDB = ${table}\n`;
    const checks = {
        windowRan: out.ok,
        found: JSON.stringify(out.steps?.found) === '["Account 1 Collector","Account 1 Companion"]',
        defaultSite: out.defaultSite === 'https://warcrafthub.com',
        privateNamesHidden: out.steps?.leaks === false,
        sent: JSON.stringify(out.steps?.sent) === '[2,2]',
        collectorFileSentWhole: bodies[0] === SAMPLE,
        onlyTheRecordedTableSentFromCompanion: bodies[1] === sentTable(TABLE),
        tokenSent: received.length > 0 && received.every((r) => r.auth === `Bearer whu_${'a'.repeat(40)}`),
        privateNamesNeverSent: ![SECRET, CHARACTER, 'WHGuideAccount'].some((name) => received.some((r) => r.body.includes(name) || r.url.includes(name))),
        remembered: out.steps?.after === true,
        bothSentAutomatically: bodies.slice(2, 4).sort().join('|') === [SAMPLE.replace('= 5', '= 6'), sentTable(TABLE.replace('= 5', '= 6'))].sort().join('|'),
        unchangedNotSentAgain: bodies.length === 4,
    };
    console.log(JSON.stringify(checks, null, 1), out.error || '');
    console.log('screenshot:', shot);
    process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
})();
