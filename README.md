# Font Replacer

A Firefox extension that shows any website's body text, headings and code in the fonts you choose, remembered for each site.

> Based on [Reading Font Switcher](https://github.com/bemica/reading-font-switcher) by Mica Beneke (GPL-3.0-or-later). This is a modified version: it was ported from ClojureScript to TypeScript in December 2026, and gained separate heading and code fonts.

Only typefaces change. Layout, colors and icons stay as the site designed them.

| Field | Changes |
|---|---|
| **Headings** | Headings of every level |
| **Body text** | Paragraphs, lists, quotes, captions and tables |
| **Code** | Code blocks, inline code, keyboard keys, files and diffs on GitHub, and CodeMirror 6 editors (GitHub's file editor is one) |

Once you choose a body font, **Apply to** sets how much of the site gets it:

- **Paragraphs and lists**: the text in the table above.
- **Paragraphs, lists and text boxes**: also boxes for longer text, such as comments. Single-line fields, such as search boxes, keep the site's font.
- **Whole page, including menus**: also all other text that the site gives no font of its own. Try this if a site's text doesn't change.

Two side effects are possible. Headings that a site doesn't style itself can pick up the body font when they sit inside a list, table or quote, or when it applies to the whole page. Code can get slightly larger on sites that never set its size.

Some sites show code in ordinary text elements, which can't be recognized in general. There, code keeps the site's own font, or gets the body font.

Content embedded from other pages, such as some comment boxes and videos, keeps its own fonts.

## Using it

1. Open a website, then open Font Replacer from the toolbar.
2. Choose a font for **Headings**, **Body text** or **Code**. The page changes immediately, and the site is remembered.

Each list offers:

- **Site's own**: the font the site normally uses. Choose it to undo a change.
- **Browser default**: the fonts set in your browser's own settings.
- **Included**: the reading fonts below.
- **Your fonts**: other fonts you use on any site. Those the current site can't show are greyed out.
- **Other font…**: type the name of any font installed on your device.

**Reset fonts** brings back the site's own fonts for all three.

The gear opens the settings, where you can choose a light or dark theme, and see or remove the sites you have chosen fonts for.

Firefox keeps extensions out of private windows unless you allow them: open `about:addons`, choose **Font Replacer**, and set **Run in Private Windows** to **Allow**.

The included fonts work on every website, and cover Latin-alphabet languages:

| Font | Good for |
|---|---|
| **OpenDyslexic** | Some readers with dyslexia; letters are weighted at the bottom |
| **Atkinson Hyperlegible** | Low vision; very distinct letter shapes |
| **Atkinson Hyperlegible Mono** | Code; the monospaced version of Atkinson Hyperlegible |

### If a font isn't found

- Use the *family* name. Windows: **Settings → Personalization → Fonts**. macOS: **Font Book**. Linux: `fc-list : family`.
- Private windows and Strict tracking protection can hide fonts that you installed yourself from websites. Included fonts and fonts that came with your system still work there. So does any font that you make a default in your browser's settings: choose it under **Browser default**.

### If the popup says it isn't running on the page

Reload the page. If that doesn't help, it's probably a page that extensions can't change, such as Firefox's own pages and its add-on store.

## Privacy

Nothing is collected or sent anywhere. Your choices, including the names of the sites you made them for, are stored on your device. If you allow the extension in private windows, choices made there are only kept in memory, and are forgotten once you close all private windows.

A website can notice that its fonts were changed, and which ones you chose for it. It can't see your choices for other sites.

## Development

You need Node.js 24.12 or later and Firefox 142 or later.

```sh
npm install
npm run build
```

To try it, open `about:debugging#/runtime/this-firefox` in Firefox, choose **Load Temporary Add-on** and pick `extension/manifest.json`. Firefox removes it again when you close the browser.

| Command | What it does |
|---|---|
| `npm run dev` | Rebuilds whenever a source file changes |
| `npm start` | Opens a separate Firefox with the last build, and reloads it after each rebuild |
| `npm run typecheck` | Checks types |
| `npm test` | Runs the unit tests |
| `npm run test:browser` | Builds, then tests the extension in headless Firefox |
| `npm run lint` | Runs Mozilla's extension linter on the last build |
| `npm run package` | Builds a zip in `web-ext-artifacts/` |

On Linux, the browser tests need the DejaVu and Liberation fonts. The tests also run on GitHub, on Windows and Linux: open the **Actions** tab, choose **Test**, then **Run workflow**.

If the browser tests can't find Firefox, set the `FIREFOX` environment variable to the path of its executable.

## License

[GPL-3.0-or-later](LICENSE). The included fonts are separate works under the [SIL Open Font License 1.1](https://openfontlicense.org/), and each one's license ships next to its files:

- **OpenDyslexic** by Abbie Gonzalez
- **Atkinson Hyperlegible** by the Braille Institute of America, Inc.
- **Atkinson Hyperlegible Mono** by The Atkinson Hyperlegible Mono Project Authors
