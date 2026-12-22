'use strict';
const fs = require('fs');
const path = require('path');

// The only file names ever matched, and the addon that saves each one.
const FILES = { 'WarcraftHubCollector.lua': 'Collector', 'WHCompanion.lua': 'Companion' };

/** Folders where World of Warcraft is usually installed, on every drive letter that exists. */
function likelyRoots(env = process.env) {
    const out = [];
    for (const drive of 'CDEFG') {
        if (!fs.existsSync(`${drive}:\\`)) continue;
        for (const p of ['Program Files (x86)\\World of Warcraft', 'Program Files\\World of Warcraft', 'Games\\World of Warcraft', 'World of Warcraft', 'Blizzard\\World of Warcraft']) {
            out.push(`${drive}:\\${p}`);
        }
    }
    for (const k of ['ProgramFiles', 'ProgramFiles(x86)']) if (env[k]) out.push(path.join(env[k], 'World of Warcraft'));
    return [...new Set(out)];
}

function isDir(p) {
    try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

/**
 * Finds the files above in WTF/Account/<account>/SavedVariables under each root. A root can be the game
 * folder (holding _retail_, _forever_ ...) or one of those folders itself.
 * @returns {{install:string, account:string, addon:string, file:string}[]}
 */
function findFiles(roots) {
    const found = [];
    const seen = new Set();
    for (const root of roots) {
        if (!isDir(root)) continue;
        const installs = isDir(path.join(root, 'WTF'))
            ? [root]
            : fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.startsWith('_')).map((d) => path.join(root, d.name));
        for (const install of installs) {
            const accounts = path.join(install, 'WTF', 'Account');
            if (!isDir(accounts)) continue;
            for (const account of fs.readdirSync(accounts, { withFileTypes: true })) {
                if (!account.isDirectory() || account.name === 'SavedVariables') continue;
                for (const [name, addon] of Object.entries(FILES)) {
                    const file = path.join(accounts, account.name, 'SavedVariables', name);
                    let real;
                    try {
                        const st = fs.lstatSync(file);
                        if (!st.isFile()) continue; // links are not followed
                        real = fs.realpathSync(file);
                    } catch { continue; }
                    if (seen.has(real)) continue;
                    seen.add(real);
                    found.push({ install: path.basename(install), account: account.name, addon, file: real });
                }
            }
        }
    }
    return found;
}

module.exports = { findFiles, likelyRoots };
