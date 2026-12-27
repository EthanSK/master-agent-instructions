// Makes every Copy button on the page work.
//
// A button copies the text marked `data-copy-text` in the same block, so the two
// can't get out of step. If the browser won't allow copying, the text is selected
// instead, ready for the usual keys. — Claude Opus 5.6

export function setUpCopyButtons(announcement) {
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-copy]')
    if (!button) return
    const source = button.closest('.copyable').querySelector('[data-copy-text]')
    const result = (await copy(source)) ? 'Copied' : 'Text selected'
    const label = button.querySelector('[data-copy-label]')
    label.textContent = result
    button.toggleAttribute('data-copied', result === 'Copied')
    announcement.textContent = result
    clearTimeout(timers.get(button))
    timers.set(button, setTimeout(() => {
      label.textContent = 'Copy'
      button.removeAttribute('data-copied')
      // Empty again, so copying the same thing twice is announced twice.
      announcement.textContent = ''
    }, 2200))
  })
}

async function copy(source) {
  try {
    await navigator.clipboard.writeText(source.textContent)
    return true
  } catch {
    // Older browsers and pages without HTTPS only copy what's selected.
    getSelection().selectAllChildren(source)
    try {
      return document.execCommand('copy')
    } catch {
      return false
    }
  }
}

const timers = new WeakMap()
