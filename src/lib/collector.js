'use strict';
const { parse, LuaError } = require('./luaTable');

const MAX_BYTES = 10 * 1024 * 1024; // the site's limit
const BUILDS = [[/^1\.60\.\d+\.\d+$/, 'Forever'], [/^12\.\d+\.\d+\.\d+$/, 'Retail']];
const KINDS = ['npcs', 'quests', 'vendors', 'trainers', 'recipes', 'objects', 'loot'];

/**
 * Checks that text is a Warcraft Hub Collector file and counts what is in it. Nothing is evaluated.
 * The site checks it again; this is so a wrong file is caught before anything leaves the computer.
 */
function inspect(text) {
    if (Buffer.byteLength(text) > MAX_BYTES) throw new Error('The file is larger than the site accepts (10 MB).');
    let parsed;
    try {
        parsed = parse(text.replace(/^﻿/, ''));
    } catch (e) {
        if (e instanceof LuaError) throw new Error('This is not a readable Collector file.');
        throw e;
    }
    const db = parsed.data;
    if (parsed.name !== 'WarcraftHubCollectorDB' || db.version !== 1 || !/^[0-9a-f]{10,20}$/.test(String(db.collector || ''))) {
        throw new Error('This is not a Warcraft Hub Collector file.');
    }
    const builds = [];
    const totals = Object.fromEntries(KINDS.map((k) => [k, 0]));
    let skipped = 0;
    for (const [build, data] of Object.entries(db.builds || {})) {
        const game = (BUILDS.find(([re]) => re.test(build)) || [])[1];
        if (!game || typeof data !== 'object') { skipped++; continue; }
        builds.push(`${game} ${build}`);
        for (const k of KINDS) totals[k] += Object.keys(data[k] || {}).length;
    }
    return { builds, skippedBuilds: skipped, totals, empty: !builds.length || !Object.values(totals).some(Boolean) };
}

module.exports = { inspect, MAX_BYTES };
