'use strict';
// The Warcraft Hub Companion saves its settings, your character names and the recorded game data in one file.
// This takes out the recorded table only. Everything else is stepped over: never kept, shown or sent.

const TABLE = 'WHCompanionCollectorDB';

/**
 * Returns the recorded table written as a Collector file, or null when the file has none.
 * Nothing is evaluated, and a table name inside a string, comment or other table never counts.
 */
function extract(text) {
    const s = text;
    let i = s.charCodeAt(0) === 0xFEFF ? 1 : 0;
    const fail = () => { throw new Error('This is not a readable Companion file.'); };

    function comment() {
        if (/^--\[=*\[/.test(s.slice(i, i + 20))) fail(); // the game never writes these
        while (i < s.length && s[i] !== '\n') i++;
    }
    function space() {
        for (;;) {
            while (i < s.length && /\s/.test(s[i])) i++;
            if (!s.startsWith('--', i)) return;
            comment();
        }
    }
    function string() {
        const quote = s[i++];
        while (i < s.length && s[i] !== quote) i += s[i] === '\\' ? 2 : 1;
        if (i >= s.length) fail();
        i++;
    }
    function table() {
        let depth = 0;
        while (i < s.length) {
            const c = s[i];
            if (c === '"' || c === "'") { string(); continue; }
            if (c === '-' && s[i + 1] === '-') { comment(); continue; }
            if (c === '[' && (s[i + 1] === '[' || s[i + 1] === '=')) fail(); // nor these
            i++;
            if (c === '{') depth++;
            else if (c === '}' && --depth === 0) return;
        }
        fail();
    }

    let found = null;
    for (;;) {
        space();
        if (i >= s.length) return found;
        const name = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(s.slice(i, i + 120));
        if (!name) fail();
        i += name[0].length;
        space();
        const start = i;
        if (s[i] === '{') table();
        else if (s[i] === '"' || s[i] === "'") string();
        else {
            while (i < s.length && !/[\s"'{}]/.test(s[i])) i++; // a number, true, false or nil
            if (i === start) fail();
        }
        if (name[1] === TABLE) found = s[start] === '{' ? `WarcraftHubCollectorDB = ${s.slice(start, i)}\n` : null;
    }
}

module.exports = { extract };
