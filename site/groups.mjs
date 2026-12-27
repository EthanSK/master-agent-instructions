// Puts the skills in the order their ships fly in.
//
// The names and details all come from catalog.json. This only says which ones lead,
// so the first tab is the skill most people want to see. Anything the list doesn't
// name follows behind, and a name the catalogue no longer has is skipped.
// — Claude Opus 5.6

/**
 * @param {import('../scripts/lib/selection.mjs').CatalogSkill[]} skills
 * @returns {import('../scripts/lib/selection.mjs').CatalogSkill[]}
 */
export function orderSkills(skills) {
  const place = skill => (LEADERS.includes(skill.id) ? LEADERS.indexOf(skill.id) : LEADERS.length)
  return [...skills].sort((a, b) => place(a) - place(b))
}

export function projectOf(skill) {
  return skill.repository.split('/').at(-1)
}

const LEADERS = ['response-preferences', 'voice-mode-skill', 'recover-missed-speech', 'whats-next', 'learned-user-preferences']
