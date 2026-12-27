// Runs the real setup command from a fresh download into a pretend home folder.
// Run with `node --test tests/setup.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, realpathSync, rmSync, utimesSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import { test } from 'node:test'
import { MASTER_FILES } from '../scripts/lib/master-package.mjs'
import { HELP } from '../site/help.mjs'
import { makeSandbox, writeSkillText } from './helpers/sandbox.mjs'

const SKILLS = 'home/.codex/skills'
const STATE = 'home/.codex/master-agent-instructions'
const AGENTS = 'home/.codex/AGENTS.md'

/** Runs the command written in the added lines, the way someone would paste it into a terminal. — Claude Opus 5.6 */
function pasteCommandFrom(box, file) {
  const command = box.read(file).match(/run: (.+) -->/)[1]
  const pasted = spawnSync('/bin/sh', ['-c', `${command} --yes`], { cwd: box.project, env: { ...box.env, PATH: dirname(process.execPath) }, encoding: 'utf8' })
  assert.equal(pasted.status, 0, pasted.stderr)
}

test('setup adds everything chosen, then works without the download', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  box.publish(skill('response-preferences'), {
    'SKILL.md': writeSkillText('response-preferences', 'Make replies easy to scan.'),
    'references/style.md': 'Keep it short.\n',
    'scripts/check.py': { text: 'print("ok")\n', executable: true }
  })
  const before = box.snapshot()

  const preview = box.run(folder, ['setup', 'response-preferences', '--dry-run'])
  assert.equal(preview.code, 0, preview.err)
  assert.match(preview.out, /Will be added\n {2}~\/\.codex\/skills\/master-agent-instructions\n {2}~\/\.codex\/skills\/response-preferences\n/)
  assert.match(preview.out, /~\/\.codex\/AGENTS\.md will be created with a few lines/)
  assert.match(preview.out, /Nothing was changed/)
  assert.deepEqual(box.snapshot(), before)

  const setup = box.run(folder, ['setup', 'response-preferences', '--yes'])
  assert.equal(setup.code, 0, setup.err)
  assert.match(setup.out, /Done\. Start a new chat to use it\./)
  assert.equal(box.read(`${SKILLS}/response-preferences/references/style.md`), 'Keep it short.\n')
  assert.match(box.snapshot(`${SKILLS}/response-preferences`)[`${SKILLS}/response-preferences/scripts/check.py`], /^755 /)
  assert.match(box.read(AGENTS), /read `~\/\.codex\/skills\/master-agent-instructions\/SKILL\.md`/)
  assert.deepEqual(readdirSync(box.temporary), [])

  rmSync(dirname(folder), { recursive: true })
  const installed = join(box.codexHome, 'skills/master-agent-instructions')
  const found = box.run(installed, ['find', 'make my replies easy to scan', '--json'])
  assert.equal(found.code, 0, found.err)
  const [best] = JSON.parse(found.out).installed
  assert.equal(best.name, 'response-preferences')
  assert.equal(best.file, realpathSync(join(box.codexHome, 'skills/response-preferences/SKILL.md')))
  assert.equal(best.folder, dirname(best.file))
})

test('only the files an agent needs are installed', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  box.write('download/master-agent-instructions/tests/example.test.mjs', '')
  box.write('download/master-agent-instructions/docs/index.html', '')
  assert.equal(box.run(folder, ['setup', '--yes']).code, 0)
  const paths = Object.keys(box.snapshot(`${SKILLS}/master-agent-instructions`)).map(path => path.slice(`${SKILLS}/master-agent-instructions/`.length))
  assert.deepEqual(paths.filter(path => !MASTER_FILES.some(kept => path === kept || path.startsWith(`${kept}/`) || kept.startsWith(`${path}/`))), [])
  for (const kept of MASTER_FILES) assert.ok(paths.includes(kept), kept)
})

test('setting up again changes nothing and asks nothing', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  box.publish(skill('whats-next'), { 'SKILL.md': writeSkillText('whats-next') })
  assert.equal(box.run(folder, ['setup', 'whats-next', '--yes']).code, 0)
  const before = box.snapshot()
  const again = box.run(folder, ['setup', 'whats-next'])
  assert.equal(again.code, 0, again.err)
  assert.match(again.out, /Already up to date\n {2}master-agent-instructions\n {2}whats-next\n/)
  assert.match(again.out, /Nothing to change/)
  assert.deepEqual(box.snapshot(), before)
})

