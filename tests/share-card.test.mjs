// A single preview for both public URLs and both link formats. — GPT-6.3 Astra
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root))
const {homepage} = JSON.parse(read('package.json'))
const image = read('docs/art/card.png')
const stamp = createHash('sha256').update(image).digest('hex').slice(0, 10)

for (const name of ['index', '404']) {
  test(name + ' links to the current social card in its initial HTML', () => {
    const head = read('docs/' + name + '.html').toString().split('</head>')[0]
    const tags = Object.fromEntries(Array.from(head.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]+)"/g), ([,key, value]) => [key, value]))
    for (const key of ['title', 'description', 'image', 'image:alt']) {
      assert.ok(tags['og:' + key])
      assert.equal(tags['twitter:' + key], tags['og:' + key])
    }
    assert.equal(tags['og:url'], homepage)
    assert.equal(tags['twitter:card'], 'summary_large_image')
    assert.equal(tags['og:image'], homepage + 'art/card.png?v=' + stamp)
    assert.equal(image.readUInt32BE(16), Number(tags['og:image:width']))
    assert.equal(image.readUInt32BE(20), Number(tags['og:image:height']))
  })
}
