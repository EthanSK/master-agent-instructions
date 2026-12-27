// Matches a plain request to the skills that could handle it, best first.
//
// `node scripts/master.mjs find` runs this over the skills on this computer.
// The website runs the same file over the public catalogue, so the board shows
// how matching really behaves instead of a scripted demo. That is why nothing
// here may import a Node module.
//
// Matching only suggests. It compares words and cannot judge meaning, so
// SKILL.md tells the agent to read the descriptions and choose for itself.
// An embedding model was the alternative. It would have needed a download or a
// network call, and private skill descriptions must never leave the computer.
// — Claude Opus 5.6

/**
 * Ranks skills against a request. Each result keeps the request words that
 * matched so people can see why it was suggested. — Claude Opus 5.6
 *
 * @template {{name: string, id?: string, description?: string}} Skill
 * @param {string} request
 * @param {Skill[]} skills
 * @param {{limit?: number}} [options]
 * @returns {{skill: Skill, score: number, words: string[]}[]}
 */
export function matchSkills(request, skills, { limit = Infinity } = {}) {
  const wanted = readWords(request)
  if (!wanted.length || !skills.length) return []

  const entries = skills.map(skill => {
    const name = new Set(readWords(skill.id ? `${skill.id} ${skill.name}` : skill.name).map(word => word.root))
    const description = new Set(readWords(skill.description ?? '').map(word => word.root))
    return { skill, name, description, vocabulary: new Set([...name, ...description]) }
  })
  const rarity = measureRarity(entries.map(entry => entry.vocabulary))
  const spokenRequest = spellOut(request)

  const results = entries
    .map(({ skill, name, description }) => {
      let score = 0
      const words = []
      for (const word of wanted) {
        const strength = Math.max(
          closeness(word.root, name) * NAME_WEIGHT,
          closeness(word.root, description) * DESCRIPTION_WEIGHT
        )
        if (!strength) continue
        score += strength * rarity(word.root)
        words.push(word.written)
      }
      // Covering more of the request beats matching one rare word very well.
      score *= 0.4 + 0.6 * (words.length / wanted.length)
      // Someone who types a skill's name has already chosen it.
      if (namesSkill(spokenRequest, skill)) score += NAMED_BONUS
      return { skill, score, words }
    })
    .filter(result => result.score > 0)
    .sort((a, b) => b.score - a.score || compareText(a.skill.id ?? a.skill.name, b.skill.id ?? b.skill.name))
  // One shared everyday word isn't a real match when another skill fits far better.
  return results.filter(result => result.score >= results[0].score * WEAKEST_RESULT).slice(0, limit)
}

/** Checks for a skill's full name inside the request, written with spaces or hyphens. — Claude Opus 5.6 */
function namesSkill(spokenRequest, skill) {
  return [skill.id, skill.name].some(name => name && ` ${spokenRequest} `.includes(` ${spellOut(name)} `))
}

/** Scores the closest word in a set: 1 for the same word, less for a word that starts with it or has one typo. — Claude Opus 5.6 */
function closeness(root, words) {
  if (words.has(root)) return 1
  let best = 0
  for (const word of words) {
    if (root.length >= 3 && word.startsWith(root)) best = Math.max(best, 0.6)
    else if (root.length >= 5 && word.length >= 5 && isOneTypoApart(root, word)) best = Math.max(best, 0.5)
  }
  return best
}

/** Gives words found in few skills more weight, so “Rekordbox” counts for more than “skill”. — Claude Opus 5.6 */
function measureRarity(vocabularies) {
  const counts = new Map()
  for (const vocabulary of vocabularies) {
    for (const word of vocabulary) counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  return root => {
    const count = counts.get(root) ?? 1
    return Math.log(1 + (vocabularies.length - count + 0.5) / (count + 0.5)) + 0.2
  }
}

/** Splits text into its meaningful words, keeping both the written form and the root used for comparing. — Claude Opus 5.6 */
function readWords(text) {
  const seen = new Set()
  const words = []
  for (const written of spellOut(text).split(' ')) {
    if (!written || COMMON_WORDS.has(written)) continue
    const root = findRoot(written)
    if (seen.has(root)) continue
    seen.add(root)
    words.push({ written, root })
  }
  return words
}

/** Lowercases text and turns punctuation into spaces, so `whats-next` and “What’s next?” compare equal. — Claude Opus 5.6 */
function spellOut(text) {
  return String(text)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Removes common English endings. Both sides go through it, so a rough root still compares fairly. — Claude Opus 5.6 */
function findRoot(word) {
  if (word.length < 4) return word
  let root = word
  if (root.endsWith('ies') && root.length > 4) root = `${root.slice(0, -3)}y`
  else if (/(?:ss|sh|ch|x|z)es$/.test(root)) root = root.slice(0, -2)
  else if (root.endsWith('s') && !/(?:ss|us|is)$/.test(root)) root = root.slice(0, -1)
  for (const ending of ['ing', 'ed']) {
    if (!root.endsWith(ending) || root.length - ending.length < 3) continue
    root = root.slice(0, -ending.length)
    // “planning” becomes “plan”. Words such as “call” keep their double letter.
    if (/([^lsz])\1$/.test(root)) root = root.slice(0, -1)
    break
  }
  return root.endsWith('e') && root.length > 3 ? root.slice(0, -1) : root
}

/** Allows one missing, extra, changed or swapped letter. — Claude Opus 5.6 */
function isOneTypoApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  const restA = a.slice(start)
  const restB = b.slice(start)
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1) ||
    (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2))
}

/** Sorts by plain character order, so results are the same on every computer and in every language. — Claude Opus 5.6 */
function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

const NAME_WEIGHT = 3
const DESCRIPTION_WEIGHT = 2
const NAMED_BONUS = 100
const WEAKEST_RESULT = 0.3

// Words that appear in almost any request and say nothing about which skill fits.
const COMMON_WORDS = new Set(
  ('a about all also am an and any are as at be been but by can could did do does doing dont for from get give go had has have help ' +
   'her him his how i id if ill im in into is it its ive just let lets like make me my need of on or our out please she should so ' +
   'some something than that the their them then there these they thing things this those to too up us use used using want was we ' +
   'were what when where which who will with would you your').split(' ')
)