test('without a yes or anyone to ask, setup stops after the plan', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  const before = box.snapshot()
  const result = box.run(folder, ['setup'])
  assert.equal(result.code, 1)
  assert.match(result.out, /Run it again with --yes to go ahead/)
  assert.deepEqual(box.snapshot(), before)
})

test('someone at a terminal can pick skills by number', async t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  box.publish(skill('whats-next'), { 'SKILL.md': writeSkillText('whats-next') })
  const declined = await box.runWithAnswers(folder, ['setup'], [{ question: 'Return for none: ', answer: '' }, { question: '(y/N) ', answer: 'n' }])
  assert.equal(declined.code, 1, declined.err)
  assert.deepEqual(box.snapshot(), {})

  const closed = await box.runWithAnswers(folder, ['setup'], [{ question: 'Return for none: ', answer: '' }, { question: '(y/N) ', answer: null }])
  assert.equal(closed.code, 1, closed.err)
  assert.deepEqual(box.snapshot(), {})

  const number = (await box.runWithAnswers(folder, ['setup'], [{ question: 'Return for none: ', answer: null }])).out.match(/(\d+)\. whats-next/)[1]
  const accepted = await box.runWithAnswers(folder, ['setup'], [{ question: 'Return for none: ', answer: number }, { question: '(y/N) ', answer: 'y' }])
  assert.equal(accepted.code, 0, accepted.err)
  assert.equal(accepted.answered, 2)
  assert.ok(box.exists(`${SKILLS}/whats-next/SKILL.md`))
})

test('a change made while the question is open stops everything', async t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  const result = await box.runWithAnswers(folder, ['setup'], [
    { question: 'Return for none: ', answer: '' },
    { question: '(y/N) ', answer: () => box.write(AGENTS, 'Written just now.\n') && 'y' }
  ])
  assert.equal(result.code, 1)
  assert.match(result.err, /Something changed while this was waiting, so nothing was written/)
  assert.equal(box.read(AGENTS), 'Written just now.\n')
  assert.ok(!box.exists(SKILLS))
})

test('skills that a choice needs are added with it', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  const needed = ['response-preferences', 'whats-next', 'learned-user-preferences']
  for (const id of ['voice-mode-skill', ...needed]) box.publish(skill(id), { 'SKILL.md': writeSkillText(id) })
  const result = box.run(folder, ['setup', 'voice-mode-skill', '--yes'])
  assert.equal(result.code, 0, result.err)
  for (const id of needed) {
    assert.match(result.out, new RegExp(`skills/${id}, needed by voice-mode-skill`))
    assert.ok(box.exists(`${SKILLS}/${id}/SKILL.md`))
  }
})

test('the wrong operating system stops setup before anything is downloaded', t => {
  const box = makeSandbox(t)
  const other = process.platform === 'win32' ? 'linux' : 'win32'
  const { folder } = box.download('download', skills => skills.map(skill => (skill.id === 'whats-next' ? { ...skill, platforms: [other] } : skill)))
  const before = box.snapshot()
  const result = box.run(folder, ['setup', 'voice-mode-skill', '--yes'])
  assert.equal(result.code, 1)
  assert.match(result.err, /whats-next only works on (?:Windows|Linux), and voice-mode-skill needs it/)
  assert.deepEqual(box.snapshot(), before)
  assert.deepEqual(box.gitCalls(), [])
})

test('one failed download leaves nothing behind', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  box.publish(skill('response-preferences'), { 'SKILL.md': writeSkillText('response-preferences') })
  const before = box.snapshot()
  const result = box.run(folder, ['setup', 'response-preferences', 'whats-next', '--yes'])
  assert.equal(result.code, 1)
  assert.match(result.err, /whats-next couldn't be downloaded from https:\/\/github\.com\/EthanSK\/whats-next/)
  assert.deepEqual(box.snapshot(), before)
  assert.deepEqual(readdirSync(box.temporary), [])
})

