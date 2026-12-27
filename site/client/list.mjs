// Narrows the full list to the skills that fit a request.
//
// The matching entries move into their own list, best first, instead of being
// reordered with CSS. That keeps the reading order and the Tab order the same as
// what's on screen. — Claude Opus 5.6

export function makeList(list, found) {
  const groups = [...list.querySelectorAll('.list-group')].map(group => {
    const home = group.querySelector('.skill-list')
    return { group, home, items: [...home.children] }
  })
  let isNarrowed = false

  return { show }

  /** Shows only these matches, or everything again when there is no request. — Claude Opus 5.6 */
  function show(matches) {
    if (!matches && !isNarrowed) return
    for (const { group, home, items } of groups) {
      home.append(...items)
      group.hidden = Boolean(matches)
    }
    found.hidden = !matches
    found.replaceChildren(...(matches ?? []).map(match => match.skill.item))
    isNarrowed = Boolean(matches)
  }
}
