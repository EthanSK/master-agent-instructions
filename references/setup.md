# Setting up

Read this before adding, updating or removing skills, or changing the startup lines.

`<skill-dir>` means the folder that holds `SKILL.md`. Setup needs Node 22 or later, and Git to download skills.

## Always show the plan first

Every command that changes files accepts `--dry-run`. It runs all the checks, prints what would change and stops.

1. Run the command with `--dry-run`.
2. Show the user the plan in plain words. Include what the new skills need, such as an app or an account.
3. Wait for a yes.
4. Run the preview again. If the plan changed, show it and ask again. Otherwise replace `--dry-run` with `--yes`.

Each run makes a fresh plan. The installer checks the plan again before writing. If it stops because something changed, preview the change again.

## Commands

```text
node <skill-dir>/scripts/master.mjs catalog "<words>"     See public skills
node <skill-dir>/scripts/master.mjs add <skills>          Add skills and everything they need
node <skill-dir>/scripts/master.mjs update [skills]       Update skills added this way
node <skill-dir>/scripts/master.mjs remove <skills>       Move added skills out of the skills folder
node <skill-dir>/scripts/master.mjs startup on|off        Use Master Agent Instructions in every chat, or stop
node <skill-dir>/scripts/master.mjs status                See what's set up, and where
```

For the first setup, run this from a fresh download.

```text
git clone https://github.com/EthanSK/master-agent-instructions.git
cd master-agent-instructions
node scripts/master.mjs setup [skills]
```

Setup copies the skill into the Codex skills folder, so the download can be deleted afterwards. Someone who prefers to keep a Git checkout can clone straight into the skills folder and run the same command there. Setup then uses that checkout and doesn't make a copy.

## What gets written

| Place | What changes |
| --- | --- |
| `~/.codex/skills/<skill>` | One new folder for each added skill |
| `~/.codex/AGENTS.md` | A few marked lines at the end, unless startup is off |
| `~/.codex/master-agent-instructions` | A private record of what was added, and removed skills |

- A skill that was already there is left as is, even if it's a link or an older version.
- Added files come from the exact commit in `catalog.json`. Nothing in them is run.
- A missing requirement, the wrong operating system or a failed download stops the whole setup before anything is written.

## Skills with their own setup

Some catalogue skills belong to an app, a plugin or a project. The command prints a link for those. Open it, read the project's instructions and follow them with the user. Don't copy the skill folder by itself, because it won't work without the rest of the project.

## Edits are kept

`update` compares each file with the version that was added.

- Files nobody changed are updated.
- Files the user changed or deleted stay that way.
- If the user and the new version changed the same file, the whole skill is left as is and the files are listed. Tell the user what differs and let them choose. To take the new version, `remove` the skill and `add` it again. Their folder is kept, so their edits can be copied across.

When the user has approved a newer commit than the one in the catalogue, use `update <skill> --revision <full-commit>`. Review the changes first. The commit must come from that skill's own repository. It stays until the catalogue lists a different one.

## Startup lines

The lines in `AGENTS.md` tell Codex to use this skill when a request could need one. They go at the end and say that everything else in the file comes first. Never move them above the user's instructions.

Setup leaves the file alone when it already mentions `master-agent-instructions`, when the user edited the added lines, or when they turned startup off. `startup off` puts the file back as it was. `--no-startup` skips the lines during setup, and later setups remember that choice.

Codex reads `AGENTS.override.md` instead when that file has text in it. Setup says so. Ask the user before adding the lines there with `--startup-file`.

## Other folders

- `--codex-home <folder>` uses another Codex folder. `CODEX_HOME` works too. Each folder has its own skills, startup lines and record.
- `--skills-dir <folder>` puts skills somewhere else, such as `~/.agents/skills` or another agent's skills folder.
- `--startup-file <file>` adds the lines to another instructions file.

An installed copy keeps using the folders and instructions file it was set up with, so later commands don't need these options. Codex and another agent can both be set up. This adds a copy for Claude Code.

```text
node scripts/master.mjs setup --skills-dir ~/.claude/skills --startup-file ~/.claude/CLAUDE.md
```

## Update Master Agent Instructions

Follow [weekly public updates](public-updates.md) to check, offer and record an update. After the user approves a commit, download it into a new temporary folder and run its own setup.

```text
node <temporary-download>/scripts/master.mjs setup --dry-run
```

Setup compares the installed files the same way `update` does, so local edits stay. Show the plan, wait for a yes, then run it with `--yes`. If this copy is a Git checkout, update the checkout as that guide describes.

## Undo

- `remove <skills>` moves the folders to `~/.codex/master-agent-instructions/removed`. Move a folder back to restore it.
- `remove master-agent-instructions` also removes the startup lines. Skills added with it stay.