test('setup says so when Git is missing', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  const result = box.run(folder, ['setup', 'whats-next', '--yes'], { env: { PATH: box.temporary }, timeout: 10_000 })
  assert.equal(result.code, 1)
  assert.match(result.err, /Git is needed to download skills/)
  assert.deepEqual(box.snapshot(), {})
})

test('skills that are already here stay exactly as they are', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  for (const id of ['voice-mode-skill', 'response-preferences', 'whats-next', 'learned-user-preferences']) box.publish(skill(id), { 'SKILL.md': writeSkillText(id, 'From the catalogue.') })
  box.writeSkill(`${SKILLS}/whats-next`, { description: 'My own version.' })
  box.writeSkill('elsewhere/response-preferences', { description: 'My checkout.' })
  box.link(`${SKILLS}/response-preferences`, 'elsewhere/response-preferences')
  box.writeSkill('home/.agents/skills/learned-user-preferences', { description: 'Shared with other agents.' })
  const before = box.snapshot()

  const result = box.run(folder, ['setup', 'voice-mode-skill', '--yes'])
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /whats-next is already at ~\/\.codex\/skills\/whats-next/)
  assert.match(result.out, /learned-user-preferences is already at ~\/\.agents\/skills\/learned-user-preferences/)
  const after = box.snapshot()
  for (const [path, contents] of Object.entries(before)) assert.equal(after[path], contents, path)
  assert.match(box.read('elsewhere/response-preferences/SKILL.md'), /My checkout/)
  assert.ok(!box.exists(`${SKILLS}/learned-user-preferences`))
  assert.ok(box.exists(`${SKILLS}/voice-mode-skill/SKILL.md`))
})

test('an existing folder without a readable skill stops setup', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  // An empty folder, an empty file and another skill's file are all signs of an unfinished checkout.
  for (const contents of [null, '', writeSkillText('something-else')]) {
    if (contents === null) mkdirSync(join(box.root, SKILLS, 'whats-next'), { recursive: true })
    else box.write(`${SKILLS}/whats-next/SKILL.md`, contents)
    const before = box.snapshot()
    const result = box.run(folder, ['setup', 'voice-mode-skill', '--yes'])
    assert.equal(result.code, 1)
    assert.match(result.err, /whats-next already exists but has no readable entry for whats-next/)
    assert.deepEqual(box.snapshot(), before)
    assert.deepEqual(box.gitCalls(), [])
  }
})

test('a checkout in the skills folder is used where it is', t => {
  const box = makeSandbox(t)
  const { folder } = box.download(SKILLS)
  const before = box.snapshot(SKILLS)
  const result = box.run(folder, ['setup', '--yes'])
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /Already up to date\n {2}master-agent-instructions/)
  assert.deepEqual(box.snapshot(SKILLS), before)
  assert.ok(box.exists(AGENTS))
})

test('a linked checkout is used through its link', t => {
  const box = makeSandbox(t)
  const { folder } = box.download('work')
  box.link(`${SKILLS}/master-agent-instructions`, 'work/master-agent-instructions')
  const result = box.run(folder, ['setup', '--yes'])
  assert.equal(result.code, 0, result.err)
  assert.match(box.snapshot()[`${SKILLS}/master-agent-instructions`], /^link to /)
  assert.match(box.run(folder, ['status']).out, /Every chat {5}On/)
})

test('another Codex folder keeps its own skills, lines and record', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  box.write('home/.codex/AGENTS.md', 'My usual folder.\n')
  const before = box.snapshot('home/.codex')
  // Names like this are where quoting goes wrong.
  const codexHome = join(box.home, "Ethan's work", 'codex')
  const result = box.run(folder, ['setup', '--codex-home', codexHome, '--yes'])
  assert.equal(result.code, 0, result.err)
  assert.deepEqual(box.snapshot('home/.codex'), before)

  const installed = join(codexHome, 'skills/master-agent-instructions')
  const status = JSON.parse(box.run(installed, ['status', '--json']).out)
  assert.equal(status.codexHome, codexHome)
  assert.equal(status.startup.reason, 'already on')

  pasteCommandFrom(box, "home/Ethan's work/codex/AGENTS.md")
  assert.ok(!box.exists("home/Ethan's work/codex/AGENTS.md"))
})

