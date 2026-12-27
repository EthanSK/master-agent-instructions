#!/usr/bin/env node
// Master Agent Instructions's one command.
//
// Agents run `node scripts/master.mjs find "<request>"` to find the skill that
// fits. People run `node scripts/master.mjs setup` once from a download to set it
// up. Run it with no command to see everything it can do.
//
// This file stays small so an older Node can read it and show a clear message.
// The rest is loaded after the check. It is plain JavaScript instead of
// TypeScript because it has to run from a clean download on every version of
// Node 22, with no build or install step. — Claude Opus 5.6

const [major] = process.versions.node.split('.').map(Number)

if (major < 22) {
  console.error(`Master Agent Instructions needs Node 22 or later. This is Node ${process.versions.node}.`)
  process.exitCode = 1
} else {
  const { runCli } = await import('./lib/cli.mjs')
  process.exitCode = await runCli(process.argv.slice(2))
}
