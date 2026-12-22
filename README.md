# Warcraft Hub Uploader

A small Windows app that finds the game data recorded by the Warcraft Hub Companion or Collector addon and sends it to [Warcraft Hub](https://warcrafthub.com), where it is used to improve NPC, quest, vendor and loot data.

## What it reads
- It looks for `WarcraftHubCollector.lua` and `WHCompanion.lua` under `WTF\Account\<account>\SavedVariables` in the usual World of Warcraft folders, plus any folder you add.
- Those are the only game files it opens. They are read as data and never run. Links are not followed, and recorded data over 10 MB is refused.
- `WHCompanion.lua` also holds the Companion's settings and your character names. The app takes out only the recorded table, `WHCompanionCollectorDB`, and ignores the rest. The code that does this is [`src/lib/companion.js`](src/lib/companion.js).
- It reads the names of your account folders to find the file. They are shown as "Account 1", "Account 2" and are never sent.

## What it sends
- The text of `WarcraftHubCollector.lua`, or only the recorded table from `WHCompanion.lua`, and your upload token, to the site address in Settings. Nothing else.
- That text holds the game facts the addon recorded, such as NPC names, map positions where you met them, quests, vendor stock and loot. It also holds a random ID, made once per saved file, so the same data is not counted twice.
- Uploads are linked to the Warcraft Hub account that made the token.
- Automatic sending is off by default. When on, it sends about 15 seconds after the game saves new recorded data, while the app is open.

## How your token is kept
- You create it on the site's [Collector page](https://warcrafthub.com/collector) and can revoke it there.
- It is stored encrypted for your Windows account. If Windows cannot encrypt it, it is kept only until you close the app.
- The site address must be `https` (plain `http` works only for this computer). Redirects are refused, so the token cannot be passed to another site.

Settings and recent activity are stored in `%APPDATA%\Warcraft Hub Uploader`.

## Check a download
Releases are built by GitHub from the code in this repository. The app is not code signed, so Windows SmartScreen will warn about it.

Compare the file with `SHA256SUMS.txt` in the same release:

```powershell
Get-FileHash .\WarcraftHubUploader-1.2.0.exe -Algorithm SHA256
```

To confirm that GitHub built it from this repository, use the [GitHub CLI](https://cli.github.com):

```powershell
gh attestation verify .\WarcraftHubUploader-1.2.0.exe --repo stinkyjoint/warcraft-hub-uploader
```

## Run it from the code
Needs Node.js 22.12 or newer.

```powershell
npm ci
npm start
```

- `npm test` checks the file reader, folder finder, address rules and upload call.
- `npm run smoke` runs the real window with made-up files and a fake site. It does not look at your game folder.
- `npm run dist` builds the portable `.exe` in `dist`.

## Licence
[MIT](LICENSE). Not affiliated with or endorsed by Blizzard Entertainment.
