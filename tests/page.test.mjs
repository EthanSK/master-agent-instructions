// Uses the page the way a visitor would, by keyboard, mouse and touch.
//
// The browser is a stand-in from tests/helpers, so this proves what the page does,
// not how it looks. Run with `node --test tests/page.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placeTip } from '../site/client/hints.mjs'
import { guessPlatform } from '../site/client/setup.mjs'
import { makeStorage, openPage, settle } from './helpers/page.mjs'

for (const width of [375,768,1440]) {
  test(`search, clear, and every fleet tab at ${width}px`, async t=>{
    const page=await openPage(t,{width})
    page.ask('missed dictation')
    assert.equal(page.find('.tab[aria-selected="true"]').dataset.skill, 'recover-missed-speech')
    page.ask('zzzzz')
    assert.equal(page.text('#status'),'No skills found')
    assert.equal(page.find('#advice').hidden,false)
    page.click(page.find('#clear'))
    assert.equal(page.find('#ask').value,'')
    for (const tab of page.document.querySelectorAll('.tab')) {
      page.click(tab)
      assert.equal(tab.getAttribute('aria-selected'),'true')
      assert.equal(page.document.lastScrollTarget, page.find('#stage'))
      assert.equal(page.find('.skill[data-current]').dataset.id,tab.dataset.skill)
      assert.equal(page.document.querySelectorAll('.berth[data-current]').length,1)
      assert.ok(page.location.hash.includes(tab.dataset.skill))
    }
  })
}

test('keyboard navigation cycles through ships and respects Home and End',async t=>{
  const page=await openPage(t)
  const tabs=page.document.querySelectorAll('.tab')
  page.press(page.find('#ask'),'ArrowDown')
  assert.equal(page.find('#tabs').getAttribute('aria-orientation'),'vertical')
  for(const [key,i] of [['ArrowDown',1],['ArrowUp',0],['ArrowRight',1],['Home',0],['ArrowLeft',-1],['ArrowRight',0],['End',-1]]) {
    page.press(page.document.activeElement,key)
    assert.equal(page.document.activeElement.dataset.skill,tabs.at(i).dataset.skill)
    assert.equal(tabs.at(i).getAttribute('aria-selected'),'true')
  }
})

for (const hash of ['#skill-whats-next','#skill=whats-next','#ask=voice&skill=whats-next&view=list']) {
  test('open a shared link '+hash, async t=>{
    const page=await openPage(t,{hash})
    assert.ok(page.find('#skill-whats-next').hasAttribute('data-current'))
  })
}

test('choices change the command, the prompt and every button together', async t => {
  const page = await openPage(t)
  const command = () => page.find('#setup-command').textContent.split('\n').at(-1)
  const box = id => page.find(`input[value="${id}"]`)
  const note = id => page.find(`[data-note="${id}"]`)
  assert.equal(command(), 'node scripts/master.mjs setup')

  page.click(page.find('#tab-voice-mode-skill'))
  page.click(page.find('#skill-voice-mode-skill [data-add]'))
  assert.equal(command(), 'node scripts/master.mjs setup voice-mode-skill')
  assert.equal(page.text('#skill-voice-mode-skill [data-add]'), 'Added to setup')
  assert.equal(page.text('#skill-voice-mode-skill [data-add]'), 'Added to setup')
  assert.ok(box('whats-next').checked && box('whats-next').disabled)
  assert.equal(note('whats-next').textContent, 'Needed by Voice Mode Skill')
  page.click(page.find('#tab-whats-next'))
  assert.equal(page.text('#skill-whats-next [data-add]'), 'Needed by Voice Mode Skill')
  assert.ok(page.find('#skill-whats-next [data-add]').disabled)

  box('recover-missed-speech').click()
  page.find('#startup').click()
  page.find('#codex-folder').value = '~/My Codex'
  page.find('#codex-folder').dispatch('input')
  assert.equal(command(), "node scripts/master.mjs setup voice-mode-skill recover-missed-speech --no-startup --codex-home ~/'My Codex'")
  assert.match(page.text('#setup-prompt'), /Include voice-mode-skill and recover-missed-speech\. My Codex folder is ~\/My Codex\. Leave AGENTS\.md alone\./)
  assert.ok(page.find('[data-startup-change]').hidden)
  assert.ok(!page.location.hash.includes('Codex'), 'a folder name never goes in the address')

  // Two of these skills only run on a Mac. They come back when the computer does.
  page.find('input[value="win32"]').click()
  assert.ok(box('voice-mode-skill').disabled && !box('voice-mode-skill').checked)
  assert.equal(note('voice-mode-skill').textContent, 'Only on macOS')
  assert.equal(command(), "node scripts/master.mjs setup --no-startup --codex-home '~/My Codex'")
  page.find('input[value="darwin"]').click()
  assert.ok(box('voice-mode-skill').checked)

  box('voice-mode-skill').click()
  assert.ok(!box('whats-next').checked && !box('whats-next').disabled)
  assert.ok(note('whats-next').hidden)
})

