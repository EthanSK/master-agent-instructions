// Every explanation on the page, written once.
//
// page.mjs prints these in the Help section. The small ? buttons beside controls
// open the same text, so an answer can't say one thing in Help and another next
// to the control. The text is HTML written here, never anything a visitor typed.
// — Claude Opus 5.6

/** Runs a command from the copy that setup installed. — Claude Opus 5.6 */
const run = command => `node ~/.codex/skills/master-agent-instructions/scripts/master.mjs ${command}`

/** @type {{id: string, title: string, text: string[], command?: string}[]} */
export const HELP = [
  {
    id: 'matching',
    title: 'How It Finds a Skill',
    text: [
      'It compares your words with the name and description of each skill. Try it here with the public communication skills.',
      'Your agent then reads the descriptions and chooses. A skill you name yourself always comes first.'
    ]
  },
  {
    id: 'pins',
    title: 'Chat Titles and Pins',
    text: [
      'Response Preferences names chats. What’s Next helps you review pinned chats in Voice. For automatic pinning and placement, your agent needs separate instructions and access to the sidebar.'
    ]
  },
  {
    id: 'already-installed',
    title: 'Skills You Already Have',
    text: ['They stay exactly as they are, including links and older versions. Setup only adds a skill when you don’t have one with that name.']
  },
  {
    id: 'private-skills',
    title: 'Your Private Skills',
    text: [
      // Careful with “never uploaded” here. The search never uses the network, but its
      // results are part of the chat, and the chat goes to whoever runs the agent's model.
      'Include your own communication skills in <code>roots.json</code>. The search runs on your computer. Your agent sees the skills that fit, like anything else in your chat. This page can’t see any of them.',
      'The skill also tells your agent to keep them out of commits, web searches and public pages.'
    ]
  },
  {
    id: 'every-chat',
    title: 'Use It in Every Chat',
    text: [
      'This adds a few marked lines to the end of <code>AGENTS.md</code>, so Codex knows to use the skill for written replies and live Voice. The lines say that everything else in the file comes first.',
      'If the file already mentions <code>master-agent-instructions</code>, it’s left as it is.'
    ]
  },
  {
    id: 'codex-folder',
    title: 'Codex Folder',
    text: ['Leave this empty if you use the normal folder, <code>~/.codex</code>. If you have more than one, enter the one to set up. Each folder keeps its own skills and startup lines.']
  },
  {
    id: 'own-setup',
    title: 'Skills With Their Own Setup',
    text: ['These belong to an app, a plugin or a project, so a copy of the skill alone wouldn’t work. The link opens the project at the version listed here. Follow its setup steps.']
  },
  {
    id: 'edited-skills',
    title: 'Skills You’ve Edited',
    text: ['An update only changes files you haven’t touched. If you and the new version changed the same file, the whole skill stays as it is and setup names the file.']
  },
  {
    id: 'updates',
    title: 'Updates',
    text: [
      'Your agent checks for a new version of Master Agent Instructions at most once a week, and asks before installing it. Tell it to stop if you don’t want that.',
      'This updates the skills you added.'
    ],
    command: run('update')
  },
  {
    id: 'other-agents',
    title: 'Other Agents',
    text: ['Setup is made for Codex. The skill also works in other agents that read <code>SKILL.md</code> files. This sets it up for Claude Code.'],
    command: 'node scripts/master.mjs setup --skills-dir ~/.claude/skills --startup-file ~/.claude/CLAUDE.md'
  },
  {
    id: 'turning-it-off',
    title: 'Turning It Off',
    text: ['This takes the lines out of <code>AGENTS.md</code> and leaves the rest of the file as it was. To remove the skill too, use <code>remove master-agent-instructions</code> in place of <code>startup off</code>. Skills you added with it stay.'],
    command: run('startup off')
  }
]
