'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { parse } = require('../src/lib/luaTable');
const { inspect } = require('../src/lib/collector');
const { extract } = require('../src/lib/companion');
const { findFiles } = require('../src/lib/find');
const { siteOrigin, ping, send } = require('../src/lib/upload');

// Made up for these tests; not from anyone's game.
const SAMPLE = `
WarcraftHubCollectorDB = {
    ["version"] = 1, -- a comment
    ["collector"] = "0123456789abcdef",
    ["builds"] = {
        ["1.60.1.71427"] = {
            ["npcs"] = { [288] = { ["name"] = "Jitters -- not a comment", ["pins"] = { ["1431:18.1:54.4"] = true } } },
            ["vendors"] = { [288] = { [159] = 5, }, },
            ["quests"] = { [5] = { ["starts"] = { ["npc:288"] = true } } },
        },
        ["5.5.0.1"] = { ["npcs"] = {} },
    },
}
`;

// The same facts inside a Companion save file, laid out the way the game writes it. The character is made up.
const TABLE = SAMPLE.trim().replace(/^WarcraftHubCollectorDB = /, '');
const PRIVATE = `WHGuideAccount = {
["chars"] = {
["Madeupname-Somerealm"] = {
["note"] = "quote \\" brace } WHCompanionCollectorDB = { [\\"version\\"] = 1 } \\\\",
["single"] = '} " {',
["WHCompanionCollectorDB"] = {
["trap"] = "Madeupname",
},
["ratio"] = -1.5e-05,
},
}, -- } WHCompanionCollectorDB = { "Madeupname" }
}`;
const COMPANION = `\r\n${PRIVATE}\r\nWHCompanionCollectorDB = ${TABLE}\r\nWHGuideDB = {\r\n["owner"] = "Madeupname",\r\n}\r\n`;

test('only the recorded table is taken from a Companion file', () => {
    const text = extract(COMPANION);
    assert.equal(text, `WarcraftHubCollectorDB = ${TABLE}\n`);
    assert.ok(COMPANION.includes('Madeupname') && !text.includes('Madeupname'));
    assert.deepEqual(inspect(text), inspect(SAMPLE));
    assert.equal(extract(`\ufeff${COMPANION}`), text);
    assert.equal(extract(COMPANION.replaceAll('\r\n', '\n')), text);
});

test('a Companion file without recorded data gives nothing, and a damaged one is refused', () => {
    assert.equal(extract(PRIVATE), null, 'the name inside a string, a comment or another table does not count');
    assert.equal(extract(`${PRIVATE}\nWHCompanionCollectorDB = nil\n`), null);
    assert.equal(extract('WHGuideName = "WHCompanionCollectorDB = {}"\nWHGuideCount = 3\n'), null);
    assert.equal(extract(''), null);
    for (const broken of [COMPANION.slice(0, -5), COMPANION.replace('["trap"] = "Madeupname",', '["trap"] = "Madeupname,'), 'WHCompanionCollectorDB = {', 'os.execute("calc")', 'X = [[ } ]]', '--[[ x ]]']) {
        assert.throws(() => extract(broken), /not a readable Companion file/);
    }
    // Anything that is not plain data inside the recorded table is still refused by the reader behind it.
    assert.throws(() => inspect(extract('WHCompanionCollectorDB = { ["version"] = os.time() }')), /not a readable/);
});

test('the reader understands the saved format and never runs code', () => {
    const { name, data } = parse(SAMPLE);
    assert.equal(name, 'WarcraftHubCollectorDB');
    assert.equal(data.builds['1.60.1.71427'].npcs[288].name, 'Jitters -- not a comment');
    assert.throws(() => parse('X = { ["a"] = os.execute("calc") }'));
    assert.throws(() => parse('X = {} os.execute("calc")'));
    assert.throws(() => parse('X = ' + '{'.repeat(12) + '}'.repeat(12)));
});