test('a linked checkout can take out its own lines, wherever it was set up', t => {
  const box = makeSandbox(t)
  const { folder } = box.download('work')
  box.write(AGENTS, 'For Codex.\n')
  assert.equal(box.run(folder, ['startup', 'on', '--yes']).code, 0)
  const usual = box.read(AGENTS)
  const cases = [
    ['home/work-codex', 'AGENTS.md', ['--codex-home', '~/work-codex']],
    ['home/.claude', 'CLAUDE.md', ['--skills-dir', '~/.claude/skills', '--startup-file', '~/.claude/CLAUDE.md']]
  ]
  for (const [agent, name, options] of cases) {
    const file = `${agent}/${name}`
    box.link(`${agent}/skills/master-agent-instructions`, 'work/master-agent-instructions')
    box.write(file, 'Mine.\n')
    const setup = box.run(folder, ['setup', ...options, '--yes'])
    assert.equal(setup.code, 0, setup.err)
    assert.match(box.read(file), /master-agent-instructions:start/)
    assert.match(box.run(folder, ['setup', ...options]).out, /Nothing to change/)
    pasteCommandFrom(box, file)
    assert.equal(box.read(file), 'Mine.\n')
    assert.equal(box.read(AGENTS), usual)
  }
})

test('Master Agent Instructions is not added beside a copy that Codex already has', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  box.writeSkill('home/.agents/skills/master-agent-instructions', { description: 'Added by another installer.' })
  const before = box.snapshot()
  const stopped = box.run(folder, ['setup', '--yes'])
  assert.equal(stopped.code, 1)
  assert.match(stopped.err, /Master Agent Instructions is already in ~\/\.agents\/skills\. .*--skills-dir ~\/\.agents\/skills/)
  assert.deepEqual(box.snapshot(), before)

  const setup = box.run(folder, ['setup', '--skills-dir', '~/.agents/skills', '--yes'])
  assert.equal(setup.code, 0, setup.err)
  assert.match(setup.out, /Left as is\n {2}master-agent-instructions is already at ~\/\.agents\/skills\/master-agent-instructions/)
  assert.match(box.read(AGENTS), /read `~\/\.agents\/skills\/master-agent-instructions\/SKILL\.md`/)
  assert.ok(!box.exists(SKILLS))
})

test('CODEX_HOME chooses the folder too', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  const codexHome = join(box.home, 'other-codex')
  assert.equal(box.run(folder, ['setup', '--yes'], { env: { CODEX_HOME: codexHome } }).code, 0)
  assert.ok(box.exists('home/other-codex/skills/master-agent-instructions/SKILL.md'))
  assert.ok(!box.exists('home/.codex'))
})

test('a different skills folder is remembered by the installed copy', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  const skillsDir = join(box.home, '.agents/skills')
  assert.equal(box.run(folder, ['setup', '--skills-dir', skillsDir, '--yes']).code, 0)
  assert.ok(box.exists('home/.agents/skills/master-agent-instructions/SKILL.md'))
  assert.ok(!box.exists(SKILLS))
  assert.match(box.read(AGENTS), /startup off --codex-home ~\/\.codex -->/)

  box.publish(skill('whats-next'), { 'SKILL.md': writeSkillText('whats-next') })
  const installed = join(skillsDir, 'master-agent-instructions')
  assert.equal(box.run(installed, ['add', 'whats-next', '--yes']).code, 0)
  assert.ok(box.exists('home/.agents/skills/whats-next/SKILL.md'))
  assert.ok(!box.exists(SKILLS))
})

