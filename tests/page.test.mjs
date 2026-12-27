// Uses the page the way a visitor would, by keyboard, mouse and touch.
//
// The browser is a stand-in from tests/helpers, so this proves what the page does,
// not how it looks. Run with `node --test tests/page.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseNext } from '../site/client/demo.mjs'
import { placeTip } from '../site/client/hints.mjs'
import { guessPlatform } from '../site/client/setup.mjs'
import { LAYOUT, makeStorage, openPage, settle } from './helpers/page.mjs'

test('a typed request lights the skills that fit and fills in the ticket', async t => {
  const page = await openPage(t)
  assert.match(page.text('#status'), /^\d+ public skills from \d+ projects$/)
  page.ask('solder the magic wand')
  page.animate()

  assert.match(page.text('#status'), /^\d+ skills fit\. Closest is magic-wand-wiring$/)
  assert.equal(page.text('#ticket-from'), 'Closest to “solder the magic wand”')
  assert.equal(page.text('#ticket-name'), 'magic-wand-wiring')
  assert.match(page.text('#ticket-body'), /guide soldering/)
  assert.equal(page.location.hash, '#ask=solder+the+magic+wand')

  const jack = page.find('#jack-magic-wand-wiring')
  assert.equal(jack.dataset.fit, '3')
  assert.equal(jack.getAttribute('aria-selected'), 'true')
  assert.equal(page.document.querySelectorAll('.jack[aria-selected="true"]').length, 1)
  assert.equal(page.document.querySelectorAll('.jack[tabindex="0"]').length, 1)
  assert.ok(page.find('.board').hasAttribute('data-asked'))
  assert.ok(isAt(page, page.cord().at(-1), jack), 'the plug is in the socket')
  assert.equal(page.find('#cord').dataset.state, 'plugged')
})

test('the cord never crosses a name, in any layout', async t => {
  for (const width of [375, 768, 1024, 1440]) {
    await t.test(`${width} pixels wide`, async t => {
      const page = await openPage(t, { width, reducedMotion: true })
      const names = page.document.querySelectorAll('.board .jack-label, .board .group-name').map(name => ({ text: name.textContent, box: inSection(page, name) }))
      for (const jack of page.document.querySelectorAll('.jack')) {
        jack.click()
        const points = page.cord()
        assert.ok(isAt(page, points.at(-1), jack), jack.dataset.skill)
        for (const [x, y] of points) {
          assert.ok(x > LAYOUT.cordWidth / 2, `${jack.dataset.skill} leaves the page at ${x}`)
          const crossed = names.find(({ box }) => touches(x, y, box, LAYOUT.cordWidth / 2))
          assert.equal(crossed?.text, undefined, `the cord to ${jack.dataset.skill} at ${x}, ${y}`)
        }
      }
    })
  }
})

test('the cord moves smoothly from where it is, even when it is interrupted', async t => {
  const page = await openPage(t)
  page.ask('solder the magic wand')
  page.animate(200)
  assert.equal(page.find('#cord').dataset.state, 'moving')
  assert.ok(page.document.querySelectorAll('.spark').every(spark => spark.hidden))
  page.ask('plan an air fryer dinner')
  const before = page.cord().length
  page.animate(16)
  assert.ok(Math.abs(page.cord().length - before) < 30, 'no jump')
  // A change of layout part way through must not cut the movement short.
  page.resize()
  assert.equal(page.find('#cord').dataset.state, 'moving')
  page.animate()
  assert.ok(isAt(page, page.cord().at(-1), page.find('#jack-agentic-air-frying')))
  assert.ok(page.document.querySelectorAll('.spark').every(spark => !spark.hidden && spark.style.offsetPath.startsWith('path("M')))
})

test('choosing a jack plugs into it and shows the words that would reach it', async t => {
  const page = await openPage(t)
  page.click(page.find('#jack-gong-room .jack-label'))
  assert.equal(page.text('#ticket-name'), 'gong-room')
  assert.equal(page.text('#ticket-from'), 'From gong-room')
  assert.equal(page.find('#ask').placeholder, 'use gong-room')
  assert.equal(page.location.hash, '#skill=gong-room')
  assert.ok(!page.find('.board').hasAttribute('data-asked'))

  // With a request still in the field, the ticket says if the choice fits it.
  page.ask('magic wand')
  page.click(page.find('#jack-magic-wand-dev'))
  assert.match(page.text('#ticket-from'), /^(Closest to|Also fits) “magic wand”$/)
  page.click(page.find('#jack-deepgram-stt'))
  assert.equal(page.text('#ticket-from'), 'From claude-code-deepgram-stt-skill')
  assert.equal(page.location.hash, '#ask=magic+wand&skill=deepgram-stt')
})

