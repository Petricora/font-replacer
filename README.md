# Font Replacer

A Firefox extension that shows any website's body text in a font you choose, remembered for each site.

> Based on [Reading Font Switcher](https://github.com/bemica/reading-font-switcher) by Mica Beneke (GPL-3.0-or-later). This is a modified version: it was ported from ClojureScript to TypeScript in December 2026.

Only the typeface of paragraphs, lists, quotes, captions and tables changes. Layout, sizes, colours, headings, code and icons stay as the site designed them.

## Using it

1. Open a website, then open Font Replacer from the toolbar (on Android: **⋮ → Extensions**).
2. Type the name of a font installed on your device and press **Apply**, or pick an included font.

**Reset site** brings back the site's own font.

The included fonts work everywhere, including Android, and cover Latin-alphabet languages:

| Font | Good for |
|---|---|
| **OpenDyslexic** | Some readers with dyslexia; letters are weighted at the bottom |
| **Atkinson Hyperlegible** | Low vision; very distinct letter shapes |
| **Lexend** | Easy reading; wide letter spacing |
| **Literata** | Long-form reading; a serif designed for screens |

### If a font isn't found

- Use the *family* name. Windows: **Settings → Personalization → Fonts**. macOS: **Font Book**. Linux: `fc-list : family`.
- Private windows and Strict tracking protection hide some installed fonts from websites. The included fonts still work there.

### If the popup says it isn't running on the page

Reload the page. Tabs opened before the extension was installed don't have it yet. Firefox's own pages and its add-on store can't be changed.

## Privacy

Nothing is collected or sent anywhere. Your choices, including the names of the sites you made them for, are stored on your device. If you allow the extension in private windows, choices made there are stored too.

## Development

You need Node.js 24.12 or later and Firefox 140 or later.

```sh
npm install
npm run build
```

To try it, open `about:debugging#/runtime/this-firefox` in Firefox, choose **Load Temporary Add-on** and pick `extension/manifest.json`.

| Command | What it does |
|---|---|
| `npm run dev` | Rebuilds whenever a source file changes |
| `npm start` | Opens a separate Firefox with the extension loaded, and reloads it after each rebuild |
| `npm run typecheck` | Checks types |
| `npm test` | Runs the unit tests |
| `npm run test:browser` | Builds, then tests the extension in headless Firefox |
| `npm run lint` | Runs Mozilla's extension linter |
| `npm run package` | Builds a zip in `web-ext-artifacts/` |

If the browser tests can't find Firefox, set the `FIREFOX` environment variable to the path of its executable.

## License

[GPL-3.0-or-later](LICENSE). The included fonts are separate works under the [SIL Open Font License 1.1](https://openfontlicense.org/), and each one's license ships next to its files:

- **OpenDyslexic** by Abbie Gonzalez
- **Atkinson Hyperlegible** by the Braille Institute of America, Inc.
- **Lexend** by The Lexend Project Authors
- **Literata** by The Literata Project Authors