test('inspect accepts a collector file and counts it', () => {
    const info = inspect(SAMPLE);
    assert.deepEqual(info.builds, ['Forever 1.60.1.71427']);
    assert.equal(info.skippedBuilds, 1);
    assert.equal(info.totals.npcs, 1);
    assert.equal(info.empty, false);
});

test('inspect refuses other files', () => {
    assert.throws(() => inspect('SomeOtherAddonDB = { ["version"] = 1 }'), /not a Warcraft Hub Collector/);
    assert.throws(() => inspect('this is not lua {'), /not a readable/);
    assert.throws(() => inspect(SAMPLE.replace('"version"] = 1', '"version"] = 2')), /not a Warcraft Hub Collector/);
    assert.equal(inspect(SAMPLE.replace('1.60.1.71427', '5.5.0.1')).empty, true);
});

test('only the two addon files are found, under the right folders', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'whu-'));
    const vars = (install, account) => { const d = path.join(root, install, 'WTF', 'Account', account, 'SavedVariables'); fs.mkdirSync(d, { recursive: true }); return d; };
    fs.writeFileSync(path.join(vars('_forever_', '111#1'), 'WarcraftHubCollector.lua'), SAMPLE);
    fs.writeFileSync(path.join(vars('_forever_', '111#1'), 'WHCompanion.lua'), COMPANION);
    fs.writeFileSync(path.join(vars('_forever_', '111#1'), 'WHCompanion.lua.bak'), COMPANION);
    fs.writeFileSync(path.join(vars('_forever_', '111#1'), 'Details.lua'), 'secret = 1');
    fs.writeFileSync(path.join(vars('_retail_', '222#1'), 'OtherAddon.lua'), 'x = 1');
    fs.mkdirSync(path.join(root, 'Interface'));
    const found = findFiles([root, path.join(root, '_forever_'), path.join(root, 'nope')]);
    assert.deepEqual(found.map((f) => [f.install, f.addon, path.basename(f.file)]), [
        ['_forever_', 'Collector', 'WarcraftHubCollector.lua'],
        ['_forever_', 'Companion', 'WHCompanion.lua'],
    ], 'listed once even when the folder is given twice');
    fs.rmSync(root, { recursive: true, force: true });
});

test('the site address must be https, or this computer', () => {
    assert.equal(siteOrigin('https://warcrafthub.com/anything'), 'https://warcrafthub.com');
    assert.equal(siteOrigin('http://127.0.0.1:8000'), 'http://127.0.0.1:8000');
    assert.throws(() => siteOrigin('http://warcrafthub.com'), /https/);
    assert.throws(() => siteOrigin('https://user:pw@warcrafthub.com'), /name or password/);
    assert.throws(() => siteOrigin('not a url'));
});

test('upload sends the token and text, reports site errors, and never follows a redirect', async () => {
    const seen = [];
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
            seen.push({ url: req.url, auth: req.headers.authorization, body });
            res.setHeader('Content-Type', 'application/json');
            if (req.url === '/api/uploader/ping') { res.end('{"ok":true,"account":"Tester"}'); return; }
            if (body === 'bad') { res.statusCode = 422; res.end('{"ok":false,"error":"Nope."}'); return; }
            if (body === 'moved') { res.statusCode = 302; res.setHeader('Location', 'http://example.invalid/'); res.end(); return; }
            res.end('{"ok":true,"observations":3}');
        });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const origin = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await ping(origin, 'whu_x')).account, 'Tester');
    assert.equal((await send(origin, 'whu_x', 'hello')).observations, 3);
    assert.equal(seen[1].auth, 'Bearer whu_x');
    assert.equal(seen[1].body, 'hello');
    await assert.rejects(send(origin, 'whu_x', 'bad'), /Nope\./);
    await assert.rejects(send(origin, 'whu_x', 'moved'), /Could not reach/);
    server.close();
});
