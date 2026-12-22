'use strict';
const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { findFiles, likelyRoots } = require('./lib/find');
const { inspect, MAX_BYTES } = require('./lib/collector');
const { siteOrigin, ping, send } = require('./lib/upload');

const DEFAULTS = { site: 'https://warcrafthub.com', roots: [], auto: false, token: null, uploaded: {}, history: [] };
let settingsFile;
let settings;
let files = new Map(); // id -> { path, ... }; the window only ever sees ids, never asks for a path
let win;
let watchers = [];
let autoTimer;
let tokenInMemory = null; // when the system cannot encrypt, the token is kept until the app closes

function load() {
    try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) }; } catch { settings = { ...DEFAULTS }; }
}
function save() {
    fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2), { mode: 0o600 });
}
function getToken() {
    if (tokenInMemory) return tokenInMemory;
    if (!settings.token || !safeStorage.isEncryptionAvailable()) return null;
    try { return safeStorage.decryptString(Buffer.from(settings.token, 'base64')); } catch { return null; }
}
function setToken(token) {
    tokenInMemory = null;
    settings.token = null;
    if (!token) return;
    if (safeStorage.isEncryptionAvailable()) settings.token = safeStorage.encryptString(token).toString('base64');
    else tokenInMemory = token;
}
function log(message, ok = true) {
    settings.history = [{ at: new Date().toISOString(), ok, message }, ...settings.history].slice(0, 30);
    save();
    win?.webContents.send('history', settings.history);
}

function scan() {
    const found = findFiles([...likelyRoots(), ...settings.roots]);
    files = new Map();
    const accounts = {};
    return found.map((f) => {
        const id = crypto.createHash('sha1').update(f.file).digest('hex').slice(0, 12);
        accounts[f.install] = accounts[f.install] || {};
        accounts[f.install][f.account] = accounts[f.install][f.account] || `Account ${Object.keys(accounts[f.install]).length + 1}`;
        files.set(id, f.file);
        const st = fs.statSync(f.file);
        let info = null; let error = null; let hash = null;
        try {
            const text = readCollector(f.file);
            info = inspect(text);
            hash = crypto.createHash('sha256').update(text).digest('hex');
        } catch (e) { error = e.message; }
        // The account folder's own name stays on this computer: it identifies the Battle.net account.
        return { id, install: f.install, account: accounts[f.install][f.account], size: st.size, modified: st.mtime.toISOString(), info, error,
            uploadedAt: hash && settings.uploaded[id]?.hash === hash ? settings.uploaded[id].at : null, changed: !!hash && settings.uploaded[id]?.hash !== hash };
    });
}

function readCollector(file) {
    const st = fs.statSync(file);
    if (st.size > MAX_BYTES) throw new Error('The file is larger than the site accepts (10 MB).');
    return fs.readFileSync(file, 'utf8');
}

async function uploadOne(id) {
    const file = files.get(id);
    if (!file) throw new Error('Scan again, that file is no longer listed.');
    const token = getToken();
    if (!token) throw new Error('Add your token under Settings first.');
    const text = readCollector(file);
    const info = inspect(text);
    if (info.empty) throw new Error('There is nothing recorded in this file yet. Play with the addon on, then log out.');
    const result = await send(siteOrigin(settings.site), token, text);
    settings.uploaded[id] = { hash: crypto.createHash('sha256').update(text).digest('hex'), at: new Date().toISOString() };
    log(`Sent ${result.observations} observations${result.skipped_builds ? ` (${result.skipped_builds} unsupported builds skipped)` : ''}.`);
    return result;
}

function rewatch() {
    watchers.forEach((w) => w.close());
    watchers = [];
    if (!settings.auto) return;
    for (const [id, file] of files) {
        try {
            watchers.push(fs.watch(file, () => {
                clearTimeout(autoTimer);
                // The game finishes writing a moment after the first change; wait for it to settle.
                autoTimer = setTimeout(() => uploadOne(id).catch((e) => log(e.message, false)).finally(() => win?.webContents.send('rescan')), 15_000);
            }));
        } catch { /* a file that vanished is picked up at the next scan */ }
    }
}

function publicState() {
    return { site: settings.site, auto: settings.auto, hasToken: !!getToken(), roots: settings.roots, history: settings.history, encrypted: safeStorage.isEncryptionAvailable(), version: app.getVersion() };
}

function wire() {
    ipcMain.handle('state', () => publicState());
    ipcMain.handle('scan', () => { const list = scan(); rewatch(); return list; });
    ipcMain.handle('save', (_e, v) => {
        if (typeof v.site === 'string') { settings.site = siteOrigin(v.site); }
        if (typeof v.auto === 'boolean') settings.auto = v.auto;
        if (typeof v.token === 'string') setToken(v.token.trim());
        save();
        rewatch();
        return publicState();
    });
    ipcMain.handle('test', async () => {
        const token = getToken();
        if (!token) throw new Error('Add your token first.');
        const r = await ping(siteOrigin(settings.site), token);
        return `Connected as ${r.account}.`;
    });
    ipcMain.handle('addFolder', async () => {
        const r = await dialog.showOpenDialog(win, { title: 'Choose the World of Warcraft folder (or _retail_ / _forever_)', properties: ['openDirectory'] });
        if (!r.canceled && r.filePaths[0] && !settings.roots.includes(r.filePaths[0])) { settings.roots.push(r.filePaths[0]); save(); }
        return publicState();
    });
    ipcMain.handle('removeFolder', (_e, folder) => { settings.roots = settings.roots.filter((r) => r !== folder); save(); return publicState(); });
    ipcMain.handle('upload', async (_e, id) => {
        try { return await uploadOne(String(id)); } catch (e) { log(e.message, false); throw e; }
    });
    ipcMain.handle('open', (_e, url) => { if (typeof url === 'string' && /^https?:\/\//.test(url)) shell.openExternal(url); });
}

function createWindow() {
    win = new BrowserWindow({
        width: 860, height: 640, minWidth: 640, minHeight: 480, backgroundColor: '#0b1114', title: 'Warcraft Hub Uploader',
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.removeMenu();
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
app.whenReady().then(() => {
    settingsFile = path.join(app.getPath('userData'), 'settings.json');
    load();
    wire();
    createWindow();
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
