# Master Agent Skill

One skill that points to all my others. Ask your agent for something, and it finds the skill that fits and opens it where it's already installed.

[![A green switchboard with a coral cord plugged into one lit socket](site/art/card.png)](https://ethansk.github.io/master-agent-skill/)

Search all the public skills at [ethansk.github.io/master-agent-skill](https://ethansk.github.io/master-agent-skill/).

## Set Up

You need Node 22 or later and Git.

```sh
git clone https://github.com/EthanSK/master-agent-skill.git
cd master-agent-skill
node scripts/master.mjs setup
```

Setup lists the skills you can add, shows what will change, then waits for your yes. It puts its own copy in `~/.codex/skills`, so you can delete this download afterwards.

You can also ask your agent.

> Set up Master Agent Skill from https://github.com/EthanSK/master-agent-skill. Read its README first. Run setup with --dry-run, show me what would change, then ask before you run it for real.

Setup is made for Codex. The skill also works in [other agents](references/setup.md#other-folders) that read `SKILL.md` files.

### If You're an Agent

1. Download this into a new temporary folder.
2. Read [setting up](references/setup.md). It covers every option, other folders and how to undo each change.
3. Run setup with `--dry-run`. Show the user the plan and what each skill needs.
4. Wait for a yes. Then run the same command with `--yes` in place of `--dry-run`.

## What Changes

- One new folder for each skill you add
- A few lines at the end of `~/.codex/AGENTS.md`, so your agent uses the skill in every chat. Add `--no-startup` to leave the file alone
- A private record of what was added, in `~/.codex/master-agent-skill`

Skills you already have stay as they are, including links and older versions. So does everything else in `AGENTS.md`, including your startup order. An update never replaces a file you've edited.

Skills you add come from the exact version listed in `catalog.json`. Setup never runs anything from them.

## Find a Skill

Your agent runs this when it needs to. You can run it too.

```sh
node ~/.codex/skills/master-agent-skill/scripts/master.mjs find "make replies easier to scan"
```

Use `list` instead of `find` to see every skill you have. Leave both out to see everything it can do.

## Private Skills

It finds your private skills too. The search runs on your computer, and the list is never saved. Your agent sees the skills that fit, like anything else in your chat. The website only has the public skills in `catalog.json`.

## Why It's a Separate Skill

Every skill stays in its own project, with its own instructions and updates. This one only finds them, so nothing has to move and nothing is written twice.

## Work on It

There's nothing to install.

```sh
npm run preview   # Open the site at http://127.0.0.1:4747/master-agent-skill/. It updates when you save
npm run build     # Build docs/ from catalog.json
npm run check     # Say if docs/ is out of date
npm test
```

[AGENTS.md](AGENTS.md) says where everything is and how to update the catalogue.

## Licence

Free to use and change, but not to sell. See [the licence](LICENSING.md). Linked projects have their own licences.

Made by Ethan S-K
