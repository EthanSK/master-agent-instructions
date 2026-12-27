// Runs the five tabs and flies the fleet to the chosen ship.
//
// Without scripts the tabs are plain links and every skill is on the page. This turns
// them into real tabs: arrow keys, Home and End move between them, and one skill shows
// at a time. The ships sit side by side in one long line, and `--at` tells styles.css
// which of them the camera is on. — Claude Opus 5.6

export function makeTabs({ list, stage, onPick }) {
  const tabs = [...list.querySelectorAll('.tab')]
  const panels = [...stage.querySelectorAll('.skill')]
  const berths = [...stage.querySelectorAll('.berth')]
  let at = 0
  let landing = 0

  list.setAttribute('role', 'tablist')
  for (const tab of tabs) {
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-controls', `skill-${tab.dataset.skill}`)
  }
  for (const panel of panels) panel.setAttribute('role', 'tabpanel')

  list.addEventListener('click', event => {
    const tab = event.target.closest('.tab')
    // Opening a tab in a new window still works, because it's a link.
    if (!tab || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onPick(tab.dataset.skill)
  })
  list.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const next = {
      ArrowRight: (at + 1) % tabs.length,
      ArrowLeft: (at - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
      ' ': tabs.indexOf(event.target.closest('.tab'))
    }[event.key]
    if (next === undefined || next < 0) return
    event.preventDefault()
    onPick(tabs[next].dataset.skill)
    tabs[next].focus({ preventScroll: true })
  })

  return { show, focus: () => tabs[at]?.focus() }

  /**
   * Shows one skill and lights the tabs that fit the request.
   * Returns how many ships the camera passed, below zero when it went back.
   * — Claude Opus 5.6
   */
  function show({ skill, matches }) {
    const next = tabs.findIndex(tab => tab.dataset.skill === skill.id)
    const travel = next - at
    at = next
    list.toggleAttribute('data-asked', matches.length > 0)
    tabs.forEach((tab, index) => {
      const place = matches.findIndex(match => match.skill.id === tab.dataset.skill)
      tab.setAttribute('aria-selected', String(index === at))
      tab.tabIndex = index === at ? 0 : -1
      tab.toggleAttribute('data-fit', place >= 0)
    })
    for (const parts of [tabs, panels, berths]) parts.forEach((part, index) => part.toggleAttribute('data-current', index === at))
    if (!travel) return 0

    // Set before the panel appears, so it arrives from the side the ship came from.
    stage.dataset.way = travel > 0 ? 'next' : 'back'
    stage.style.setProperty('--at', at)
    stage.setAttribute('data-moving', '')
    clearTimeout(landing)
    landing = setTimeout(() => stage.removeAttribute('data-moving'), 1100)
    // Only the row itself scrolls. scrollIntoView could move the whole page too.
    const tab = tabs[at]
    list.scrollTo?.({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2 })
    return travel
  }
}
