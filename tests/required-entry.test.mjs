// Setup must not call an occupied folder a working dependency or overwrite it.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs'
import {makeSandbox} from './helpers/sandbox.mjs'
import {join} from 'node:path'
import {choosePlaces} from '../scripts/lib/places.mjs'
import {readCatalog} from '../scripts/lib/catalog.mjs'
import {planSetup} from '../scripts/lib/setup.mjs'

test('incomplete and mismatched dependencies block setup before download',async t=>{
  const {home}=makeSandbox(t)
  const places=choosePlaces({env:{},home})
  const catalog=readCatalog()
  const parent=catalog.skills.find(skill=>skill.requires.length)
  const dependency=catalog.skills.find(skill=>skill.id===parent.requires[0])
  const folder=join(places.skillsDir,dependency.name)
  mkdirSync(folder,{recursive:true})
  const file=join(folder,dependency.entry)
  for(const contents of [null,'','---\nname: another-skill\n---\n']) {
    if (contents!==null) writeFileSync(file,contents)
    const plan=await planSetup({places,catalog,platform:parent.platforms[0],wanted:[parent.id],startup:'on'},new Map())
    assert.ok(plan.problems.some(message=>message.includes(dependency.name)))
    assert.equal(existsSync(places.stateDir),false)
    assert.equal(existsSync(places.startupFile),false)
    if (contents!==null) assert.equal(readFileSync(file,'utf8'),contents)
  }
})