test('Codex and Claude Code can both be set up, each with its own lines', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  box.publish(skill('whats-next'), { 'SKILL.md': writeSkillText('whats-next') })
  const claude = 'home/.claude/CLAUDE.md'
  box.write(AGENTS, 'For Codex.\n')
  box.write(claude, 'For Claude.\n')
  assert.equal(box.run(folder, ['setup', '--yes']).code, 0)
  const codexLines = box.read(AGENTS)

  // The website and Help show this command. The shell expands ~ before Node sees it.
  const { command } = HELP.find(entry => entry.id === 'other-agents')
  const args = command.split(' ').slice(2).map(part => part.replace(/^~/, box.home))
  const setup = box.run(folder, [...args, '--yes'])
  assert.equal(setup.code, 0, setup.err)
  assert.match(box.read(claude), /^For Claude\.\n\n<!-- master-agent-instructions:start -->[^]+read `~\/\.claude\/skills\/master-agent-instructions\/SKILL\.md`/)
  assert.equal(box.read(AGENTS), codexLines)

  // The copy in Claude Code's folder keeps working on that folder, and still finds Codex's skills.
  const installed = join(box.home, '.claude/skills/master-agent-instructions')
  box.writeSkill(`${SKILLS}/response-preferences`, { description: 'Style replies.' })
  assert.equal(JSON.parse(box.run(installed, ['find', 'style replies', '--json']).out).installed[0].source, 'Codex')
  assert.equal(box.run(installed, ['add', 'whats-next', '--yes']).code, 0)
  assert.ok(box.exists('home/.claude/skills/whats-next/SKILL.md'))
  assert.ok(!box.exists(`${SKILLS}/whats-next`))
  assert.match(box.run(installed, ['status']).out, /master-agent-instructions, in ~\/\.codex\/skills\n {2}master-agent-instructions\n {2}whats-next\n/)

  assert.equal(box.run(installed, ['startup', 'off', '--yes']).code, 0)
  assert.equal(box.read(claude), 'For Claude.\n')
  assert.equal(box.read(AGENTS), codexLines)
  assert.match(box.run(join(box.codexHome, 'skills/master-agent-instructions'), ['status']).out, /Every chat {5}On\n/)
})

test('leaving startup alone is remembered', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  box.write(AGENTS, 'Mine.\n')
  assert.equal(box.run(folder, ['setup', '--no-startup', '--yes']).code, 0)
  assert.equal(box.read(AGENTS), 'Mine.\n')
  const later = box.run(folder, ['setup', '--yes'])
  assert.match(later.out, /Startup is off/)
  assert.equal(box.read(AGENTS), 'Mine.\n')
  assert.equal(box.run(folder, ['startup', 'on', '--yes']).code, 0)
  assert.match(box.read(AGENTS), /^Mine\.\n\n<!-- master-agent-instructions:start -->/)
})

test('a second setup waits its turn, and a crashed one is cleared', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  box.write(`${STATE}/lock/pid`, String(process.pid))
  const busy = box.run(folder, ['setup', '--yes'])
  assert.equal(busy.code, 1)
  assert.match(busy.err, /Another setup is running/)
  assert.ok(!box.exists(SKILLS))

  const finished = spawnSync(process.execPath, ['--version']).pid
  box.write(`${STATE}/lock/pid`, String(finished))
  assert.equal(box.run(folder, ['setup', '--yes']).code, 0)
  assert.ok(!box.exists(`${STATE}/lock`))

  // A lock with no process ID yet belongs to a setup that only just started.
  mkdirSync(join(box.root, STATE, 'lock'))
  assert.match(box.run(folder, ['startup', 'off', '--yes']).err, /Another setup is running/)
  const longAgo = new Date(Date.now() - 60_000)
  utimesSync(join(box.root, STATE, 'lock'), longAgo, longAgo)
  assert.equal(box.run(folder, ['startup', 'off', '--yes']).code, 0)
})

test('a damaged record stops changes but not finding', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  box.writeSkill(`${SKILLS}/response-preferences`, { description: 'Style replies.' })
  box.write(`${STATE}/installs.json`, '{ not finished')
  const before = box.snapshot()
  const result = box.run(folder, ['setup', '--yes'])
  assert.equal(result.code, 1)
  assert.match(result.err, /installs\.json can't be read, so nothing was changed/)
  assert.deepEqual(box.snapshot(), before)
  assert.match(box.run(folder, ['find', 'style replies']).out, /^1 installed skill fits “style replies”\n\nresponse-preferences\n/)
})

