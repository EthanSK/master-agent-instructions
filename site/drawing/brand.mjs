// Only maintainers redrawing the artwork need ImageMagick 7. Builds use the checked-in files.
import {execFileSync} from 'node:child_process'
import {drawWord} from '../letters.mjs'
import {SITE_NAME, KIND} from '../brand.mjs'

export const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180" width="180" height="180">
<rect width="180" height="180" rx="42" fill="#071426"/>
<path d="M20 133L90 19 160 133 90 102Z" fill="#e6f5ff"/>
<path d="M90 19V102L160 133Z" fill="#69c9ff"/>
<path d="M49 139L90 119 131 139 90 132Z" fill="#ff9838"/>
<path d="M67 151L90 141 113 151 90 149Z" fill="#ffcf84"/>
</svg>\n`

export function drawArt(){
  const run=(args,input)=>execFileSync('magick',[...args,'-strip','-depth','8','png24:-'],{input,maxBuffer:8e6})
  const words=[...SITE_NAME.split(' '),KIND]
  const lines=words.map((word,i)=>{
    const {width,d}=drawWord(word)
    const tx=65,ty=[155,253,354,445][i],w=[416,374,632,110][i],h=[80,80,58,24][i]
    return `<g transform="translate(${tx} ${ty}) scale(${w/width} ${h/100})"><path fill="${i===3?'#ffac58':'#eff9ff'}" fill-rule="evenodd" d="${d}"/></g>`
  })
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">${lines.join('')}</svg>`
  return {
    'favicon.svg':Buffer.from(icon),
    'icon.png':run(['-background','#071426','svg:-'],icon),
    'card.png':run(['site/art/fleet.webp','-resize','x630','-gravity','east','-background','#030b15','-extent','1200x630',
      '(', '-size','630x1200','gradient:#020911fa-#02091100','-rotate','-90',')','-compose','over','-composite',
      '(', '-size','1200x630','-background','none','svg:-',')','-composite'],svg)
  }
}