test('arrow keys move the way the board looks', async t => {
  const page = await openPage(t)
  const jacks = page.document.querySelectorAll('.jack')
  const press = (key, expected) => {
    const event = page.press(page.document.activeElement, key)
    assert.equal(page.document.activeElement.dataset.skill, expected.dataset.skill, key)
    assert.equal(page.text('#ticket-name'), expected.dataset.skill)
    assert.ok(event.defaultPrevented)
  }
  page.find('#ask').focus()
  page.press(page.find('#ask'), 'ArrowDown')
  assert.equal(page.document.activeElement.getAttribute('aria-selected'), 'true')
  press('Home', jacks[0])
  press('ArrowRight', jacks[1])
  press('ArrowLeft', jacks[0])
  // Four columns: straight down, then across the gap into the next group.
  press('ArrowDown', jacks[4])
  press('ArrowDown', jacks[5])
  press('ArrowUp', jacks[4])
  press('End', jacks.at(-1))
  assert.ok(!page.press(page.document.activeElement, 'ArrowRight').defaultPrevented)
  assert.ok(!page.press(page.document.activeElement, 'Tab').defaultPrevented)
})

test('holding an arrow key changes the address once, when it stops', async t => {
  const page = await openPage(t)
  const jacks = page.document.querySelectorAll('.jack')
  page.find('#ask').focus()
  page.press(page.find('#ask'), 'ArrowDown')
  const hold = (key, times) => {
    for (let press = 0; press < times; press++) {
      page.press(page.document.activeElement, key)
      page.wait(30)
    }
  }
  // The pretend browser throws at Safari's limit.
  for (let lap = 0; lap < 3; lap++) {
    hold('ArrowRight', jacks.length)
    hold('ArrowLeft', jacks.length)
  }
  assert.equal(page.location.hash, '')
  page.wait(500)
  assert.equal(page.location.hash, `#skill=${jacks[0].dataset.skill}`)

  // Leaving straight after a change still saves it.
  page.press(page.document.activeElement, 'ArrowRight')
  page.document.window.dispatch('pagehide')
  assert.equal(page.location.hash, `#skill=${jacks[1].dataset.skill}`)
})

test('when nothing fits, the page says what to try and the cord hangs loose', async t => {
  const page = await openPage(t)
  page.ask('xyzzy')
  page.animate()
  assert.equal(page.text('#status'), 'No skills found')
  assert.equal(page.text('#ticket-from'), 'For “xyzzy”')
  assert.equal(page.text('#ticket-name'), 'No skills found')
  assert.match(page.text('#ticket-body'), /Try the name of an app/)
  assert.equal(page.document.querySelectorAll('.jack[aria-selected="true"]').length, 0)
  assert.equal(page.document.querySelectorAll('.jack[tabindex="0"]').length, 1, 'the board can still be reached with Tab')
  const [x, y] = page.cord().at(-1)
  assert.ok(x < 44 && y < page.find('.board').rect.top)
})

test('clearing a request goes back to the example', async t => {
  const page = await openPage(t)
  const [from, name] = [page.text('#ticket-from'), page.text('#ticket-name')]
  assert.ok(page.find('#clear').hidden)
  page.ask('short links')
  assert.ok(!page.find('#clear').hidden)
  page.click(page.find('#clear'))
  assert.equal(page.document.activeElement, page.find('#ask'))
  assert.deepEqual([page.text('#ticket-from'), page.text('#ticket-name'), page.location.hash], [from, name, ''])
  assert.match(page.text('#status'), /public skills from/)

  page.ask('short links')
  assert.ok(page.press(page.find('#ask'), 'Escape').defaultPrevented)
  assert.equal(page.find('#ask').value, '')
  assert.equal(page.text('#ticket-name'), name)
})

test('examples, Enter and / work from the keyboard', async t => {
  const page = await openPage(t)
  const example = page.document.querySelectorAll('[data-example]')[2]
  page.click(example)
  assert.equal(page.find('#ask').value, example.dataset.example)
  page.find('.request').dispatch('submit')
  assert.equal(page.document.activeElement.getAttribute('aria-selected'), 'true')
  assert.ok(page.press(page.document.activeElement, '/').defaultPrevented)
  assert.equal(page.document.activeElement, page.find('#ask'))
  assert.ok(!page.press(page.find('#ask'), '/').defaultPrevented, 'a slash can still be typed')
  assert.ok(!page.press(page.document.body, '/', { metaKey: true }).defaultPrevented)
})

