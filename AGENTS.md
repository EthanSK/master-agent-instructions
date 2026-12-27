# Working on Master Agent Instructions

These instructions are for changing this project. To set it up for someone, follow [README.md](README.md#if-youre-an-agent) instead.

It's one skill that finds instructions for written replies and live Voice, with its own installer and website. [SKILL.md](SKILL.md) is what agents follow once it's installed.

## Commands

| Command | What it does |
| --- | --- |
| `npm run preview` | Serves the site at <http://127.0.0.1:4747/master-agent-instructions/>. The open page updates by itself after each save |
| `npm run build` | Builds `docs/` from `catalog.json`. GitHub Pages serves `docs/` from `main`, so commit both |
| `npm run check` | Fails when `docs/` is out of date |
| `npm test` | Runs every test |
| `node scripts/build.mjs --art` | Rebuilds the share card and icons with ImageMagick 7 after artwork changes |

It needs Node 22 or later and has no dependencies. Keep it that way, because it runs from a clean download.

## Where Everything Is

- `catalog.json` is the only list of public skills. It supplies the website and installer. The illustrative conversations live in `site/examples.mjs`. Don't write a skill's details anywhere else.
- `scripts/lib` is the code that gets installed with the skill. Setup copies the whole folder, so website code belongs in `site`.
- `match.mjs`, `selection.mjs` and `setup-command.mjs` in `scripts/lib` also run in the browser. They can't import Node modules.
- `references` holds what agents read when they need more than `SKILL.md`.
- `site` is the source of the website. `docs` is built from it, so never edit `docs` by hand.
- `site/help.mjs` holds every explanation on the page. The `?` buttons and Help both show it.

- Agentic System owns the footer. Run `node scripts/footer.mjs` to regenerate the offline fallback in `site/footer.json` from the same file the live page uses.

## Update the Catalogue

Use the GitHub CLI with a signed-in account. A full refresh checks the communication skills reviewed for setup in `scripts/refresh.mjs`. Check each new source and installation requirements there before adding support. To refresh only an existing project's entries, use `node scripts/refresh.mjs --update <repository>` in place of the full refresh below. Use `node scripts/refresh.mjs --replay` to check the published versions without changing any pins.

1. Run `node scripts/refresh.mjs` and save what it prints to a file in `.tmp`. Printing straight into `catalog.json` empties that file before it can be read.
2. Compare the two. Read any new description, and check that a skill marked `install` really works on its own.
3. Replace `catalog.json`, then run `npm run build` and `npm test`.

## Rules

- This repository is public. Never add the name, description, link or folder of a private skill, or anything else about someone's computer. This includes tests, examples and comments. Tests make up their own skills and use pretend home folders in `.tmp`.
- Other skills stay in their own projects. Point to them. Don't copy their instructions here.
- Setup never changes a skill it didn't add, a file someone edited, or the order of their startup instructions. It shows a plan and waits for a yes before it writes anything.
- Never run anything from a downloaded skill.

## Before Finishing

1. Run `npm run build`, `npm run check` and `npm test`.
2. After a change to the page, look at it in a real browser on a wide and a small screen. The tests use a stand-in that can't see the page.