test('setup choices survive a reload in the same tab', async t => {
  const sessionStorage = makeStorage()
  await t.test('choose', async t => {
    const page = await openPage(t, { sessionStorage, platform: 'Linux x86_64' })
    assert.ok(page.find('input[value="linux"]').checked)
    page.find('input[value="whats-next"]').click()
    page.find('#codex-folder').value = '~/work'
    page.find('#codex-folder').dispatch('input')
  })
  await t.test('reload', async t => {
    const page = await openPage(t, { sessionStorage })
    assert.ok(page.find('input[value="linux"]').checked)
    assert.match(page.text('#setup-command'), /setup whats-next --codex-home ~\/work$/)
  })
  await t.test('something unreadable was saved', async t => {
    const page = await openPage(t, { sessionStorage: makeStorage({ 'master-agent-instructions:setup': '{ not finished' }) })
    assert.match(page.text('#setup-command'), /master\.mjs setup$/)
  })
})

test('Copy says what happened, and selects the text when copying is blocked', async t => {
  await t.test('allowed', async t => {
    const page = await openPage(t)
    const button = page.find('.results [data-copy]')
    page.click(button)
    await settle()
    assert.deepEqual(page.copied, [page.find('#setup-command').textContent])
    assert.equal(button.textContent, 'Copied')
    assert.equal(page.text('#announcement'), 'Copied')
    page.wait(3000)
    assert.equal(button.textContent, 'Copy')
    assert.equal(page.text('#announcement'), '')
    for (const other of page.document.querySelectorAll('[data-copy]')) other.click()
    await settle()
    assert.ok(page.copied.length > 5 && page.copied.every(text => text.trim()))
  })
  await t.test('blocked', async t => {
    const page = await openPage(t, { clipboard: { writeText: async () => { throw new Error('blocked') } } })
    const button = page.find('.results [data-copy]')
    page.click(button)
    await settle()
    assert.equal(button.textContent, 'Text selected')
    assert.equal(page.selected(), page.find('#setup-command'))
  })
})

test('help opens on hover, can be read and selected, and closes without coming back', async t => {
  const page = await openPage(t)
  const tip = page.find('#tip')
  const isOpen = () => page.document.openPopovers.has(tip)
  const button = page.find('.choices [data-help="codex-folder"]')
  page.document.isUsingKeyboard = false
  page.hover(button)
  assert.ok(isOpen())
  assert.equal(page.text('#tip-title'), page.text('#help-codex-folder h3'))
  assert.equal(page.text('#tip-text'), page.text('#help-codex-folder .help-text'))
  assert.equal(button.getAttribute('aria-expanded'), 'true')

  // Moving into the tip keeps it open. Moving away closes it after a moment.
  page.hover(tip, button)
  page.wait(1000)
  assert.ok(isOpen())
  page.click(page.find('#tip-text'))
  assert.ok(isOpen(), 'selecting text inside is not a click outside')
  page.leave(tip)
  page.wait(1000)
  assert.ok(!isOpen())
  assert.equal(button.getAttribute('aria-expanded'), null)

  // Clicking keeps it open, which is also how touch works. The page doesn't jump to Help.
  assert.ok(page.click(button).defaultPrevented)
  page.leave(button)
  page.wait(1000)
  assert.ok(isOpen())
  page.click(page.find('h1'))
  assert.ok(!isOpen())
  page.click(button)
  page.click(button)
  assert.ok(!isOpen(), 'a second click closes it')
})

