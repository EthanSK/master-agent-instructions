// Regenerate the offline fallback from the same owner that supplies live navigation.
// Parse only the public data, never evaluate downloaded JavaScript.
import {writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const source='https://ethansk.github.io/agentic-system/footer.js'
const response=await fetch(source,{redirect:'error'})
if(!response.ok) throw Error(String(response.status))
const text=await response.text()
const rows=text.match(/const LINKS = \[([\s\S]*?)\];/)?.[1]
if (!rows) throw Error('Check the footer format')
const links=rows.trim().split('\n').map(line=>JSON.parse(line.trim().replace(/,$/,'')))
for(const [name, address] of links) {
  if(!name || !address.startsWith('https://')) throw Error('Check the footer links')
}
const sha256=createHash('sha256').update(text).digest('hex')
writeFileSync(new URL('../site/footer.json', import.meta.url),JSON.stringify({source,sha256,links},null,2)+'\n')