test('the list shows what fits, best first, then puts everything back', async t => {
  const page = await openPage(t)
  const readList = () => page.document.querySelectorAll('.list .skill').map(item => item.dataset.id)
  const everything = readList()
  page.click(page.find('button[data-view="list"]'))
  assert.ok(!page.find('#list').hidden && page.find('#board').hidden && page.find('#cord').hidden)
  assert.equal(page.location.hash, '#view=list')
  assert.equal(page.find('button[data-view="list"]').getAttribute('aria-pressed'), 'true')

  page.ask('expand short links')
  const shown = page.document.querySelectorAll('#list-matches .skill').map(item => item.dataset.id)
  assert.equal(shown[0], 'repost-url-expand')
  assert.ok(shown.length < everything.length)
  assert.ok(page.document.querySelectorAll('.list-group').every(group => group.hidden))
  assert.deepEqual([...readList()].sort(), [...everything].sort(), 'nothing is lost or repeated')

  page.click(page.find('#clear'))
  assert.deepEqual(readList(), everything)
  assert.ok(page.find('#list-matches').hidden && page.document.querySelectorAll('.list-group').every(group => !group.hidden))
  page.click(page.find('button[data-view="board"]'))
  assert.ok(!page.find('#board').hidden && !page.find('#cord').hidden)
})

test('a shared link opens the same thing, and other links are left alone', async t => {
  await t.test('a skill in the list', async t => {
    const page = await openPage(t, { hash: '#ask=magic+wand&skill=learnings&view=list' })
    assert.equal(page.find('#ask').value, 'magic wand')
    assert.equal(page.text('#ticket-name'), 'learnings')
    assert.equal(page.find('.switchboard').dataset.view, 'list')
    page.location.hash = '#skill=whats-next'
    page.document.window.dispatch('hashchange')
    assert.equal(page.text('#ticket-name'), 'whats-next')
    assert.equal(page.find('.switchboard').dataset.view, 'board')
  })
  await t.test('a section', async t => {
    const page = await openPage(t, { hash: '#setup' })
    assert.equal(page.location.hash, '#setup')
  })
  await t.test('something that does not exist', async t => {
    const page = await openPage(t, { hash: '#skill=<img src=x>&view=nothing' })
    assert.notEqual(page.text('#ticket-name'), '<img src=x>')
    assert.equal(page.find('.switchboard').dataset.view, 'board')
  })
})

