// Maintainer command. Emit a candidate for review, never publish on discovery.
// Use the reviewed communication adapters. Verify both repository visibility
// and anonymous access to the exact commit before reading display metadata.
import {readSkillDetails} from './lib/frontmatter.mjs'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {posix} from 'node:path'
import {fileURLToPath} from 'node:url'

const owner='EthanSK'
const valid=/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/
const readJSON = file => JSON.parse(readFileSync(file,'utf8'))
const run = (bin,args) => execFileSync(bin,args,{encoding:'utf8',maxBuffer:32*1024*1024})
export function eligible({repository:r,path}) {
  return r.private===false && r.fork===false && r.full_name===owner+'/'+r.name &&
    valid.test(r.name) && r.name!=='master-agent-instructions' &&
    /^(?:(?:[\w-]+|\.agents|\.claude)\/)*skill\.md$/i.test(path) &&
    !/(^|\/)(?:third.party|node_modules|vendor|examples?|templates?|fixtures?|tests?)(\/|$)/i.test(path)
}
const raw=async url=>{
  const response=await fetch(url,{redirect:'error'})
  if (response.status===404) return null
  if(!response.ok) throw Error('GitHub returned '+response.status)
  return response.text()
}
const skillsURL = repo=>'https://github.com/'+owner+'/'+repo
function field(text,key){
  const match=text.match(new RegExp('^'+key+': *(.+)$','m'))
  if(!match) return ''
  const value=match[1].trim()
  return value.replace(/^(['"])(.*)\1$/,'$2').replaceAll('\\"','"')
}
// Installation adapters describe compatibility that SKILL.md alone cannot
// guarantee. A new project stays guide-only until its package has been tested.
const mac=['darwin'], unix=['darwin','linux']
const direct=(needs,platforms=unix,requires=[])=>({mode:'install',platforms,requires,needs})
const adapters=new Map([
  ['response-preferences',direct(['Python 3.9+', 'Codex title tools for chat naming'])],
  ['learned-user-preferences',direct(['Python 3', 'A writable private preferences folder'])],
  ['whats-next',direct(['Live Voice and chat tools'])],
  ['voice-mode-skill',direct(['Codex Voice and chat tools', 'Check host integrations before use'],mac,['response-preferences','whats-next','learned-user-preferences'])],
  ['recover-missed-speech',direct(['Saved voice audio or an isolated OBS microphone track'],mac)],
])
function support(repo,path,manifest) {
  if (manifest?.distribution==='git-or-copy' && path==='.' && adapters.has(repo)) return adapters.get(repo)
  return {mode:'guide',platforms:[],requires:[],needs:['Check the project’s installation instructions']}
}
export function describe(repo,file,ref,source,manifest) {
  const path=posix.dirname(file),entry=posix.basename(file),repository=skillsURL(repo)
  if(!/^[0-9a-f]{40}$/.test(ref.revision)||!valid.test(ref.branch)) throw Error('Unexpected ref')
  if (manifest && (manifest.repository.replace(/\.git$/,'').toLowerCase()!==repository.toLowerCase() ||
    manifest.path!==path || manifest.branch!==ref.branch)) throw Error('Check upstream ownership for '+repo+'/'+file)
  const meta=source.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1]||''
  const details=readSkillDetails(source)
  const name=details.name||repo
  if(!valid.test(name)) throw Error('Unexpected skill name')
  const description=(details.description||field(meta,'summary')||
    source.split(/\r?\n/).find(line=>/^[A-Za-z]/.test(line))||name)
    // Keep explicit startup triggers and example requests (including unpinning)
    // from public descriptions. Detailed instructions stay in the owning skill.
    .split(/(?<=\.)\s+/).flatMap((sentence,i)=>{
      if (i===0 || sentence.startsWith('Also use at startup')) return [sentence]
      const trigger = sentence.match(/^(Use before answering [^,]+), including /)
      return trigger ? [trigger[1]+'.'] : []
    }).join(' ').replace(/\bEthan[’']s\b/gi,'your').replace(/\bEthan\b/g,'the user')
  if(/https?:|\/Users\/|@|~\/|[<>]|\.\.\//i.test(description)) throw Error('Review display text for '+repo+'/'+file)
  const id=name.toLowerCase()
  return {id,name,description,repository,...ref,path,entry,...support(repo,path,manifest)}
}
// Refresh a reviewed repository without picking up unrelated branch changes.
// Revalidate every existing source, including those that stay pinned. — GPT-6.3 Astra
export function pinnedSources(previous, update) {
  if (update !== undefined && (!valid.test(update) || !previous.some(s => s.repository === skillsURL(update))))
    throw Error('Choose a repository already listed in the catalogue.')
  return previous.map(s => {
    const name = s.repository.split('/').at(-1)
    if (s.repository !== skillsURL(name)) throw Error('Unexpected source repository')
    const pin = name === update ? {} : {revision:s.revision, branch:s.branch}
    return {repository:{name}, path:posix.join(s.path,s.entry), ...pin}
  })
}
async function refresh(args) {
  const replay = args[0] === '--replay'
  const update = args[0] === '--update'
  if (args.length && !(replay && args.length === 1) && !(update && args.length === 2))
    throw Error('Use refresh.mjs, refresh.mjs --replay or refresh.mjs --update <repository>')

  const previous=readJSON(new URL('../catalog.json',import.meta.url)).skills
  const hits = replay || update ? pinnedSources(previous, args[1]) : [...adapters.keys()].map(name=>({repository:{name},path:'SKILL.md'}))
  const heads=new Map(), records=new Map()
  for(const hit of hits){
    const repo=hit.repository.name, file=hit.path
    if(!valid.test(repo)||!eligible({repository:{name:repo,full_name:owner+'/'+repo,private:false,fork:false},path:file})) throw Error('Invalid source')
    // The compatibility adapters define the scope. Never ingest other projects' metadata.
    if(!adapters.has(repo)) throw Error('Review this source before publishing')
    if(!heads.has(repo)) {
      const info=JSON.parse(run('gh',['api','repos/'+owner+'/'+repo]))
      if(info.visibility!=='public'||info.fork!==false||info.full_name!==owner+'/'+repo) throw Error('Source unavailable')
      const branch=hit.branch||info.default_branch
      const revision=hit.revision||run('gh',['api','repos/'+owner+'/'+repo+'/commits/'+branch,'--jq','.sha']).trim()
      heads.set(repo,{branch,revision})
    }
    const ref=heads.get(repo),base='https://raw.githubusercontent.com/'+owner+'/'+repo+'/'+ref.revision+'/'
    const [source,config]=await Promise.all([raw(base+file),raw(base+posix.join(posix.dirname(file),'skill-update.json'))])
    if(!source) throw Error('Missing public entry. Review the previous catalogue.')
    const skill=describe(repo,file,ref,source,config&&JSON.parse(config))
    if(skill.mode!=='install' || skill.id!==repo) throw Error('Check communication skill ownership: '+repo)
    const other=records.get(skill.id)
    if(other && (other.source!==source||other.skill.repository!==skill.repository)) throw Error('Ambiguous ID '+skill.id)
    if(!other||other.skill.path.startsWith('.claude/')) records.set(skill.id,{source,skill})
  }
  const skills=[...records.values()].map(r=>r.skill).sort((a,b)=>a.id<b.id?-1:1)
  if(!skills.length||previous.some(s=>!records.has(s.id))||skills.some(s=>s.requires.some(dep=>!records.has(dep)))) throw Error('Incomplete dependencies')
  const output=JSON.stringify({version:1,skills},null,2)+'\n'
  if(replay && output!==readFileSync(new URL('../catalog.json',import.meta.url),'utf8')) throw Error('Snapshot differs')
  process.stdout.write(output)
}
if (process.argv[1]===fileURLToPath(import.meta.url)) await refresh(process.argv.slice(2))
