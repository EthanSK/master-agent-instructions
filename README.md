# Master Agent Instructions

One skill for how your agent replies in writing and live Voice. Choose the instructions you want. Your agent reads each skill where it’s installed.

[![Master Agent Instructions • A fleet above the horizon](site/art/card.png)](https://ethansk.github.io/master-agent-instructions/)

Try the examples and choose skills at [ethansk.github.io/master-agent-instructions](https://ethansk.github.io/master-agent-instructions/).

## Set Up

You need Node 22 or later and Git.

```sh
git clone https://github.com/EthanSK/master-agent-instructions.git
cd master-agent-instructions
node scripts/master.mjs setup
```

Setup lists the skills you can add, shows what will change, then waits for your yes. It puts its own copy in `~/.codex/skills`, so you can delete this download afterwards.

You can also ask your agent.

> Set up Master Agent Instructions from https://github.com/EthanSK/master-agent-instructions. Read its README first. Run setup with --dry-run, show me what would change, then ask before you run it for real.

Setup is made for Codex. The skill also works in [other agents](references/setup.md#other-folders) that read `SKILL.md` files.

### If You're an Agent

1. Download this into a new temporary folder.
2. Read [setting up](references/setup.md). It covers every option, other folders and how to undo each change.
3. Run setup with `--dry-run`. Show the user the plan and what each skill needs.
4. Wait for a yes. Then run the same command with `--yes` in place of `--dry-run`.

## What Changes

- One new folder for each skill you add
- A few lines at the end of `~/.codex/AGENTS.md`, so your agent uses the skill in every chat. Add `--no-startup` to leave the file alone
- A private record of what was added, in `~/.codex/master-agent-instructions`

Skills you already have stay as they are, including links and older versions. So does everything else in `AGENTS.md`, including your startup order. An update never replaces a file you've edited.

Skills you add come from the exact version listed in `catalog.json`. Setup never runs anything from them.

## Find a Skill

Your agent runs this when it needs to. You can run it too.

```sh
node ~/.codex/skills/master-agent-instructions/scripts/master.mjs find "make replies easier to scan"
```

Use `list` instead of `find` to see your installed communication skills. Leave both out to see everything it can do.

## Private Skills

You can [include private communication skills](references/finding-skills.md#add-folders-to-every-search). The search runs on your computer, and the list is never saved. Your agent sees the skills that fit, like anything else in your chat. The website only has the public skills in `catalog.json`.

## Why It's a Separate Skill

Every skill stays in its own project, with its own instructions and updates. This one only finds them, so nothing has to move and nothing is written twice.

## Work on It

There's nothing to install.

```sh
npm run preview   # Open the site at http://127.0.0.1:4747/master-agent-instructions/. It updates when you save
npm run build     # Build docs/ from catalog.json
npm run check     # Say if docs/ is out of date
npm test
```

[AGENTS.md](AGENTS.md) says where everything is and how to update the catalogue.

## Licence

Free to use and change, but not to sell. See [the licence](LICENSING.md). Linked projects have their own licences.

Made by Ethan S-K

## Upgrading from version 1

The old name was `master-agent-skill`. The new version only routes communication requests. Your other skills keep working independently.

1. In the old installation, run `node scripts/master.mjs status`. If startup is on, note this so you can explicitly enable it again.
2. For a copy made by setup, run `node scripts/master.mjs remove master-agent-skill`. This keeps a backup and leaves the other skills installed. For a linked or manual checkout, run `node scripts/master.mjs startup off`, then move the old link or checkout outside your skills folder. Update any manual startup references yourself.
3. Follow the setup instructions above. Setup reuses the existing private state folder, including edits, install records and startup choices. If you want startup back on, run `node scripts/master.mjs startup on` in the new installation. Use the same custom folder options throughout.
