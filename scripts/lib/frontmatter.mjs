// Reads the name and description from the top of a SKILL.md file.
//
// Used by local-skills.mjs. It covers the YAML that skill files really use for
// these two fields: plain, quoted, folded and multi-line text. A full YAML
// library would mean an install step, and setup has to work from a clean
// download. Anything it cannot read comes back empty instead of failing, because
// one unusual file must not hide every other skill. — Claude Opus 5.6

/**
 * @param {string} text Contents of a SKILL.md file
 * @returns {{name: string, description: string}} Empty strings for missing fields
 */
export function readSkillDetails(text) {
  const fields = readTopLevelFields(text)
  return { name: fields.get('name') ?? '', description: fields.get('description') ?? '' }
}

/** Collects each top-level field with the indented lines that continue it. — Claude Opus 5.6 */
function readTopLevelFields(text) {
  const fields = new Map()
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  if (lines[0]?.trim() !== '---') return fields
  const end = lines.findIndex((line, index) => index > 0 && /^(?:---|\.\.\.)\s*$/.test(line))
  if (end === -1) return fields

  for (let index = 1; index < end; index++) {
    const match = lines[index].match(/^([\w-]+):(?:\s+(.*)|\s*)$/)
    if (!match) continue
    const more = []
    while (index + 1 < end && (/^\s+\S/.test(lines[index + 1]) || lines[index + 1].trim() === '')) more.push(lines[++index])
    fields.set(match[1], readValue(match[2]?.trim() ?? '', more))
  }
  return fields
}

/** Turns one field's text into a single line, which is all a skill list needs. — Claude Opus 5.6 */
function readValue(first, more) {
  const rest = more.map(line => line.trim())
  // `>` and `|` start a block, and the text is on the lines below.
  if (/^[>|][+-]?\d*[+-]?(?:\s+#.*)?$/.test(first)) return tidy(rest.join(' '))
  const joined = tidy([first, ...rest].join(' '))
  if (joined.startsWith('"')) {
    const quoted = joined.match(/^"((?:[^"\\]|\\.)*)"/)
    return quoted ? tidy(quoted[1].replace(/\\(?:u([\da-f]{4})|(.))/gi, readEscape)) : joined
  }
  if (joined.startsWith("'")) {
    const quoted = joined.match(/^'((?:[^']|'')*)'/)
    return quoted ? tidy(quoted[1].replaceAll("''", "'")) : joined
  }
  return joined.replace(/(?:^|\s)#.*$/, '').trim()
}

function readEscape(_, code, letter) {
  if (code) return String.fromCharCode(Number.parseInt(code, 16))
  return letter === 'n' || letter === 't' ? ' ' : letter
}

function tidy(text) {
  return text.replace(/\s+/g, ' ').trim()
}
