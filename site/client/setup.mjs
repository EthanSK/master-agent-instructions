// Turns the choices under Set Up into a command and a prompt to copy.
//
// It uses the same rules as the installer, from scripts/lib. A choice brings in the
// skills it needs, and a skill that can't run on the chosen computer is left out.
// The choices last as long as the tab and stay in this browser. A folder name can
// be private, so it's never put in the address. — Claude Opus 5.6
import { PLATFORM_NAMES, describePlatforms, selectSkills, worksOn } from '../../scripts/lib/selection.mjs'
import { writeAgentPrompt, writeSetupCommands } from '../../scripts/lib/setup-command.mjs'

export function makeSetup({ form, skills, onChange }) {
  const startup = form.querySelector('#startup')
  const folder = form.querySelector('#codex-folder')
  const boxes = [...form.querySelectorAll('input[name="skill"]')]
  const chosen = new Set()
  restore()
  update()

  form.addEventListener('submit', event => event.preventDefault())
  form.addEventListener('input', event => {
    if (event.target.name === 'skill') return toggle(event.target.value)
    update()
    onChange()
  })

  return { toggle, markButtons }

  function toggle(id) {
    if (!chosen.delete(id)) chosen.add(id)
    update()
    onChange()
  }

  function readPlatform() {
    return form.querySelector('input[name="platform"]:checked').value
  }

  /** Works out what one skill's box and button should say. — Claude Opus 5.6 */
  function describe(id) {
    const platform = readPlatform()
    // A skill only runs where everything it needs also runs, so the note names those computers.
    const { selected: together } = selectSkills(skills, [id])
    if (!together.every(skill => worksOn(skill, platform))) {
      const platforms = Object.keys(PLATFORM_NAMES).filter(name => together.every(skill => worksOn(skill, name)))
      return { isIncluded: false, isFixed: true, note: `Only on ${describePlatforms({ platforms })}` }
    }
    const { selected, neededBy } = readChoice(platform)
    const parents = neededBy.get(id)
    if (parents) return { isIncluded: true, isFixed: true, note: `Needed by ${parents.map(parent => skills.find(item => item.id === parent).label).join(' and ')}` }
    return { isIncluded: selected.some(skill => skill.id === id), isFixed: false, note: '' }
  }

  function readChoice(platform) {
    const possible = [...chosen].filter(id => selectSkills(skills, [id]).selected.every(skill => worksOn(skill, platform)))
    return selectSkills(skills, possible)
  }

  function update() {
    for (const box of boxes) {
      const { isIncluded, isFixed, note } = describe(box.value)
      box.checked = isIncluded
      box.disabled = isFixed
      const label = form.querySelector(`[data-note="${box.value}"]`)
      label.textContent = note
      label.hidden = !note
    }
    const platform = readPlatform()
    // Skills that come along anyway aren't repeated in the command.
    const { selected, neededBy } = readChoice(platform)
    const named = selected.map(skill => skill.id).filter(id => !neededBy.has(id))
    const choices = { skills: named, startup: startup.checked, codexHome: folder.value, platform }
    document.getElementById('setup-command').textContent = writeSetupCommands(choices)
    document.getElementById('setup-prompt').textContent = writeAgentPrompt(choices)
    document.querySelector('[data-startup-change]').hidden = !startup.checked
    save()
  }

  /** Makes every “Add to setup” button match the boxes. — Claude Opus 5.6 */
  function markButtons(root) {
    for (const button of root.querySelectorAll('[data-add]')) {
      const { isIncluded, isFixed, note } = describe(button.dataset.add)
      button.setAttribute('aria-pressed', String(isIncluded))
      button.disabled = isFixed
      button.querySelector('[data-add-label]').textContent = note || (isIncluded ? 'Added to setup' : 'Add to setup')
    }
  }

  function save() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ skills: [...chosen], platform: readPlatform(), startup: startup.checked, folder: folder.value }))
    } catch {
      // Private windows can block storage. Everything else still works.
    }
  }

  function restore() {
    let saved = {}
    try {
      saved = JSON.parse((sessionStorage.getItem(STORAGE_KEY) ?? sessionStorage.getItem('master-agent-skill:setup'))) ?? {}
    } catch {}
    for (const id of saved.skills ?? []) if (boxes.some(box => box.value === id)) chosen.add(id)
    const platform = saved.platform ?? guessPlatform()
    for (const option of form.querySelectorAll('input[name="platform"]')) option.checked = option.value === platform
    startup.checked = saved.startup ?? true
    folder.value = saved.folder ?? ''
  }
}

/** Guesses the computer, using the names Node uses for them. — Claude Opus 5.6 */
export function guessPlatform({ userAgentData, platform = '', userAgent = '' } = navigator) {
  const name = `${userAgentData?.platform ?? ''} ${platform} ${userAgent}`
  if (/mac|iphone|ipad/i.test(name)) return 'darwin'
  if (/win/i.test(name)) return 'win32'
  return /linux|android|cros|x11/i.test(name) ? 'linux' : 'darwin'
}

const STORAGE_KEY = 'master-agent-instructions:setup'
