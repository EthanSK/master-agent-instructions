// Local workspace opt-in and privacy boundaries. No real home directory is used.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {makeSandbox} from './helpers/sandbox.mjs'
import {workspaceRoots} from '../scripts/lib/workspaces.mjs'
import {findLocalSkills} from '../scripts/lib/local-skills.mjs'

test('a private workspace follows canonical links, preserves unrelated names and ignores sample files',t=>{
  const {home}=makeSandbox(t)
  const places={home,stateDir:home}
  const make=folder=>mkdirSync(join(home,folder),{recursive:true})
  for(const project of ['a','b','c']) make('work/'+project+'/.git')
  for(const folder of ['work/a','work/a/templates','work/b/.agents/skills/p','work/c/other','work/.hidden/skills/example']){
    make(folder)
    writeFileSync(join(home,folder,'SKILL.md'),'---\nname: same\ndescription: local only\n---\n')
  }
  make('user')
  symlinkSync(join(home,'work/b/.agents/skills/p'),join(home,'user/p'),'junction')
  assert.deepEqual(workspaceRoots(places),[])
  writeFileSync(join(home,'roots.json'),JSON.stringify({folders:['~/user'],workspaces:['~/work']}))
  const {skills}=findLocalSkills(workspaceRoots(places))
  assert.equal(skills.length,2)
  assert.equal(skills.filter(s=>s.project).length,1)
  assert.ok(skills.every(s=>s.sameName.length===1))
  assert.ok(skills.some(s=>s.alsoAt.length===1))
  writeFileSync(join(home,'roots.json'),JSON.stringify({folders:['relative']}))
  assert.throws(()=>workspaceRoots(places))
})
