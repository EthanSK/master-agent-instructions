// Loaded before the command by sandbox.mjs. It makes piped input look like a
// terminal, so a test can answer the setup questions. — Claude Opus 5.6
process.stdin.isTTY = true
process.stdout.isTTY = true
