# Finding skills

Read this when a search needs more than its first answer.

## Read the results

```text
node <skill-dir>/scripts/master.mjs find "<what the user wants to do>" --json
```

| Field | Meaning |
| --- | --- |
| `installed` | Skills this computer can use now, best match first |
| `otherProjects` | Skills that belong to another project on this computer |
| `available` | Public skills that aren't installed |
| `file` | The real skill file to read, after following links |
| `folder` | Where relative links inside that skill start |
| `matched` | Words from the request that matched |
| `source` | The kind of folder it was found in |
| `insideSkill` | The skill that contains this one, if any |
| `alsoAt` | Links to the same file. They are not separate copies |
| `sameName` | Separate files that use the same name |

Use a skill from `otherProjects` only for work on that project. It can assume tools and files that don't exist anywhere else.

## When two skills share a name

- If `identical` is true, use the first one.
- If it's false, the versions differ. Use the first one, because it is in the more specific folder. Tell the user where the other one is so they can keep the right version.

Don't merge, delete or link the copies yourself.

## When nothing fits

1. Search again with the main noun or the name of the app, file type or service.
2. Look at `available`. If a public skill fits, tell the user what it does and offer to add it. Follow [setting up](setup.md) after they agree.
3. If there is still nothing, do the work without a skill. Don't stretch one that doesn't fit.

## When a skill is missing

`node <skill-dir>/scripts/master.mjs list` shows installed communication skills.

These folders are searched in this order. Missing ones are skipped.

1. `.agents/skills`, `.codex/skills` and `.claude/skills` in the current folder and each folder above it, up to the repository
2. The skills folder this copy was set up in, normally `~/.codex/skills`
3. `~/.codex/skills`, `~/.agents/skills` and `~/.claude/skills`
4. `/etc/codex/skills`
5. Folders given with `--look-in <folder>`
6. Folders in the private list below

Links are followed and skills inside other skills are included. Folders named `tests`, `examples` or `templates` inside a skill are skipped, because their skill files are samples.

Skills from app plugins aren't searched. The app already shows the ones that are turned on, and its plugin cache can hold old or disabled versions.

## Add folders to every search

When the user wants more folders searched every time, add them to `roots.json` in the `master-agent-instructions` folder inside their Codex folder, normally `~/.codex/master-agent-instructions/roots.json`.

```json
{
  "communication": ["my-tone"],
  "folders": ["~/shared-skills"],
  "workspaces": ["~/Projects"]
}
```

- `communication` adds local communication skills by their declared names. By default, only skills from the public catalogue appear.
- `folders` are searched like any other skills folder.
- `workspaces` hold separate project checkouts. Each project's own skills appear under `otherProjects`.

Use full paths or paths that start with `~/`. This file is private. Keep it out of repositories.

## Without Node

Use the skills the app already lists. If the right one isn't there, look for `SKILL.md` files in the folders above and read only the name and description at the top until one fits. Then read that file in full.

## How it stays private

Every search reads the skill folders again. Nothing is saved, and searching never uses the network. The results are only in the conversation, so the privacy rule in [SKILL.md](../SKILL.md#keep-installed-skills-private) applies to them.
