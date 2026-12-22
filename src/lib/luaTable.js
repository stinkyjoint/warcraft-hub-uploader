'use strict';
// A strict reader for the data-only Lua table the game writes to SavedVariables. It never evaluates anything:
// strings, numbers, true/false/nil and nested tables are the whole grammar; anything else is an error.

const MAX_DEPTH = 8;

class LuaError extends Error {}

function parse(source) {
    let i = 0;
    const s = source;

    const fail = (why) => { throw new LuaError(`${why} (at ${i})`); };

    function skip() {
        for (;;) {
            while (i < s.length && /\s/.test(s[i])) i++;
            if (s.startsWith('--', i)) {
                while (i < s.length && s[i] !== '\n') i++;
            } else {
                return;
            }
        }
    }

    function string() {
        const quote = s[i++];
        let out = '';
        while (i < s.length && s[i] !== quote) {
            if (s[i] === '\\') {
                i++;
                const c = s[i++];
                const map = { n: '\n', t: '\t', r: '\r', '\\': '\\', '"': '"', "'": "'", '\n': '\n' };
                if (c in map) out += map[c];
                else if (/\d/.test(c)) {
                    let digits = c;
                    while (digits.length < 3 && /\d/.test(s[i] || '')) digits += s[i++];
                    out += String.fromCharCode(parseInt(digits, 10));
                } else fail('Unknown escape');
            } else {
                out += s[i++];
            }
        }
        if (s[i] !== quote) fail('Unterminated string');
        i++;
        return out;
    }

    function value(depth) {
        skip();
        const c = s[i];
        if (c === '{') return table(depth + 1);
        if (c === '"' || c === "'") return string();
        const m = /^-?(?:0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+)/.exec(s.slice(i, i + 40));
        if (m) { i += m[0].length; return Number(m[0]); }
        for (const [word, v] of [['true', true], ['false', false], ['nil', null]]) {
            if (s.startsWith(word, i) && !/\w/.test(s[i + word.length] || '')) { i += word.length; return v; }
        }
        return fail('Unexpected value');
    }

    function table(depth) {
        if (depth > MAX_DEPTH) fail('Nested too deeply');
        i++; // {
        const out = {};
        let next = 1;
        for (;;) {
            skip();
            if (s[i] === '}') { i++; return out; }
            if (i >= s.length) fail('Unterminated table');
            let key;
            if (s[i] === '[') {
                i++;
                key = value(depth);
                skip();
                if (s[i++] !== ']') fail('Expected ]');
                skip();
                if (s[i++] !== '=') fail('Expected =');
                out[key] = value(depth);
            } else {
                const m = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(s.slice(i, i + 80));
                if (m) { i += m[0].length; out[m[1]] = value(depth); } else { out[next++] = value(depth); }
            }
            skip();
            if (s[i] === ',' || s[i] === ';') i++;
        }
    }

    skip();
    const name = /^([A-Za-z_]\w*)\s*=/.exec(s.slice(i, i + 80));
    if (!name) fail('Not a saved variables file');
    i += name[0].length;
    const data = value(0);
    skip();
    if (i < s.length) fail('Extra content after the table');
    return { name: name[1], data };
}

module.exports = { parse, LuaError };
