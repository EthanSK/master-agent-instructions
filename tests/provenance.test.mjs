import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {eligible,describe} from '../scripts/refresh.mjs'

const source={name:'example',full_name:'EthanSK/example',private:false,fork:false}
test('only published first-party entries may supply display data',()=>{
  const accept=(r,path='SKILL.md')=>eligible({repository:r,path})
  assert.ok(accept(source,'skills/sample/skill.md'))
  for(const patch of [{private:true},{private:undefined},{fork:true},{full_name:'other/example'}])
    assert.ok(!accept({...source,...patch}))
  for(const path of ['examples/SKILL.md','vendor/skill.md','../SKILL.md','test-SKILL.md','node_modules/test/skill.md'])
    assert.ok(!accept(source,path))
})
test('new sources need review before direct installation, and metadata follows the source',()=>{
  const entry=(description,conf=null)=>describe('example','SKILL.md',
    {branch:'main',revision:'0'.repeat(40)},'---\nname: sample\ndescription: '+description+'\n---\nBody',conf)
  assert.equal(entry('First.').description,'First.')
  assert.equal(entry('Changed.').description,'Changed.')
  assert.equal(entry('First.').mode,'guide')
  assert.throws(()=>entry('~/Documents/example'))
  assert.throws(()=>entry('Check.',{repository:'https://github.com/other/example',branch:'main',path:'.'}))
})
test('the snapshot has unique stable routes and complete dependency closures',()=>{
  const {skills}=JSON.parse(readFileSync(new URL('../catalog.json',import.meta.url)))
  const byId=new Map(skills.map(s=>[s.id,s]))
  assert.equal(byId.size,skills.length)
  const visit=(s,trail=[])=>{
    assert.ok(!trail.includes(s.id))
    for(const id of s.requires) {
      assert.equal(byId.get(id)?.mode,'install')
      visit(byId.get(id),[...trail,s.id])
    }
  }
  for(const s of skills) {
    assert.match(s.repository,/^https:\/\/github\.com\/EthanSK\/[A-Za-z0-9._-]+$/)
    assert.match(s.revision,/^[a-f0-9]{40}$/)
    assert.match(s.id,/^[a-z0-9-]+$/)
    assert.ok(['guide','install'].includes(s.mode))
    assert.ok(s.description&&s.needs.length)
    visit(s)
  }
})

test('the published startup route is discoverable from its own title wording',async()=>{
  const {matchSkills}=await import('../scripts/lib/match.mjs')
  const {skills}=JSON.parse(readFileSync(new URL('../catalog.json',import.meta.url)))
  assert.equal(matchSkills('chat titles',skills)[0].skill.id,'response-preferences')
})
