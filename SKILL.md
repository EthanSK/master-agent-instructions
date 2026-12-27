---
name: master-agent-instructions
description: Use for how an agent communicates in writing and live Voice. Find installed instructions for formatting replies, chat titles, spoken answers, missed dictation and conversation preferences. Also use to manage these skills.
---

# Master Agent Instructions

Use this for communication only. Follow startup order first. For written replies, open the installed `response-preferences` if available. In an active Voice call, open `voice-mode-skill` if available. Use their own guidance to decide which supporting skills apply. Skip skills already loaded. For unrelated work, follow the host’s usual skill selection.

This skill is an index. Every other skill keeps its own folder, instructions and owner. Don't move them, copy them or restate them here.

`<skill-dir>` means the folder that holds this file.

## Continuous improvement

Improve this skill when a verified lesson justifies it, such as a request that should have found a different skill. Fix the cause where it lives. If a skill was missed because its description is unclear, that description needs the change, not this index. Follow the user's own guidance for improving skills when they have it. Otherwise explain the change and ask before making it.

## Skill usage announcement

Whenever this skill or a skill it finds is used, tell the user in commentary before taking any action it directs. Name the skill and briefly say why it applies. Follow the announcement format in the user's own instructions if there is one, and keep any exceptions for silent use.

## Find the right skill

1. Follow the startup instructions first. They decide the order, any required skills and who owns each topic. A skill the user names always wins.
2. When the right skill is already clear from the request or the skills you can see, use it and skip the search.
3. Otherwise, search with a short description of the work.

   ```text
   node <skill-dir>/scripts/master.mjs find "<what the user wants to do>" --json
   ```

4. Read the descriptions under `installed`. The search compares words, so the first result isn't always right. Choose the fewest skills that cover the request, or none if nothing fits.
5. Open the `file` of each skill you chose and follow it. Links inside it start from that skill's `folder`.

Search again when the work changes. Don't load the full list to choose one skill.

When nothing fits, a skill seems to be missing, two results share a name, or Node isn't available, read and follow [finding skills](references/finding-skills.md) before going further.

## Keep installed skills private

Names, descriptions and paths of installed skills can describe private work. Use them only to help the user in this conversation. Never put them in commits, issues, web searches, published pages or messages to anyone else. Only the skills in `catalog.json` are public.

## Set up, add, update or remove skills

Before changing which skills are installed, read and follow [setting up](references/setup.md). Show the user the plan from `--dry-run` and wait for a yes before running the same command with `--yes`. Adding a skill never runs anything from it.

## Chat titles

Before naming or renaming a chat, use the title instructions the user already has. The skill or guide named in their startup instructions owns titles.

When the startup instructions don't cover titles and `response-preferences` is installed, read and follow `references/chat-titles/guide.md` in that skill's folder. When neither is available, leave titles to the app.

## Weekly updates

On first use in a task, read and follow [weekly public updates](references/public-updates.md). It checks for a new version of this skill at most once a week.

- Offer an update and wait for an explicit yes. Setting up this skill isn't approval for later updates.
- Respect an opt-out. If the user doesn't want these checks, turn them off as that guide describes.
- Never overwrite local edits. For an installed copy, use the [safe update](references/setup.md#update-master-agent-instructions), which compares every file first.
- Never edit a plugin cache. Use the app's own plugin updates there.
- After installing an update, briefly tell the user what changed. When nothing changed, say nothing.

## User preferences

Preferences about which skills to use, and in what order, belong in the user's own instructions. Read them there. Never save them in this skill's folder, because it is public and gets replaced by updates.