test('choices change the command, the prompt and every button together', async t => {
  const page = await openPage(t)
  const command = () => page.find('#setup-command').textContent.split('\n').at(-1)
  const box = id => page.find(`input[value="${id}"]`)
  const note = id => page.find(`[data-note="${id}"]`)
  assert.equal(command(), 'node scripts/master.mjs setup')

  page.click(page.find('#jack-voice-mode-skill'))
  page.click(page.find('#ticket-body [data-add]'))
  assert.equal(command(), 'node scripts/master.mjs setup voice-mode-skill')
  assert.equal(page.text('#ticket-body [data-add]'), 'Added to setup')
  assert.equal(page.text('#skill-voice-mode-skill [data-add]'), 'Added to setup')
  assert.ok(box('whats-next').checked && box('whats-next').disabled)
  assert.equal(note('whats-next').textContent, 'Needed by voice-mode-skill')
  page.click(page.find('#jack-whats-next'))
  assert.equal(page.text('#ticket-body [data-add]'), 'Needed by voice-mode-skill')
  assert.ok(page.find('#ticket-body [data-add]').disabled)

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
    const page = await openPage(t, { sessionStorage: makeStorage({ 'master-agent-skill:setup': '{ not finished' }) })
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

test('help opens with keyboard focus, and Escape closes one thing at a time', async t => {
  const page = await openPage(t, { width: 375 })
  const tip = page.find('#tip')
  const isOpen = () => page.document.openPopovers.has(tip)
  page.document.scrolled = 1100
  page.click(page.find('#jack-gong-room'))
  assert.ok(page.find('.ticket-holder').hasAttribute('data-sheet'))

  page.document.isUsingKeyboard = true
  const button = page.find('#ticket-body [data-help]')
  button.focus()
  assert.ok(isOpen())
  // Focus that was inside the tip goes back to its button, which must not open it again.
  page.document.activeElement = page.find('#tip-text')
  page.press(page.document.activeElement, 'Escape')
  assert.equal(page.document.activeElement, button)
  assert.ok(!isOpen())
  assert.ok(page.find('.ticket-holder').hasAttribute('data-sheet'))
  page.press(button, ' ')
  assert.ok(isOpen())

  page.press(page.document.body, 'Escape')
  page.press(page.document.body, 'Escape')
  assert.ok(!isOpen() && !page.find('.ticket-holder').hasAttribute('data-sheet'))
})

test('on a small screen the ticket comes to a jack further down', async t => {
  const page = await openPage(t, { width: 375, height: 700 })
  page.document.scrolled = 350
  page.click(page.find('#jack-whats-next'))
  assert.ok(!page.find('.ticket-holder').hasAttribute('data-sheet'), 'the ticket can already be seen')
  page.document.scrolled = 1200
  page.click(page.find('#jack-gong-room'))
  assert.ok(page.find('.ticket-holder').hasAttribute('data-sheet'))
  assert.equal(page.find('.ticket-place').style.minHeight, '430px', 'the board stays where it is')
  page.click(page.find('.ticket-close'))
  assert.ok(!page.find('.ticket-holder').hasAttribute('data-sheet'))
  assert.equal(page.find('.ticket-place').style.minHeight, '')
  assert.equal(page.document.activeElement, page.find('#jack-gong-room'))
})

test('the demo answers real examples until someone starts using the page', async t => {
  const page = await openPage(t)
  const [first] = page.document.querySelectorAll('[data-example]').map(button => button.dataset.example)
  assert.equal(page.find('#ask').placeholder, first)
  page.wait(4300)
  const typing = page.find('#ask').placeholder
  assert.ok(typing.length < 8, typing)
  page.wait(3000)
  const second = page.find('#ask').placeholder
  assert.equal(page.text('#ticket-from'), `Closest to “${second}”`)
  assert.notEqual(second, first)
  assert.equal(page.location.hash, '', 'an example is not something the visitor asked')
  assert.match(page.text('#status'), /public skills from/)

  // Someone reading the ticket shouldn't have it change under them.
  page.find('.ticket').dispatch('pointerenter')
  page.wait(20_000)
  assert.equal(page.find('#ask').placeholder, second)
  page.find('.ticket').dispatch('pointerleave')
  page.wait(1100)
  assert.notEqual(page.find('#ask').placeholder, second)

  // A half-typed example is finished, not left behind.
  page.find('.board').dispatch('pointerdown')
  const last = page.find('#ask').placeholder
  assert.equal(page.text('#ticket-from'), `Closest to “${last}”`)
  page.wait(60_000)
  assert.equal(page.find('#ask').placeholder, last)
})

test('the demo stays off for reduced motion, small screens and shared links', async t => {
  for (const options of [{ reducedMotion: true }, { width: 375 }, { hash: '#skill=whats-next' }]) {
    await t.test(JSON.stringify(options), async t => {
      const page = await openPage(t, options)
      const before = page.find('#ask').placeholder
      page.wait(60_000)
      assert.equal(page.find('#ask').placeholder, before)
    })
  }
  assert.equal(chooseNext(['a', 'b', 'c'], 0, () => true), 1)
  assert.equal(chooseNext(['a', 'b', 'c'], 0, request => request === 'c'), 2)
  assert.equal(chooseNext(['a', 'b', 'c'], 2, () => false), 0)
})

test('motion follows the visitor’s setting until they choose', async t => {
  const localStorage = makeStorage()
  await t.test('the setting', async t => {
    const page = await openPage(t, { reducedMotion: true, localStorage })
    assert.equal(page.document.documentElement.dataset.motion, 'off')
    assert.equal(page.text('#motion'), 'Play motion')
    page.ask('solder the magic wand')
    assert.equal(page.find('#cord').dataset.state, 'plugged', 'the cord goes straight there')
    page.click(page.find('#motion'))
    assert.equal(page.document.documentElement.dataset.motion, 'on')
    assert.equal(page.text('#motion'), 'Pause motion')
  })
  await t.test('their choice next time', async t => {
    const page = await openPage(t, { reducedMotion: true, localStorage })
    assert.equal(page.document.documentElement.dataset.motion, 'on')
    page.scrollAway(true)
    assert.ok(page.find('.switchboard').hasAttribute('data-away'))
    page.scrollAway(false)
    assert.ok(!page.find('.switchboard').hasAttribute('data-away'))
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

/** A box in the section's own coordinates, which are the ones the cord uses. — Claude Opus 5.6 */
function inSection(page, element) {
  const [origin, box] = [page.find('.switchboard').rect, element.rect]
  return { left: box.left - origin.left, top: box.top - origin.top, right: box.left + box.width - origin.left, bottom: box.top + box.height - origin.top }
}

function isAt(page, [x, y], jack) {
  const socket = inSection(page, jack.querySelector('.socket'))
  return Math.hypot(x - (socket.left + socket.right) / 2, y - (socket.top + socket.bottom) / 2) < 0.2
}

function touches(x, y, box, reach) {
  return x + reach > box.left && x - reach < box.right && y + reach > box.top && y - reach < box.bottom
}
