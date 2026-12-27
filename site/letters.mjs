// The display lettering: wide, heavy capitals cut like hull plates.
//
// page.mjs turns the site's name, the section headings and the skill names into
// these shapes while the site is built. Every outer corner is a straight cut and
// every open end leans the same way, so any two letters look like parts of one ship.
// They are drawn here because the page needed its own face at a very large size, with
// real thickness, moving light and tiny windows inside each letter. The real words stay
// in the HTML beside the shapes for screen readers and search. — Claude Opus 5.6

/**
 * Draws one word. Capitals are 100 units tall. — Claude Opus 5.6
 *
 * @param {string} word
 * @returns {{d: string, width: number} | null} Null when a character has no shape, so the caller can show plain text
 */
export function drawWord(word) {
  const characters = [...word.toUpperCase()]
  if (!characters.length || characters.some(character => !LETTERS[character])) return null
  let x = 0
  let d = ''
  characters.forEach((character, index) => {
    if (index) x += SPACE - (CLOSER[characters[index - 1] + character] ?? 0)
    const [width, shape] = LETTERS[character]
    d += moveRight(shape, x)
    x += width
  })
  return { d, width: x }
}

function moveRight(shape, x) {
  return shape.replace(/([MLH])(-?[\d.]+)/g, (whole, command, at) => `${command}${Math.round((Number(at) + x) * 10) / 10}`)
}

const SPACE = 13

// Pairs that lean apart need to stand closer.
const CLOSER = { AV: 26, VA: 26, AT: 20, TA: 20, AY: 26, YA: 26, LT: 22, LY: 24, LV: 22, PA: 16, FA: 16, RT: 6, RY: 8, KO: 8 }

// Each letter is its width, then its outline. Holes are later parts of the same outline,
// and the page fills them with the even-odd rule.
const LETTERS = {
  A: [124, 'M0 100L42 0H82L124 100H90L81.5 78H42.5L33.7 100ZM51.5 55H72.5L62 27Z'],
  B: [110, 'M0 0H88L106 16V38L95 49L110 61V84L92 100H0ZM30 22H72L76 26V35L72 39H30ZM30 60H75L79 64V74L75 78H30Z'],
  C: [112, 'M20 0H112L102 24H36L30 30V70L36 76H102L112 100H20L0 80V20Z'],
  D: [112, 'M0 0H90L112 22V78L90 100H0ZM30 24V76H76L82 70V30L76 24Z'],
  E: [104, 'M0 0H104L94 24H30V38H88L79 60H30V76H94L104 100H0Z'],
  F: [104, 'M0 0H104L94 24H30V42H86L77 65H30V100H0Z'],
  G: [112, 'M20 0H112L102 24H36L30 30V70L36 76H82V64H58L66 44H112V100H20L0 80V20Z'],
  H: [112, 'M0 0H30V38H82V0H112V100H82V61H30V100H0Z'],
  I: [30, 'M0 0H30V100H0Z'],
  J: [88, 'M58 0H88V80L68 100H0L10 76H52L58 70Z'],
  K: [120, 'M0 0H30V38H42L78 0H118L70 50L120 100H79L42 62H30V100H0Z'],
  L: [102, 'M0 0H30V76H92L102 100H0Z'],
  M: [138, 'M0 0H38L69 46L100 0H138V100H108V45L78 88H60L30 45V100H0Z'],
  N: [114, 'M0 0H34L84 58V0H114V100H80L30 42V100H0Z'],
  O: [118, 'M20 0H98L118 20V80L98 100H20L0 80V20ZM36 24L30 30V70L36 76H82L88 70V30L82 24Z'],
  P: [110, 'M0 0H90L110 20V50L90 70H30V100H0ZM30 23V47H74L80 41V29L74 23Z'],
  Q: [126, 'M20 0H98L118 20V80L112 86L126 100H20L0 80V20ZM36 24L30 30V70L36 76H82L88 70V30L82 24Z'],
  R: [116, 'M0 0H90L110 20V46L93 63L116 100H81L61 68H30V100H0ZM30 23V45H74L80 39V29L74 23Z'],
  S: [112, 'M20 0H108L98 24H34L30 28V34L34 38H92L112 58V80L92 100H0L10 76H78L82 72V66L78 62H20L0 42V20Z'],
  T: [116, 'M0 0H116L106 24H73V100H43V24H10Z'],
  U: [114, 'M0 0H30V70L36 76H78L84 70V0H114V80L94 100H20L0 80Z'],
  V: [124, 'M0 0H33L62 68L91 0H124L82 100H42Z'],
  W: [174, 'M0 0H32L50 62L72 0H102L124 62L142 0H174L142 100H106L87 46L68 100H32Z'],
  X: [122, 'M0 0H40L61 30L82 0H122L82 50L122 100H82L61 70L40 100H0L40 50Z'],
  Y: [120, 'M0 0H37L60 37L83 0H120L75 66V100H45V66Z'],
  Z: [108, 'M0 0H108V24L48 76H98L108 100H0V76L60 24H10Z'],
  0: [108, 'M20 0H88L108 20V80L88 100H20L0 80V20ZM36 24L30 30V70L36 76H72L78 70V30L72 24Z'],
  1: [46, 'M0 14L20 0H46V100H16V32H0Z'],
  2: [110, 'M0 0H90L110 20V42L92 60H36L30 66V76H100L110 100H0V56L18 38H74L80 34V28L74 24H10Z'],
  3: [108, 'M0 0H90L108 18V38L97 50L108 62V82L90 100H0L10 76H72L78 71V66L72 61H30V39H72L78 34V29L72 24H10Z'],
  4: [104, 'M0 0H30V42H74V0H104V100H74V66H0Z'],
  5: [108, 'M0 0H104L94 24H30V36H88L108 56V80L88 100H0L10 76H72L78 71V65L72 60H0Z'],
  6: [108, 'M20 0H102L92 24H36L30 30V38H88L108 58V80L88 100H20L0 80V20ZM30 60V70L36 76H72L78 71V65L72 60Z'],
  7: [106, 'M0 0H106V24L62 100H28L70 24H10Z'],
  8: [108, 'M18 0H90L108 18V38L97 49L108 60V82L90 100H18L0 82V60L11 49L0 38V18ZM34 22L30 26V35L34 39H74L78 35V26L74 22ZM34 60L30 64V74L34 78H74L78 74V64L74 60Z'],
  9: [108, 'M88 100H6L16 76H72L78 70V62H20L0 42V20L20 0H88L108 20V80ZM78 40V30L72 24H36L30 29V35L36 40Z'],
  '-': [40, 'M0 40H40V62H0Z'],
  '.': [26, 'M0 74H26V100H0Z'],
  '’': [26, 'M0 0H26L16 36H0Z'],
  "'": [26, 'M0 0H26L16 36H0Z'],
  '?': [106, 'M0 0H86L106 20V42L86 62H66V70H38V42H70L76 36V29L70 24H10ZM38 78H66V100H38Z']
}
