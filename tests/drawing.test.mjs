import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {drawWord} from '../site/letters.mjs'
import {drawShip} from '../site/fleet.mjs'
import {SITE_NAME,KIND} from '../site/brand.mjs'
import {readCatalog} from '../scripts/lib/catalog.mjs'
import {icon} from '../site/drawing/brand.mjs'

test('every word of the name uses the custom hull lettering',()=>{
  for(const word of [...SITE_NAME.split(' '),KIND]){
    const shape=drawWord(word)
    assert.ok(shape.width>100)
    assert.ok(shape.d.startsWith('M'))
    assert.doesNotMatch(shape.d,/NaN|undefined/)
  }
  assert.equal(readFileSync(new URL('../docs/art/favicon.svg',import.meta.url),'utf8'),icon)
})
test('each ship has its own drawing',()=>{
  const ships=readCatalog().skills.map((_,i)=>drawShip(i))
  assert.equal(new Set(ships).size,ships.length)
  for(const shape of ships)assert.doesNotMatch(shape,/NaN|undefined/)
})
