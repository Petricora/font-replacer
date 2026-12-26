# Font Replacer

Firefox extension (Manifest V3, TypeScript, no framework). See README.md for what it does and for all commands.

## Before you finish

Run `npm run typecheck`, `npm test`, `npm run test:browser` and `npm run lint`.

## Rules

- Only ever change `font-family` on pages, never size, spacing or color.
- Put every font name through `cssString` before it goes into CSS. This is what stops a typed name from injecting styles.
- Never save anything from private windows to disk. Mozilla's policy forbids it.
- Only `src/storage.ts` may use `browser.storage`.
- Don't add permissions, network requests or runtime dependencies without asking.
- Never suggest that users weaken tracking protection.

## Easy to get wrong

- Websites can't see installed fonts when fingerprinting protection is on, but the popup can. Always ask the page whether a font works.
- `monospace, monospace` in the CSS is deliberate: it stops Firefox shrinking code.
- Firefox may find a font only on the second try, so check again before calling it missing.
- `extension/js`, `extension/fonts` and `extension/LICENSE` are generated. Don't edit them.

## Style

- Use plain HTML and CSS, and native controls where possible.
- Keep interface text short, and say what to do next.