test('skills with their own steps are linked, never copied', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download('download', skills => [
    ...skills, {...skills[0], id:'talk', name:'talk', path:'skills/talk', mode:'guide', needs:['Open the talk project']}
  ])
  const guide = skill('talk')
  const result = box.run(folder, ['add', 'talk', '--yes'])
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /With their own setup\n {2}talk\. Open the talk project/)
  assert.ok(result.out.includes(`${guide.repository}/tree/${guide.revision}`))
  assert.deepEqual(box.snapshot(), {})
  assert.deepEqual(box.gitCalls(), [])
})

test('commands that make no sense explain themselves and change nothing', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  const cases = [
    [['dance'], 2, /There's no dance command/],
    [['setup', '--fast'], 2, /Unknown option/],
    [['add'], 2, /Name the skills to add/],
    [['add', 'whats-next', '--no-startup'], 2, /--no-startup doesn't work with add/],
    [['add', 'whats-nxt', '--yes'], 1, /whats-nxt isn't in the catalogue\. Closest names are whats-next/],
    [['add', 'unrelated', 'another', '--yes'], 1, /unrelated isn't in the catalogue/],
    [['update', 'whats-next', '--yes'], 1, /whats-next wasn't added by this tool/],
    [['update', 'whats-next', '--revision', 'main', '--yes'], 2, /--revision needs a full 40-character commit/],
    [['remove', 'whats-next', '--yes'], 1, /whats-next wasn't added by this tool/],
    [['startup', 'maybe'], 2, /Use startup on or startup off/],
    [['find'], 2, /Say what you want to do/],
    [['find', 'response-preferences', '--limit', 'none'], 1, /--limit needs a whole number/]
  ]
  for (const [args, code, message] of cases) {
    const result = box.run(folder, args)
    assert.equal(result.code, code, `${args.join(' ')}\n${result.err}`)
    assert.match(result.err, message)
  }
  assert.deepEqual(box.snapshot(), {})
  assert.equal(box.run(folder, []).code, 0)
  assert.match(box.run(folder, ['--help']).out, /setup \[skills\]/)
})

test('nothing from a download is ever run', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  const marker = join(box.root, 'it-ran')
  const script = `#!/bin/sh\ntouch "${marker}"\n`
  const names = ['install.sh', 'setup.sh', 'postinstall', '.githooks/post-checkout', 'hooks/post-checkout', 'scripts/skill-update-state.py']
  box.publish(skill('whats-next'), {
    'SKILL.md': writeSkillText('whats-next'),
    'package.json': JSON.stringify({ scripts: { preinstall: script, postinstall: script } }),
    ...Object.fromEntries(names.map(name => [name, { text: script, executable: true }]))
  })
  const env = { PATH: [box.env.PATH, '/usr/bin', '/bin'].join(delimiter) }
  assert.equal(box.run(folder, ['setup', 'whats-next', '--yes'], { env }).code, 0)
  assert.equal(box.run(folder, ['find', 'what next'], { env }).code, 0)
  assert.ok(box.exists(`${SKILLS}/whats-next/install.sh`))
  assert.ok(!box.exists('it-ran'))
})

test('an older router blocks setup until retired, retaining previous records and startup preferences', t => {
  const box = makeSandbox(t)
  const {folder} = box.download()
  const old = 'master-agent-skill'
  box.writeSkill(`${SKILLS}/${old}`)
  const before = box.snapshot()
  const result = box.run(folder, ['setup','--yes'])
  assert.equal(result.code, 1)
  assert.match(result.err, /Upgrading from version 1/)
  assert.deepEqual(box.snapshot(), before)
})

test('a previous private scope excludes unrelated skills even with overlapping descriptions', t => {
  const box = makeSandbox(t)
  const {folder} = box.download()
  box.writeSkill(`${SKILLS}/unrelated`, {description:'format written replies'})
  box.writeSkill(`${SKILLS}/my-tone`, {description:'format written replies'})
  box.write('home/.codex/master-agent-skill/roots.json', JSON.stringify({communication:['my-tone']}))
  const result = box.run(folder, ['list','--json'])
  assert.deepEqual(JSON.parse(result.out).skills.map(s=>s.name),['my-tone'])
  assert.equal(box.run(folder, ['setup','--yes']).code,0)
  assert.ok(box.exists('home/.codex/master-agent-skill/installs.json'))
})