test('motion follows the visitor’s setting until they choose', async t => {
  const localStorage = makeStorage()
  await t.test('the setting', async t => {
    const page = await openPage(t, { reducedMotion: true, localStorage })
    assert.equal(page.document.documentElement.dataset.motion, 'off')
    assert.equal(page.text('#motion'), 'Play motion')
    page.ask('missed dictation')
    assert.ok(page.find('#skill-recover-missed-speech').hasAttribute('data-current'))
    page.click(page.find('#motion'))
    assert.equal(page.document.documentElement.dataset.motion, 'on')
    assert.equal(page.text('#motion'), 'Pause motion')
  })
  await t.test('their choice next time', async t => {
    const page = await openPage(t, { reducedMotion: true, localStorage })
    assert.equal(page.document.documentElement.dataset.motion, 'on')
    page.scrollAway(true)
    assert.ok(page.find('.stage').hasAttribute('data-away'))
    page.scrollAway(false)
    assert.ok(!page.find('.stage').hasAttribute('data-away'))
  })
})

test('the page works when the browser blocks storage', async t => {
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  const page = await openPage(t, { localStorage: blocked, sessionStorage: blocked })
  page.click(page.find('#motion'))
  assert.equal(page.document.documentElement.dataset.motion, 'off')
  page.find('input[value="whats-next"]').click()
  assert.match(page.text('#setup-command'), /setup whats-next$/)
})

test('tips stay on the screen', () => {
  const [tip, screen] = [{ width: 300, height: 100 }, { width: 375, height: 700 }]
  const button = (left, top) => ({ left, top, width: 36, bottom: top + 36 })
  assert.deepEqual(placeTip(button(170, 100), tip, screen), { left: 38, top: 142 })
  assert.equal(placeTip(button(0, 100), tip, screen).left, 12)
  assert.equal(placeTip(button(339, 100), tip, screen).left, 63)
  assert.equal(placeTip(button(170, 640), tip, screen).top, 534, 'above when there is no room below')
  assert.equal(placeTip(button(170, 80), tip, { width: 375, height: 200 }).top, 122, 'below when neither side has room')
})

test('the computer is guessed from what browsers say', () => {
  assert.equal(guessPlatform({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' }), 'darwin')
  assert.equal(guessPlatform({ userAgentData: { platform: 'Windows' }, platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0)' }), 'win32')
  assert.equal(guessPlatform({ platform: 'Linux x86_64', userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), 'linux')
  assert.equal(guessPlatform({ userAgent: 'something new' }), 'darwin')
})

test('pinning help distinguishes personal placement from reviewing pinned chats', async t => {
  const page = await openPage(t)
  page.ask('pin a chat')
  assert.equal(page.find('#pin-note').hidden, false)
  assert.match(page.text('#pin-note'), /separate instructions/)
  assert.equal(page.document.querySelectorAll('.tab[data-fit]').length, 0)
  assert.equal(page.find('#advice').hidden, true)
  page.find('#request').dispatch('submit')
  assert.equal(page.document.activeElement, page.find('#pin-note'))
  page.ask('what can we unpin')
  assert.equal(page.find('.tab[aria-selected="true"]').dataset.skill, 'whats-next')
  page.ask('chat titles')
  assert.equal(page.find('#pin-note').hidden, true)
  assert.equal(page.find('.tab[aria-selected="true"]').dataset.skill, 'response-preferences')
})
