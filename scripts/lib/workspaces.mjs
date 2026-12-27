// Only communications skills appear in search. Local additions never enter a public build. Personal
// locations live outside the package and are only used by local discovery.
// A project folder is a container for checkouts, never a recursive search of
// arbitrary project files. An unrelated project's skills are references only.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

export function communicationNames({stateDir}, catalog) {
  const file = join(stateDir, 'roots.json')
  const { communication = [] } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  if (!Array.isArray(communication) || communication.some(name => typeof name !== 'string' || !name.trim()))
    throw Error('Use a list of communication skill names in roots.json')
  return new Set([...catalog.skills.map(skill => skill.name), ...communication])
}

export function workspaceRoots({stateDir, home}) {
  const settings = join(stateDir, 'roots.json')
  if (!existsSync(settings)) return []
  const {folders = [], workspaces = []} = JSON.parse(readFileSync(settings, 'utf8'))
  const resolveFolder = value => {
    if (typeof value === 'string' && value.startsWith('~/')) return join(home, value.slice(2))
    if (typeof value === 'string' && isAbsolute(value)) return value
    throw new Error('Use absolute paths or paths starting with ~/ in roots.json')
  }
  const roots = folders.map(value => ({path:resolveFolder(value), source:'Extra folder'}))
  for (const root of workspaces.map(resolveFolder)) {
    if (!existsSync(root)) continue
    const projects = readdirSync(root, {withFileTypes:true}).filter(entry =>
      entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules')
    for (const {name} of projects.sort((a,b)=>a.name.localeCompare(b.name))) {
      const dir = join(root,name)
      if (!existsSync(join(dir,'.git'))) continue
      const source = 'Project reference (' + name + ')'
      if (['SKILL.md','skill.md'].some(file=>existsSync(join(dir,file)))) {
        roots.push({path:dir, source, project:dir, entryOnly:true})
      }
      for (const folder of ['.agents/skills','.codex/skills','.claude/skills','skills']) {
        if (existsSync(join(dir,folder))) roots.push({path:join(dir,folder),source,project:dir})
      }
    }
  }
  return roots
}
