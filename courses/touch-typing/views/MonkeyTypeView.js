import { Button } from "@dojofoo/course-sdk/components"

// Each column refers to a physical position. The drills never change OS settings.
const layouts = {
  QWERTY: ["qwertyuiop", "asdfghjkl;", "zxcvbnm,./"],
  Dvorak: ["',.pyfgcrl", "aoeuidhtns", ";qjkxbmwvz"],
  "QWERTZ (DE)": ["qwertzuiop", "asdfghjklö", "yxcvbnm,.-"],
}
const digits = "1234567890"
const codes = [
  [..."QWERTYUIOP"].map(c => "Key" + c).concat("BracketLeft", "BracketRight", "Backslash"),
  [..."ASDFGHJKL"].map(c => "Key" + c).concat("Semicolon", "Quote", "Backslash"),
  [..."ZXCVBNM"].map(c => "Key" + c).concat("Comma", "Period", "Slash"),
  [...digits].map(c => "Digit" + c).concat("Minus", "Equal"),
]
const extensions = {
  QWERTY: ["[]\\", "'", "", "-="],
  Dvorak: ["/=\\", "-", "", "[]"],
  "QWERTZ (DE)": ["ü+", "ä#", "", "ß"],
}
const usShift = { ...Object.fromEntries([...digits].map((c, i) => [c, "!@#$%^&*()"[i]])),
  "[": "{", "]": "}", "\\": "|", ";": ":", "'": '"', ",": "<", ".": ">", "/": "?", "-": "_", "=": "+" }
const deShift = { ...Object.fromEntries([...digits].map((c, i) => [c, '!"§$%&/()='[i]])),
  "ß": "?", "+": "*", "#": "'", ",": ";", ".": ":", "-": "_" }
export const boards = {}
for (const [layout, rows] of Object.entries(layouts)) {
  const byCode = new Map(), byLetter = new Map()
  const shift = layout === "QWERTZ (DE)" ? deShift : usShift
  const lines = [...rows, digits].map((line, row) => [...(line + extensions[layout][row])].map((base, column) => {
    const key = { code: codes[row][column], base, upper: shift[base] ?? base.toUpperCase(), row, column }
    byCode.set(key.code, key)
    byLetter.set(base, key)
    byLetter.set(key.upper, key)
    return key
  }))
  if (layout !== "QWERTZ (DE)") {
    const grave = { code: "Backquote", base: "`", upper: "~", row: 3, column: 0 }
    byCode.set(grave.code, grave)
    byLetter.set(grave.base, grave)
    byLetter.set(grave.upper, grave)
  }
  for (const [code, base, row, column] of [["Tab", "⇥", 0, -1], ["Enter", "↵", 1, 12]]) {
    const key = { code, base, row, column }
    byLetter.set(base, key)
    byCode.set(code, key)
  }
  boards[layout] = { lines, byCode, byLetter }
}

// Upper edge of Ratatype's beginner band. This only changes key feedback.
const fastWpm = 30
const fingers = ["Left little", "Left ring", "Left middle", "Left index", "Left index",
  "Right index", "Right index", "Right middle", "Right ring", "Right little"]
function finger(letter, layout) {
  if (letter === " ") return "Thumb"
  if (letter === "⇥") return "Left little"
  const column = boards[layout].byLetter.get(letter)?.column
  return column == null ? undefined : fingers[Math.min(column, 9)]
}

function shiftFor(letter, layout) {
  const key = boards[layout].byLetter.get(letter)
  if (key?.upper === letter) return key.column < 5 ? "ShiftRight" : "ShiftLeft"
}

// Each anchor visits half the ring and returns. Its neighbours cover the reverse half.
function pairDrill(alphabet, id, round) {
  const [stage, anchor] = id.split("-")
  const i = alphabet.indexOf(anchor)
  const half = alphabet.length / 2
  const neighbours = []
  for (let step = 1; step <= half; step++) {
    if (step === half && i >= half) break
    neighbours.push(alphabet[(i + step) % alphabet.length])
  }
  // Keep the same pairs on a retry, but alternate which key leads the group.
  const back = round % 2 === 1
  const full = stage === "anchor"
  const second = stage === "more"
  const split = alphabet.length === 10 ? neighbours.length : Math.ceil(neighbours.length / 2)
  const keys = full ? neighbours : second ? neighbours.slice(split) : neighbours.slice(0, split)
  const groups = keys.map(key => {
    const [a, b] = back ? [key, anchor] : [anchor, key]
    return (a + b).repeat(full ? 1 : 2) + a
  })
  if (!second) groups.splice(back ? groups.length : 0, 0, anchor.repeat(full ? 2 : 3))
  return groups.join(" ")
}

// Each check has three passes through two sets of keys. In one half the
// first set surrounds the second, then their roles swap. Within a single
// set alternate parity instead. The rotation puts the return in the
// other half, so each pair occurs in six separate challenges, even doubles.
function codeLine(id, round) {
  const [, sets, visit, part] = id.split("-")
  const banks = ["dfjksl", "agheru", "iowtyp", "qzxcvbnm", "1234", "567890"]
  const [left, right] = [...sets].map(i => banks[i])
  const back = Number(visit) % 2
  const [outer, inner] = back ? [right, left] : [left, right]
  const domain = Number(sets[0]) >= 4 ? digits : banks.slice(0, 4).join("")
  const pass = Math.floor(visit / 2)
  const shifts = [1, 3, outer.length === 4 ? 2 : outer.length - 1]
  const stride = shifts[pass] === 2 ? 2 : 1
  const groups = []
  for (let i = 0; i < outer.length; i++) {
    // Keep the first pass within the two familiar sets. Across retries
    // each starting pair eventually leads to every possible third key.
    const leads = shifts.map(n => outer[(i + n) % outer.length])
    const ends = [...new Set([...leads, ...domain])]
    const last = ends[(round * 3 + pass) % ends.length]
    for (let j = 0; j < inner.length; j++) {
      if (outer === inner && (Math.floor(i / stride) + Math.floor(j / stride)) % 2 !== back) continue
      groups.push(outer[i] + inner[j] + last)
    }
  }
  const parts = Math.ceil(groups.length / 12)
  // Keep the partition fixed on a retry. Only the ending and order vary.
  const line = groups.filter((_, i) => i % parts === Number(part))
  shuffle(line, Number(sets) * 1009 + Number(visit) * 37 + Number(part) + round * 109)
  return line.join(" ")
}

// Each row names one target followed by six words containing it. Five
// related targets share a line. Each visit uses the next example per row.
const families = {
  en: [
    "ad glad lad mad sad pad had",
    "at hat bat flat cat sat mat",
    "ed red bed led fed shed sled",
    "et pet net set jet vet wet",
    "ip lip dip sip trip ship skip",

    "it fit hit sit bit kit split",
    "op hop stop mop shop top drop",
    "ot hot dot spot pot lot knot",
    "ug hug bug plug dug mug rug",
    "un sun run bun fun spun stun",

    "ap cap map nap gap tap clap",
    "ib rib bib fib nib crib glib",
    "id lid kid hid slid did squid",
    "im swim him slim rim trim dim",
    "ob job sob rob knob mob blob",

    "ai rain rail train sail tail paint",
    "ay day play ray stay tray gray",
    "ae sundae algae aerial aeroplane aerobic aerosol",
    "ee tree green sheep seed sleep feet",
    "ea leaf sea tea dream team clean",

    "oa goat boat coast road float coat",
    "oe toe hoe shoe foe goes poem",
    "re redo replay rerun retell reread rebuild",
    "dis dislike disarm displace disagree distrust discover",
    "er taller softer faster kinder smaller slower",

    "the then them other their these weather",
    "ing king sing ring wing bring thing",
    "tion action motion station nation fiction question",
    "est nest best west test guest chest",
    "and hand band land stand sand grand",

    "int hint mint print joint paint winter",
    "ship ship ships spaceship friendship shipyard shipping",
    "nth month tenth ninth seventh sixteenth eleventh",
    "ear ear hear near dear year clear",
    "ore more shore store core before explore",

    "eal meal real seal deal heal steal",
    "ate late gate plate date skate state",
    "ted waited rested planted acted shouted started",
    "one stone bone cone phone alone tone",
    "ame name game same came flame frame",

    "tor actor motor visitor doctor storm story",
    "ine line fine nine pine shine mine",
    "ave save wave cave brave gave have",
    "ound sound round found ground pound hound",
    "age page age cage stage image village",

    "pre preview preheat prefix prepare predict prepaid",
    "non nonstop nonsense nonfiction nonstick nonzero none",
    "co copilot coworker cooperate coexist coauthor cohost",
    "ly slowly softly quickly kindly quietly gently",
    "ful playful joyful careful helpful useful hopeful",

    "own town brown crown down own grown",
    "ill hill fill will spill still chill",
    "son son season lesson person reason grandson",
    "ink ink sink pink think link drink",
    "rea read real reach dream bread ready",

    "eed seed need feed speed weed indeed",
    "ast fast last past cast mast blast",
    "you you your young youth yours yourself",
    "utt butter button mutter putty shutter gutter",
    "ity city pity unity quality ability activity",
  ],
  de: [
    "ad rad bad pfad nadel faden laden",
    "at rat satt katze hat blatt ratte",
    "ed rede jeder feder leder weder edel",
    "et nett bett wetter kette retten beet",
    "ip lippe wippe tipp kippe rippe krippe",

    "it mit bitte mitte sitz spitz hitze",
    "op top kopf topf knopf stopp klopfen",
    "ot rot brot boot lot bote motte",
    "ug zug flug klug genug trug krug",
    "un und bunt hund rund mund unten",

    "ap pappe apfel mappe kappe zapfen knapp",
    "ib gib bleib schreib leib reib fibel",
    "id idee kleid leid beide heide seide",
    "im im immer himmel zimmer stimme schwimmen",
    "ob oben obst lob grob robe oktober",

    "ai hai mai saite kaiser laib hain",
    "ei ei seil teil bein stein klein",
    "au maus haus baum laut blau pause",
    "ee see tee schnee meer beet leer",
    "eu heu neu leute freund neun feuer",

    "ie biene lied spiel tief brief fliege",
    "ss wasser kissen tasse schloss essen muss",
    "an anfang anruf ansage ansehen anker ankern",
    "ab abend abfahrt abweg abschied abflug abbau",
    "er schneller weiter kleiner heller leiser lehrer",

    "der oder jeder feder kinder wieder leider",
    "ung zeitung leitung heizung ordnung rechnung achtung",
    "sch schuh fisch schaf tisch schule schiff",
    "est fest nest west rest test gestern",
    "and hand band land sand wand rand",

    "ind wind kind blind rind finde lind",
    "cht acht licht nacht macht recht sicht",
    "ent ente enten rente cent event talent",
    "ehr mehr sehr lehrer kehren ehre wehr",
    "ort wort ort dort sofort sport torten",

    "ahl zahl wahl strahl mahl fahle stahl",
    "ate vater pate raten daten bratensoße kater",
    "tet wartet arbeitet startet rettet leitet kostet",
    "ein fein bein rein stein mein klein",
    "ame name dame amen samen namen seltsame",

    "tor tor motor faktor doktor autor traktor",
    "ine eine leine meine deine kleine steine",
    "abe habe gabe rabe gabel abend wabe",
    "und hund mund rund gesund stunde grund",
    "age tage frage lage sagen wagen tragen",

    "vor vor vorne vorbild vorhang vorlesen vorfahrt",
    "aus aus haus raus ausflug ausgang auswahl",
    "mit mit mitte mittag mitglied mitmachen mitgehen",
    "lich freundlich fröhlich ehrlich glücklich endlich deutlich",
    "voll voll wertvoll sinnvoll liebevoll randvoll humorvoll",

    "ohn sohn wohnen lohn ohne bohne mohn",
    "ill still will brille grille wille pille",
    "son sonne person saison besonders sonntag sonst",
    "ink wink link trinken sinken pink winken",
    "rei reise reis reiten frei drei reif",

    "eer meer leer beere heer teer speer",
    "ast ast last gast fast kasten mast",
    "du du dunst dunkel dusche durch duft",
    "utt mutter butter futter schutt kaputt butterbrot",
    "eit zeit weit heiter seite arbeit bereit",
  ],
}

export function wordLine(id, layout, round = 0) {
  const [, set, visit] = id.split("-").map(Number)
  const bank = families[layout === "QWERTZ (DE)" ? "de" : "en"]
  const words = bank.slice(set * 5, set * 5 + 5).map(row => {
    const [target, ...choices] = row.split(" ")
    return { target, word: choices[(visit + round) % choices.length] }
  })
  shuffle(words, set * 101 + visit * 31 + round * 109)
  return words
}

// Each return practises the two directions separately. On the first
// three rows adapt by physical location, as in the early reach lessons.
function turnLine(id, layout, round) {
  const [, set, visit] = id.split("-")
  const de = layout === "QWERTZ (DE)"
  const sets = [
    "fj dk sl a; gh", "ru ei wo qy pt", "vm c, x. z/ bn",
    "FJ DK SL A: GH", "TY RU EI WO QP", "VM C? ZN XB",
    "47 38 29 10 56",
    de ? "$/ §( \") != %&" : "$& #* @( !) %^",
    de ? "+* #' -= _/" : "~` '\" -= _+",
    de ? "() !? /: ;," : "[] {} \\| <>",
    "tx bw y. nom",
  ]
  const seed = Number(visit) + round
  const order = pairs => {
    const groups = pairs.flatMap((pair, i) => (seed + i) % 2 ? pair.reverse() : pair)
    if (seed % 3) shuffle(groups, 31 * seed + Number(set))
    return groups.join(" ")
  }
  if (set === "11") return order([["tce", "rce"], ["y,u", "i,u"], ["y, u", "i, u"]])
  let text = sets[set]
  if (Number(set) < 3) text = text.replace(/[^ ]/g, key =>
    layouts[layout].join("")[layouts.QWERTY.join("").indexOf(key)])
  return order(text.split(" ").map(pair => [pair, [...pair].reverse().join("")]))
}

// The same word bank supplies examples for an assigned pair when a match exists.
const english = {
  updown: "deed needed decide cedar indeed",
  stretch: "echo exceed receive piece sector",
  inside: "gift craft draft effort trigger",
  outside: "plaza lazy azure pizza poppy",
  jumps: "hijack enjoy object adjust subject",
  quartz: "quartz quiz squeeze zigzag quizzical",
  extra: "extra axis oxygen taxi boxcar pixel sixth",
  clusters: "awkward rhythm twelfth glimpse strength",
  mirror: "stop past pots tops spot post",
  double: "bookkeeper coffee balloon jazz puzzle",
  triple: "committee address success mississippi",
  border: "wax paper jazz club quick fox jumps",
}
const vocabulary = {
  QWERTY: english,
  Dvorak: { ...english,
    updown: "puppy pupil upper pure upset",
    stretch: "curve nerve serve harvest carve",
    inside: "duty myth high night mighty",
    outside: "learn turn curls bells hills",
  },
  "QWERTZ (DE)": {
    updown: "erde rede ende feder wieder",
    stretch: "ecke becher decke wecker pech",
    inside: "zug gut mut uhr früher zurück",
    outside: "öl kühl tür größe grüße fuß",
    jumps: "objekt projekt jetzt injektion jacke",
    quartz: "quarz quelle quer quiz zickzack",
    extra: "axt text taxi reflex praxis sechs",
    clusters: "herbst pflicht zwetschge strumpf schräg",
    mirror: "rot tor ort rat tat trat",
    double: "kaffee schiff kissen zimmer wasser",
    triple: "brennnessel schifffahrt betttuch",
    border: "sechs züge quer über den platz",
  },
}

// Look up intact words before using a bare movement. Keep sentences together
// when a completed attempt rotates the order for the next run.
const stories = {
  en: [
    "the thin cat hid in the theatre while three mice took the best seats in the house", "three mice thought they bought the moon",
    "the judge gave the juggler ten points for the jump and two for landing in the juice", "just one juggler caught the last plum",
    "a penguin in pink slippers tipped over", "a pirate hid a map in a pie",
    "a quiet duck in a suit queued for soup", "a sleepy fox sneezed and woke the village",
    "the moon booked a room at noon", "a red yak rides a bike to work",
    "a zebra zipped up a fuzzy jacket", "five frogs found a hat full of figs",
    "an owl drew a tiny crowd", "a little robot wrote a letter in butter",
    "a monkey stole my pen and signed the bill", "the dog ate my socks again",
    "a chef flipped a flat fish into a dish", "two snails ran a very slow race",
    "a wizard fixed my watch with a wish", "a brave bear baked a square cake",
  ],
  de: [
    "drei freche fische fliegen zum markt", "ein kleiner affe tippt eine ganze nacht",
    "der junge jongleur jubelt laut", "der koffer hüpft aus dem zug",
    "eine müde katze tanzt im regen", "fünf flinke füchse finden einen hut",
    "ein igel fährt mit dem rad ans meer", "zwei mäuse teilen einen käse",
    "der hund liest die zeitung", "ein frosch bestellt eine große pizza",
    "eine kleine ente sucht ihre brille", "der bär backt zwölf süße kekse",
  ],
}

// Only authored words can join a later code. Each bank keeps the exact
// direction in both words. A weak signal buys a second look, never a popup.
const wordChecks = {
  en: {
    bw: ["subway", "cobweb"], tc: ["watch", "catch"], xt: ["next", "extra"],
    av: ["have", "save"], cu: ["cup", "cut"], ug: ["mug", "bug"],
    qu: ["quiet", "queen"], th: ["thin", "path"], er: ["her", "fern"],
  },
  de: {
    bw: ["abweg", "abwarten"], tc: ["match", "ketchup"], xt: ["text", "axt"],
    av: ["brav", "klavier"], cu: ["curry", "circus"], ug: ["zug", "flug"],
    qu: ["quer", "quelle"], th: ["thema", "theater"], er: ["berg", "meer"],
  },
}

function practiceLine(pairs, props, id, layout, source, round, nearby) {
  const clean = text => {
    const line = text?.trim().replace(/ +/g, " ")
    if (source === layout && line && [...line].every(c => c === " " || boards[layout].byLetter.has(c))) return line
  }
  const custom = clean(round % 2 ? props.practiceRetry : props.practiceText)
  if (custom) return custom
  const focus = pairs[0]
  const back = focus[1] + focus[0]
  const targets = [...new Set([focus, back, ...pairs.slice(1)])]
  const stage = ["pulse", "turn", "link", "mix", "final"].indexOf(id)
  const example = clean(props.example)
  const passage = example?.includes(focus) ? example : undefined
  const lines = layout === "QWERTZ (DE)" ? stories.de : stories.en
  const extra = layout === "QWERTZ (DE)"
    ? "paar saal haar aal licht nicht nach machen schnee spiel haus tür abend frei freuen reise reiten lernen lesen worte wort zeit schön gute immer junge juni juli jeder bald lachen hallo liebe laufen herz sitzen schuhe teller sommer wasser"
    : "aardvark bazaar mahjong banjo juice judo jungle light right night flight sight bright eight tight thought bought walk talk watch catch first second back hand sand work word fish feet reach each hide hill heart home jump june july just jug jungle jelly giant story happy open apple pear bread cream green clean dream stop step star stand fast kite kind king kid kick ski skin skip slip ship drip grip trip tip top pot path warm turn learn rain small tall ball fall smooth room ear bear read tree seed free red here near there air then those why very ever key keep book left right start quick jump over lazy brown dog end ask task desk safe sad dad add lad salad glass flag flash fresh friend gift lift river rock road ride write grin milk silk lamp laugh paper pepper letter little orange sun blue morning today again often after quiet queen quiz"
  const checks = wordChecks[layout === "QWERTZ (DE)" ? "de" : "en"]
  const words = [...new Set([passage, ...lines, extra, ...Object.values(checks).flat(), ...Object.values(vocabulary[layout])].filter(Boolean).join(" ").split(" "))]
    .filter(word => word.length >= 3 && word.length <= 9)
  const matches = new Map()
  function word(pair, index) {
    if (!matches.has(pair)) {
      const found = words.filter(w => w.includes(pair))
      if (!found.length && pair !== pair.toLowerCase()) {
        for (const w of words) {
          const capitalized = pair === pair.toUpperCase() ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)
          if (capitalized.includes(pair)) found.push(capitalized)
        }
      }
      matches.set(pair, found)
    }
    const pool = matches.get(pair)
    return pool.length ? pool[index % pool.length] : pair
  }

  const goal = [30, 45, 60, 76, 98][stage]
  const groups = []
  let length = -1
  const add = text => { groups.push(text); length += text.length + 1 }
  const usesKeys = text => [...focus.toLowerCase()].every(key => text.includes(key))
  const ending = id === "final" && (passage ?? lines.find(line => line.includes(focus)) ?? lines.find(usesKeys))
  const anchors = words.filter(w => usesKeys(w) || w.startsWith(focus[0].toLowerCase()) || w.startsWith(focus[1].toLowerCase()))
  // The return gets its own trial even when no word contains it. A nearby
  // movement only joins if the saved observations support it.
  add(word(focus, stage))
  if (stage < 2 && back !== focus && !groups[0].includes(back)) add(word(back, stage))
  if (nearby && (id === "turn" || id === "mix")) add(word(nearby, stage))
  if (props.pattern === "flow" && id === "mix" && passage?.length <= 32) add(passage)
  const limit = goal - (ending ? ending.length + 1 : 0)
  for (let i = 0; length < limit; i++) {
    const pair = targets[(i + stage + 2) % targets.length]
    let candidate = word(pair, stage + 1 + Math.floor(i / targets.length))
    if (candidate === pair && stage >= 2 && i % 3 !== 2) candidate = word(focus, i)
    if (candidate === groups.at(-1) || (candidate.length === 2 && i % 3 !== 2) ||
        (anchors.length && groups.slice(-3).includes(candidate) && i % 2)) {
      const anchor = anchors.length && anchors[(stage + i) % anchors.length]
      candidate = anchor && anchor !== groups.at(-1) ? anchor : pair + pair[0]
    }
    add(candidate)
  }
  if (ending) add(ending)
  if (groups.every(group => group === groups[0])) groups.push(focus, focus + focus[0])
  if (round) {
    const options = [...new Set(groups)]
    const lead = options[round % options.length]
    groups.splice(groups.indexOf(lead), 1)
    let seed = round
    for (const char of props.assignmentId + id) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0
    shuffle(groups, seed)
    groups.unshift(lead)
  }
  return groups.join(" ")
}

export function exercise(props, id, layout, round = 0) {
  // Keep the sentence intact on retries. Its own spelling takes precedence over positional drills.
  if (id === "readout" || id === "shortForms") {
    const variants = (props[id + (layout === "QWERTZ (DE)" ? "De" : layout)] ?? props[id]).split("|")
    return variants[round % variants.length]
  }
  if (id.startsWith("turn-")) return turnLine(id, layout, round)
  if (id.startsWith("code-")) return codeLine(id, round)
  if (id.startsWith("words-")) return wordLine(id, layout, round).map(row => row.word).join(" ")
  if (props.drill === "vocabulary" && vocabulary[layout][id]) return vocabulary[layout][id]
  if (props.drill === "edges") return pairDrill(props.alphabet, id, round)
  if (props.drill === "practice") {
    const source = Object.keys(layouts).find(name => props.context.startsWith(name.split(" ")[0] + "."))
    const key = label => {
      const match = [...boards[source].byLetter.keys()].find(letter => movement(letter, source).key === label)
      if (!match) return ""
      const from = boards[source].byLetter.get(match)
      // German uses dead keys here. Fall back to the neighbouring printable reach.
      const board = boards[layout]
      const to = board.byCode.get(from.code) ?? board.byCode.get(from.code === "Backquote" ? "Digit1" : "Minus")
      return match === from.upper ? to.upper : to.base
    }
    const pairs = props.skills.split(",").map(skill => skill.split("-").map(key).join("")).filter(pair => pair.length === 2)
    if (!pairs.length) throw new Error("Missing practice pair")
    const nearby = props.related?.split("-").map(key).join("")
    return practiceLine(pairs, props, id, layout, source, round, nearby?.length === 2 ? nearby : undefined)
  }
  if (props.drill === "text" || props.drill === "vocabulary") {
    const suffix = layout === "QWERTZ (DE)" ? "De" : layout
    return props[id + suffix] ?? props[id]
  }
  if (props.drill === "finger") {
    const [top, home, bottom] = layouts[layout]
    const i = Number(props.column)
    const pattern = {
      pulse: "h hh h hhh hh h hh hhh",
      upper: "huh hhuh uhh huhu uh",
      high: "hu hu huh huh hu huh huh",
      home: "uh uh uh huh uh huh uh",
      lower: "hdh hhdh dhh hdhd dh",
      low: "hd hd hdh hdh hd hdh hdh",
      land: "dh dh dh hdh dh hdh dh",
      recall: "huh hdh huh hdh hdh huh",
      inside: "hch hth hbh tcb cbt hch",
      centre: "hch hch hch hch hch",
      across: "hth hth hth hth hth",
      bottom: "hbh hbh hbh hbh hbh",
      reverse: "uhd dhu hud dhuh uhdh",
      settle: "hdh huh hh huh hdh hh",
    }[id]
    const side = i === 3 ? 4 : 5
    const keys = { h: home[i], u: top[i], d: bottom[i], c: home[side], t: top[side], b: bottom[side] }
    if (id === "settle" && (i === 3 || i === 6)) {
      const neighbour = home[i === 3 ? 2 : 7]
      return "huh hn nh hh huh nh hn hh".replace(/[hun]/g, key => key === "n" ? neighbour : keys[key])
    }
    return pattern.replace(/[hudctb]/g, key => keys[key])
  }
  return props[id].replace(/[^ ]/g, key => layouts[layout].join("")[layouts.QWERTY.join("").indexOf(key)])
}

function element(tag, classes, text = "") {
  const node = document.createElement(tag)
  node.className = classes
  node.textContent = text
  return node
}

function backspaceIcon() {
  const ns = "http://www.w3.org/2000/svg"
  const icon = document.createElementNS(ns, "svg")
  icon.setAttribute("class", "inline-block size-[1em] align-middle")
  icon.setAttribute("viewBox", "0 0 24 24")
  icon.setAttribute("aria-hidden", "true")
  const path = document.createElementNS(ns, "path")
  path.setAttribute("fill", "none")
  path.setAttribute("stroke", "currentColor")
  path.setAttribute("stroke-width", "1.5")
  path.setAttribute("stroke-linecap", "round")
  path.setAttribute("stroke-linejoin", "round")
  path.setAttribute("d", "m3.86 10.64l3.28-4.03Q8.25 5.25 10 5.25h9.5q1.75 0 1.75 1.75v10q0 1.75-1.75 1.75H10q-1.75 0-2.86-1.36l-3.28-4.03q-1.11-1.36 0-2.72m8.39-1.14l5 5m0-5l-5 5")
  icon.append(path)
  return icon
}

// A completed pass unlocks a new order. Keep the line length for the pace
// dots, and let track() measure each direction exactly as it was presented.
function remix(line, props, id, round, layout) {
  if (!round || id === "readout" || id === "shortForms" || props.selfCheck === true || props.drill === "practice" || /^(code|words|turn)-/.test(id)) return line
  const groups = line.split(" ")
  const [first] = groups
  const physical = props.drill === "positions" || props.drill === "finger"
  const same = groups.every(group => group === first)
  if (same) {
    if (groups.length < 4) return line
    const [a, b, c] = first
    const targets = layout === "QWERTZ (DE)" ? props.wordPairsDe ?? props.wordPairs : props.wordPairs
    const pair = c && targets?.split(" ").find(link => first.includes(link))
    if (pair) {
      // Three words plus spaces occupy the same slots as length + 1 pairs.
      const reverse = pair[1] + pair[0]
      groups.splice(-3, 3, ...Array.from({ length: first.length + 1 }, (_, i) => i % 2 ? reverse : pair))
    } else if (a === b && !c) {
      // Doubles have no reverse. Trade a tap between groups instead.
      for (let i = 0; i + 2 < groups.length; i += 3) {
        groups[i] = a
        groups[i + 1] = a.repeat(3)
      }
    } else {
      // Only reverse isolated key pairs or physical reaches. A word,
      // expression or price must remain readable in its original form.
      if (!physical && !/^(?:[a-zäöüß;]{2}|[A-Z]{2}|\d{2,5}|[A-Z][a-z])$/.test(first) &&
          id !== "centreLeft" && id !== "centreRight") return line
      const reverse = a === c && first.length === 3 ? b + a + b : [...first].reverse().join("")
      if (first === reverse) return line
      groups.fill(reverse, Math.ceil(groups.length / 2))
    }
  } else if (props.drill === "vocabulary" && id === "border") {
    return line
  } else if (props.drill === "text" && !props.shuffle?.split(" ").includes(id) &&
      !/^[abc](Pair|Word|Echo|Return)$/.test(id) && !groups.every(group => group.length === 2)) {
    return line
  }

  // Change the lead on each pass. Seed the remaining shuffle by completion
  // count so a restart, layout round trip or reload keeps the current line.
  const choices = [...new Set(groups)]
  const lead = choices[round % choices.length]
  // Equal practice in both directions without long runs or simple cycles.
  if ([6, 8].includes(groups.length) && choices.length === 2 && groups.filter(group => group === lead).length === groups.length / 2) {
    const orders = groups.length === 6
      ? ["001011", "001101", "010011", "011001", "011010", "010110"]
      : ["00101101", "01100101", "01001101", "01101001", "01011001", "00110101"]
    const phase = same ? 0 : groups[1] === first ? 1 : 2
    const offset = first.charCodeAt(0) + first.charCodeAt(first.length - 1) + phase
    const order = orders[(offset + round) % orders.length]
    return [...order].map(index => choices[Number(index) ^ (round % 2)]).join(" ")
  }
  groups.splice(groups.indexOf(lead), 1)
  let seed = round
  for (const char of id + line) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  shuffle(groups, seed)
  return [lead, ...groups].join(" ")
}

function shuffle(groups, seed) {
  for (let i = groups.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const j = Math.floor(seed / 4294967296 * (i + 1))
    const value = groups[i]
    groups[i] = groups[j]
    groups[j] = value
  }
}

// A zone is the conventional assignment, not an observation of the hand.
export function movement(letter, layout) {
  const physical = boards[layout].byLetter.get(letter)
  const lower = physical?.base ?? letter
  const special = { " ": "Space", "⇥": "Tab", "↵": "Enter", ";": "Semicolon", "'": "Quote", ",": "Comma",
    ".": "Period", "/": "Slash", "-": "Dash", "ö": "Oe", "ä": "Ae", "ü": "Ue", "ß": "Eszett",
    "`": "Backquote", "[": "BracketLeft", "]": "BracketRight", "\\": "Backslash", "=": "Equal", "#": "Hash", "+": "Plus" }
  const row = physical?.row ?? 4
  return {
    key: (letter === lower ? "" : "Shift") + (special[lower] ?? lower.toUpperCase()),
    zone: finger(lower, layout).replace(/ (.)/, (_, initial) => initial.toUpperCase()),
    row: ["Upper", "Home", "Lower", "Number", "Space"][row],
  }
}

// Only classify keys on the selected board. Never send input strings or
// infer a cognitive cause from distance. Use the same stagger as the index.
function slip(letter, expected, layout) {
  const board = boards[layout].byLetter
  const actual = board.get(letter), target = board.get(expected)
  const key = actual || letter === " " ? movement(letter, layout).key : "Other"
  if (!actual || !target) return { key, kind: key === "Other" ? "unknown" : "space" }
  if (actual === target) return { key, kind: "shift" }
  const x = k => k.column + [0.5, 0.75, 1.25, 0][k.row]
  const y = k => k.row === 3 ? -1 : k.row
  const dx = x(actual) - x(target), dy = y(actual) - y(target)
  const proximity = Math.round(100 * Math.exp(-(dx * dx + dy * dy) / 2))
  return { key, kind: Math.abs(dx) <= 1 && Math.abs(dy) <= 1 ? "near" : "far", proximity }
}

export default function mount({ root, props, challenge, preferences, save, observe, report, ready, setFigure, setModifier, openSettings, keyboard: bindKeyboard }) {
  const lesson = preferences.lesson
  const records = preferences.challenge ?? {}
  const id = challenge.id
  const layout = Object.hasOwn(layouts, preferences.course.layout) ? preferences.course.layout : "QWERTY"
  const noGuide = props.modifiers?.noGuide === true
  const rollover = props.modifiers?.rollover === true
  const guide = !noGuide
  const pace = preferences.course.pace !== false
  const course = preferences.course
  let wordCheck = course.wordCheck ?? "off"
  const bank = () => wordChecks[layout === "QWERTZ (DE)" ? "de" : "en"]
  let pending = course.checkMode === wordCheck && course.layout === layout ? course.checkPair : undefined
  let wait = pending ? course.checkWait : 0
  let visit = pending ? course.checkVisit : 0
  const saveSettings = () => save("course", { layout, pace, wordCheck, checkMode: wordCheck,
    checkPair: pending || "", checkWait: wait, checkVisit: visit })
  let extraWord, codeLength
  const letterCode = /^code-[0-3]/.test(id)
  function scheduleWord() {
    if (rollover || wordCheck === "off" || round || !guide ||
        props.drill === "practice" || props.drill === "edges") return
    if (extraWord) {
      // Revisit once with a different neighbour before retiring the request.
      if (visit === 1) {
        pending = undefined
        if (wordCheck !== "auto") wordCheck = "off"
      } else visit++
      wait = 2
    } else if (pending) {
      if (wait <= 0) return
      wait--
    } else {
      if (wordCheck === "auto") {
        if (!letterCode) return
        const times = edges.filter(e => e && !e.miss && e.ms > 0 && e.ms <= 2000 &&
          !e.skill.includes("Space")).map(e => e.ms).sort((a, b) => a - b)
        const median = times[Math.floor(times.length / 2)]
        const candidates = edges.filter(e => e && e.context === practiceContext() && e.ms <= 2000 &&
          (e.miss || (times.length >= 8 && e.ms > median + Math.max(80, median * 0.4))) &&
          Object.hasOwn(bank(), e.skill.replace("-", "").toLowerCase()))
        candidates.sort((a, b) => Number(b.miss) - Number(a.miss) || b.ms - a.ms)
        if (!candidates.length) return
        pending = candidates[0].skill.replace("-", "").toLowerCase()
      } else if (Object.hasOwn(bank(), wordCheck)) pending = wordCheck
      else return
      wait = 2
      visit = 0
    }
    saveSettings()
  }
  let prompt, index, misses, started, duration, previous, animation, round, paused
  let moves, replay, replayStep, edges, baselines, selectedEdge
  let errors, corrected, erasedAt
  const roundKey = () => "mix." + Object.keys(layouts).indexOf(layout) + "." + id
  const keys = new Map()
  const held = new Map()
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
  let liftTimer, liftAfter = 0
  let lastStroke, batch, flushTimer, firstPress, lastPress, activeMs
  const trail = []
  const wordEnds = new Map()
  const guideMode = () => guide ? "guided" : "independent"
  const practiceContext = () => layout.split(" ")[0] + (rollover ? ".rollover." : ".") + guideMode()
  // Intentional overlap has its own context. Never use a prompted technique
  // as evidence about how this learner spontaneously types ordinary words.
  let pendingRoll, rollRetries, rollHint
  const holds = new Set()
  const rolls = new Set()
  // Shift changes the character, but A and a still share one physical switch.
  const repeatsKey = at => at > 0 && prompt[at] !== " " &&
    boards[layout].byLetter.get(prompt[at - 1])?.code === boards[layout].byLetter.get(prompt[at])?.code
  const insideRoll = () => holds.has(index - 1)
  const retryingRoll = () => {
    const fault = edges[index]?.fault
    return fault && fault.fixed < fault.count
  }
  const keyName = at => prompt[at] === " " ? "Space" : prompt[at].toUpperCase()
  function rollCue() {
    if (rollHint) return rollHint
    if (!guide) return "Type to start"
    if (pendingRoll) return "Lift " + keyName(index - 1) + " · hold " + keyName(index)
    if (lastStroke?.held && repeatsKey(index)) return "Lift " + keyName(index - 1) + " · tap again"
    if (insideRoll()) return "Keep " + keyName(index - 1) + " down · press " + keyName(index)
    if (lastStroke?.held && prompt[index - 1] !== " " && prompt[index] !== " ") return "Lift " + keyName(index - 1) + " · move to " + keyName(index)
    if (lastStroke?.held) return "Roll into " + keyName(index) + " or pause"
    if (prompt[index] === " ") return "Press Space"
    if (index === prompt.length - 1) return "Tap " + keyName(index) + " to finish"
    if (!holds.has(index)) return "Tap " + keyName(index)
    return "Hold " + keyName(index) + " and press " + keyName(index + 1)
  }
  function rewindRoll(stamp, hint) {
    if (hint) rollRetries++
    pendingRoll = undefined
    // Keep the replay's one-position steps, without inventing Backspace samples.
    while (index && prompt[index - 1] !== " ") {
      rolls.delete(index - 1)
      move(index - 1, stamp)
    }
    rollHint = hint ? "Retry " + prompt.slice(index).split(" ")[0] + " · " + hint : ""
    lastStroke = undefined
    trail.length = 0
  }
  // The new letter is provisional until the older key comes up. Keep the
  // original keydown timestamp for speed, overlap and the pace replay.
  function settleRoll(code, stamp) {
    const { first, second, timeStamp } = pendingRoll
    pendingRoll = undefined
    const ordered = code === first && held.has(second)
    // Optional overlaps through Space or on a same-finger reach keep their
    // usual timings without counting toward the required rolls.
    if (insideRoll()) {
      const skill = lastStroke.from.key + "-" + movement(prompt[index], layout).key
      sample(lastStroke.stamp, timeStamp, ["rolls/" + skill], false, ordered)
      if (ordered) rolls.add(index)
    }
    if (!ordered) {
      if (insideRoll()) rewindRoll(stamp, "Lift " + keyName(index - 1) + " first · hold " + keyName(index))
      else rollHint = "Lift " + keyName(index - 1) + " first · retry " + keyName(index)
      paint()
      return
    }
    type(prompt[index], { timeStamp, code: second })
  }
  function rollPress(letter, event) {
    if (pendingRoll) return settleRoll(undefined, event.timeStamp)
    rollHint = ""
    if (held.size - Number(held.has("ShiftLeft")) - Number(held.has("ShiftRight")) > (lastStroke?.held ? 2 : 1)) {
      rollHint = "Release the keys and try again"
    } else if (insideRoll() && retryingRoll() && lastStroke && !lastStroke.held) {
      // Re-holding the anchor after a slip is not another typed character.
      if (letter === prompt[index - 1]) {
        lastStroke = { ...lastStroke, stamp: event.timeStamp, code: event.code, held: true }
      } else rollHint = "Hold " + keyName(index - 1) + " again · retry " + keyName(index)
    } else if ((insideRoll() || lastStroke?.held) && letter === prompt[index]) {
      if (!lastStroke?.held || !held.has(lastStroke.code) || event.code === lastStroke.code) {
        rewindRoll(event.timeStamp, "Hold " + keyName(index - 1) + " until " + keyName(index))
      } else {
        pendingRoll = { first: lastStroke.code, second: event.code, timeStamp: event.timeStamp }
      }
    } else return type(letter, event)
    paint()
  }
  function flush() {
    clearTimeout(flushTimer)
    if (batch) observe?.(batch)
    batch = null
  }
  function clock(stamp) {
    const elapsed = Math.round(stamp - lastPress)
    if (elapsed > 0 && elapsed <= 2000) activeMs += elapsed
    lastPress = stamp
  }
  function sample(start, stamp, skills, miss = false, overlap = false) {
    const context = practiceContext()
    if (batch && batch.context !== context) flush()
    batch ??= { context, samples: [] }
    batch.samples.push({ atMs: Math.round(performance.timeOrigin + stamp),
      elapsedMs: Math.max(0, Math.round(stamp - start)), overlap, miss, skills })
    if (batch.samples.length === 12) flush()
    else {
      clearTimeout(flushTimer)
      flushTimer = setTimeout(flush, 1500)
    }
  }
  function breakTiming() {
    if (rollover && !duration && insideRoll()) rewindRoll(performance.now())
    pendingRoll = undefined
    trail.length = 0
    edges?.forEach(({ fault }) => {
      if (fault && fault.fixed < fault.count) fault.interrupted = true
    })
    lastPress = lastStroke = erasedAt = undefined
    flush()
  }
  // Keep the ordinary adjacent pair history intact. Separate series time
  // a return across Space and the final leg conditional on a third key.
  // Only prior clean, contiguous strokes can supply the approach.
  function sequence(stamp, key, miss) {
    const previous = trail.at(-1)
    if (previous && (stamp <= previous.stamp || stamp - previous.stamp > 2000)) trail.length = 0
    if (key !== "Space") {
      // Only time the designated occurrence, even if a neighbour in
      // this word happens to contain another target.
      const length = wordEnds.get(index)
      if (length && trail.length >= length - 1) {
        const path = trail.slice(1 - length)
        sample(path[0].stamp, stamp, ["chunks/" + path.map(item => item.key).concat(key).join("-")], miss)
      }
      const from = trail.at(-1)?.key === "Space" ? -2 : -1
      const start = trail.at(from)
      if (start) {
        const path = trail.map(entry => entry.key).concat(key)
        const measure = (category, offset) => {
          const label = path.slice(offset - 1).join("-")
          if (label.length <= 48) sample(start.stamp, stamp, [category + "/" + label], miss)
        }
        if (from === -2) measure("bridges", from)
        const before = from - (trail.at(from - 1)?.key === "Space" ? 2 : 1)
        if (trail.at(before)) measure("triples", before)
      }
    }
    if (miss || (key === "Space" && trail.at(-1)?.key === "Space")) trail.length = 0
    else {
      trail.push({ stamp, key })
      if (trail.length > 4) trail.shift()
    }
  }
  function track(stamp, code, letter, miss) {
    const to = movement(prompt[index], layout)
    const context = practiceContext()
    clock(stamp)
    const expectedShift = shiftFor(prompt[index], layout)
    const shift = held.has("ShiftLeft") ? "ShiftLeft" : "ShiftRight"
    const modifier = held.get(shift)
    if (expectedShift && modifier && held.has("ShiftLeft") !== held.has("ShiftRight")) {
      const field = shift === expectedShift ? "oppositeShift" : "sameSideShift"
      errors[field] = (errors[field] ?? 0) + 1
      // Only a fresh modifier press has a meaningful interval to the target.
      if (!modifier.used && stamp >= modifier.stamp) sample(modifier.stamp, stamp, ["chords/" + shift + "-" + to.key], miss, true)
    }
    if (modifier) modifier.used = true
    if (erasedAt != null) sample(erasedAt, stamp, ["retype/Backspace-" + to.key], miss)
    const priorFault = edges[index]?.fault
    if (priorFault || erasedAt != null) trail.length = 0
    else sequence(stamp, to.key, miss)
    // Revisiting an already repaired position must not add another repair.
    // A new error there starts its own sequence.
    if (miss && priorFault && priorFault.fixed === priorFault.count) delete edges[index]
    // The following press starts from the actual substitution. It is not
    // evidence of clean travel from the intended key.
    if (lastStroke?.wrong && !miss) {
      sample(lastStroke.stamp, stamp, ["entered/" + lastStroke.key + "-" + to.key], false, lastStroke.held)
    }
    if (lastStroke && !lastStroke.wrong && stamp >= lastStroke.stamp && !edges[index]?.fault) {
      const { from } = lastStroke
      const skill = from.key + "-" + to.key
      edges[index] = { skill, ms: Math.round(stamp - lastStroke.stamp), miss, context }
      sample(lastStroke.stamp, stamp, ["keys/" + skill, "zones/" + from.zone + "-" + to.zone,
        "rows/" + from.row + "-" + to.row, ...(from.key !== "Space" && to.key !== "Space" ? ["pairs/" + skill] : [])], miss, lastStroke.held)
      if (id.startsWith("code-") && from.key !== "Space" && to.key !== "Space") {
        if (index < codeLength && !round) sample(lastStroke.stamp, stamp, ["checks/" + skill], miss, lastStroke.held)
        if (index > codeLength) sample(lastStroke.stamp, stamp, ["rechecks/" + skill], miss, lastStroke.held)
      }
      if (id.startsWith("turn-") && !id.startsWith("turn-11-") && !round && from.key !== "Space" && to.key !== "Space") {
        sample(lastStroke.stamp, stamp, ["turns/" + skill], miss, lastStroke.held)
      }
    }
    // Keep the first miss even when the learner erases it. A repair never
    // supplies a second, artificially quick baseline for the same target.
    if (miss) {
      const source = lastStroke?.from.key ?? (erasedAt == null ? "Start" : "Backspace")
      const edge = edges[index] ??= { skill: source + "-" + to.key, context, miss: true }
      const fault = edge.fault ??= { first: stamp, count: 0, erased: 0, fixed: 0 }
      const info = slip(letter, prompt[index], layout)
      fault.count++
      fault.last = stamp
      fault.actual = info.key
      fault.kind = info.kind
      fault.proximity = info.proximity
      fault.letter = info.key === "Other" ? "?" : letter
      const variant = edge.skill + "." + info.key + "." + info.kind + (info.proximity == null ? "" : "." + info.proximity)
      // Separate target-to-substitution and source-to-substitution records
      // retain exact key IDs even for long shifted punctuation names.
      const labels = ["substitute/" + to.key + "-" + info.key,
        "entered/" + (lastStroke?.key ?? source) + "-" + info.key,
        "pairs.variants/" + (variant.length <= 48 ? variant : edge.skill + "." + info.kind)]
      sample(lastStroke?.stamp ?? erasedAt ?? stamp, stamp, labels, true, lastStroke?.held ?? false)
    } else if (priorFault && priorFault.fixed < priorFault.count) {
      const { fault, skill } = edges[index]
      corrected += fault.erased - fault.fixed
      fault.fixed = fault.erased
      if (!fault.interrupted) {
        fault.recovery = Math.round(stamp - fault.first)
        if (fault.erasedAt != null) fault.retype = Math.round(stamp - fault.erasedAt)
        if (edges[index].ms != null) sample(fault.first - edges[index].ms, stamp, ["pairs.recovery/" + skill])
        sample(fault.first, stamp, ["repair/" + skill])
      }
    }
    erasedAt = undefined
    lastStroke = { stamp, from: to, key: miss ? edges[index].fault.actual : to.key, wrong: miss, code, held: Boolean(code) }
  }
  function erase(stamp) {
    if (rollover) {
      if (insideRoll()) rewindRoll(stamp)
      pendingRoll = undefined
      paint()
      return
    }
    if (!index) return
    trail.length = 0
    clock(stamp)
    move(index - 1, stamp)
    const fault = edges[index]?.fault
    const previousPress = lastStroke?.stamp ?? erasedAt
    const previousKey = lastStroke?.key ?? "Backspace"
    if (previousPress != null) {
      sample(previousPress, stamp, ["backspace/" + previousKey + "-Backspace"])
    }
    if (fault && fault.erased < fault.count) {
      fadeSlip(glyphs[index], fault)
      fault.erased = fault.count
      fault.erasedAt = stamp
      if (!fault.interrupted) fault.erase = Math.round(stamp - fault.last)
    }
    lastStroke = null
    erasedAt = stamp
    paint()
  }
  const glyphs = []
  const wrap = element("div", "relative isolate flex h-dvh flex-col justify-center py-6 text-center text-(--text)")
  const practice = element("div", "relative z-0 flex min-h-0 w-full flex-col items-center gap-[1.5dvh] px-2")
  const figureSlot = element("div", "mb-[clamp(1rem,5.75dvh,2rem)] h-[clamp(2rem,13dvh,4.5rem)] shrink-0")
  const cue = element("p", "text-sm text-(--muted)" + (guide ? "" : " absolute top-full mt-[1.5dvh]"), "Type to start")
  if (rollover) cue.setAttribute("aria-live", "polite")
  const target = element("div", "relative flex min-h-0 max-w-2xl flex-col cursor-text")
  const fading = element("div", "pointer-events-none absolute inset-0 z-10")
  fading.setAttribute("aria-hidden", "true")
  const line = element("div", "group pointer-events-none relative box-content -mt-[0.625em] pt-[0.5em] max-w-[calc(100vw-1rem)] overflow-clip [overflow-clip-margin:4px] data-moving:mask-y-from-80% font-mono text-[clamp(1rem,min(5vw,8dvh),2rem)] leading-none tracking-wide")
  line.setAttribute("aria-hidden", "true")
  const promptStrip = element("div", "relative")
  const rollMarker = rollover && element("span", "absolute top-0 left-0 w-[1ch] h-[1.125em] -translate-1/2 rounded-[0.125em] bg-(--brand) opacity-0 motion-safe:transition-opacity motion-safe:data-glide:transition-[opacity,transform] motion-safe:duration-75 ease-out")
  if (rollMarker) promptStrip.append(rollMarker)
  const words = element("div", "")
  promptStrip.append(words, fading)
  line.append(promptStrip)
  const input = element("input", "absolute inset-0 h-full w-full cursor-text opacity-0")
  // Rollover uses physical key events and doesn't need macOS text composition on hold.
  input.readOnly = rollover
  input.autocomplete = "off"
  input.autocapitalize = "none"
  input.spellcheck = false
  const keyboard = element("div", "relative mx-auto flex min-h-0 w-full max-w-[min(36rem,120dvh)] flex-col gap-[1.5dvh] font-mono text-[clamp(0.75rem,4.5dvh,1.125rem)]")
  keyboard.setAttribute("aria-hidden", "true")
  const refocus = Button("Click to focus", () => input.focus())
  refocus.className = "absolute inset-0 z-10 flex cursor-text items-end justify-center pb-1 text-xs font-medium text-white"
  const result = element("div", "flex min-h-0 flex-col gap-[3dvh] max-[26rem]:gap-[1.5dvh]")
  result.setAttribute("role", "status")
  const hints = element("div", "pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 px-1 py-0.5 text-xs text-(--muted)")
  const keycap = keys => element("kbd", "rounded bg-(--hover) px-1.5 py-0.5 font-mono text-(--text)", keys)
  const repeat = element("span", "flex items-center gap-1")
  repeat.append(keycap("R"), "Repeat")
  const next = element("span", "ml-auto flex max-w-[calc(50%-3.5rem)] flex-wrap items-center justify-end gap-1")
  hints.append(repeat, next)
  const controls = element("div", "pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 max-[23rem]:gap-0 text-(--muted)")
  const shortcutStyle = "pointer-events-auto flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-xs max-[23rem]:gap-0.5 max-[23rem]:px-0 max-[23rem]:text-[0.625rem] hover:text-(--text) focus-visible:outline-(--brand)"
  function shortcut(name, keys, onClick) {
    const button = Button("", onClick)
    button.className = shortcutStyle
    const key = keycap(keys)
    if (name === "settings") button.append(name, key)
    else button.append(key, name)
    return button
  }
  const restartButton = shortcut("restart", "tab + enter", () => retry())
  const closed = Boolean(props.finished)
  const showSettings = () => openSettings("Keyboard")
  const settings = shortcut("settings", "esc", showSettings)
  settings.setAttribute("aria-keyshortcuts", "Escape Control+Shift+P")
  controls.append(restartButton)
  function toggleGuide() {
    setModifier?.("noGuide", !noGuide)
  }
  controls.append(settings)
  target.append(line, result, input)
  practice.append(figureSlot, target, cue, keyboard)
  wrap.append(controls, practice, hints, refocus)
  root.append(wrap)
  wrap.addEventListener("click", event => {
    if (!event.target.closest("button")) input.focus()
  })

  const isAccurate = () => misses === corrected
  const paceKey = () => layout + (rollover ? ".roll" : "") + (noGuide ? ".blind" : "") + (extraWord ? "." + extraWord : "")
  function readReplay() {
    try {
      // Each token is one cursor move. Negative intervals mean Backspace.
      let stamp = 0, position = 0
      const positions = (records[paceKey()] || "").split(".").map(token => {
        position += token.startsWith("-") ? -1 : 1
        stamp += Math.abs(parseInt(token, 36))
        return [stamp, position]
      })
      if (stamp > 0 && position > 0 && positions.every(([ms, at]) =>
        Number.isSafeInteger(ms) && ms >= 0 && ms <= stamp && at >= 0 && at <= position)) {
        // Compare pace across different-length retries. Keep every observed
        // timestamp and Backspace, projecting only the end of a longer line.
        previous = stamp * prompt.length / position
        return positions
      }
    } catch { /* Ignore an unreadable local pace record. */ }
    previous = 0
    return []
  }

  function retry(focus = true) {
    if (started && !duration && activeMs >= 1500 && props.drill !== "practice") {
      flush()
      observe?.({ context: practiceContext(), restart: { since: firstPress, activeMs, misses } })
    }
    restart(focus)
  }

  function restart(focus = true) {
    if (closed) return
    flush()
    trail.length = 0
    lastStroke = null
    releaseAll()
    pendingRoll = undefined
    rollHint = ""
    rollRetries = 0
    rolls.clear()
    index = misses = corrected = started = duration = activeMs = 0
    lastPress = erasedAt = undefined
    round = Number(lesson[roundKey()]) || 0
    prompt = remix(exercise(props, id, layout, round), props, id, round, layout)
    codeLength = prompt.length
    wordEnds.clear()
    if (!round && id.startsWith("words-")) {
      let offset = 0
      for (const { word, target } of wordLine(id, layout)) {
        wordEnds.set(offset + word.indexOf(target) + target.length - 1, target.length)
        offset += word.length + 1
      }
    }
    extraWord = !rollover && letterCode && !round && guide && !wait && pending && wordCheck !== "off" &&
      Object.hasOwn(bank(), pending) ? bank()[pending][visit] : undefined
    if (extraWord) prompt += " " + extraWord
    // Mark the key to hold, using the active layout's conventional fingering.
    holds.clear()
    if (rollover) {
      for (let at = 0; at + 1 < prompt.length; at++) {
        const from = prompt[at], to = prompt[at + 1]
        if (from !== " " && to !== " " && finger(from, layout) !== finger(to, layout)) holds.add(at)
      }
    }
    moves = []
    replayStep = 0
    replay = readReplay()
    paused = null
    errors = {}
    settings.setAttribute("aria-label", "Settings · " + layout)
    ready(false)
    keys.clear()
    keyboard.replaceChildren()
    const board = boards[layout]
    const targets = new Set([...prompt].map(char => board.byLetter.get(char)))
    const shifts = [...prompt].some(char => shiftFor(char, layout))
    const grave = board.byCode.get("Backquote")
    const offsets = shifts ? ["pl-[9%] pr-[18%]", "pl-[11%] pr-[16%]", "", "pl-[7%] pr-[20%]"] :
      ["pr-[7%]", "pl-[3%] pr-[4%]", "pl-[7%]", ""]
    const add = (strip, code, label) => {
      const key = element("span", "", label)
      if (code.startsWith("Shift")) key.setAttribute("aria-label", code === "ShiftLeft" ? "Left Shift" : "Right Shift")
      strip.append(key)
      keys.set(code, key)
      return key
    }
    for (const i of [3, 0, 1, 2]) {
      const row = board.lines[i]
      const backquote = i === 3 && grave && targets.has(grave)
      if (i === 3 && !backquote && !row.some(key => targets.has(key))) continue
      const end = Math.max(10, row.findLastIndex(key => targets.has(key)) + 1)
      const strip = element("div", "flex min-h-0 gap-[1vw] " + (end > 10 ? "" : offsets[i]))
      if (backquote) add(strip, grave.code, grave.base)
      if (i === 0 && prompt.includes("⇥")) add(strip, "Tab", "tab")
      if (i === 2 && shifts) add(strip, "ShiftLeft", "shift")
      for (const { code, base, column } of row.slice(0, end)) {
        const key = add(strip, code, base === "ß" ? base : base.toUpperCase())
        if (i === 1 && (column === 3 || column === 6)) {
          key.append(element("span", "absolute bottom-[12%] h-0.5 w-1/4 rounded-full bg-current opacity-60"))
        }
      }
      if (i === 2 && shifts) add(strip, "ShiftRight", "shift")
      if (i === 1 && prompt.includes("↵")) add(strip, "Enter", "enter")
      keyboard.append(strip)
    }
    const space = element("div", "flex justify-center")
    add(space, "Space", "space")
    keyboard.append(space)
    edges = []
    baselines = null
    selectedEdge = -1
    input.setAttribute("aria-label", "Type " + prompt)
    if (focus) input.focus()
    paint()
    layoutPrompt()
  }

  const wpm = ms => Math.round(prompt.length * 12000 / ms)
  const errorGlyph = letter => letter === " " ? "␣" : letter
  function showEdges() {
    const trace = element("div", "overflow-y-auto text-center font-mono text-[clamp(0.875rem,3.8vw,1.375rem)] leading-tight max-[26rem]:max-h-[24dvh] " +
      (misses > corrected ? "max-h-[40dvh]" : "max-h-[28dvh]"))
    trace.setAttribute("aria-label", "Key transitions")
    const details = element("div", "min-h-5 text-xs text-(--muted) tabular-nums text-balance")
    const context = practiceContext()
    const names = letter => letter === " " ? "Space" : letter
    const cells = []
    function inspect(i) {
      cells[selectedEdge]?.classList.remove("bg-(--hover)")
      selectedEdge = i
      cells[i].classList.add("bg-(--hover)")
      cells[i].scrollIntoView({ block: "nearest" })
      details.textContent = cells[i].title
    }
    let compared = false
    const fastest = new Map()
    edges.forEach((edge, i) => {
      if (edge && !edge.miss && edge.ms > 0 && edge.context === context &&
        edge.ms < (edges[fastest.get(edge.skill)]?.ms ?? Infinity)) fastest.set(edge.skill, i)
    })
    for (const { 0: letters, index: start } of prompt.matchAll(/\S+ */g)) {
      const group = element("span", "inline-flex whitespace-pre" + (misses > corrected ? " pt-[0.85em]" : ""))
      for (const [offset, letter] of [...letters].entries()) {
        const i = start + offset
        const edge = edges[i]
        const cell = element("span", "inline-flex w-[1.25ch] flex-col items-center rounded-sm")
        const missed = edge?.fault && edge.fault.fixed < edge.fault.count
        const glyph = element("span", missed ? "relative text-red-500" : "", edge?.miss ? errorGlyph(letter) : letter)
        if (missed) glyph.append(slipLabel(edge.fault))
        cell.append(glyph)
        let mark = "", ink = "text-(--muted)"
        if (edge) {
          const prior = edge.context === context && baselines?.get(edge.skill)
          const clean = prior ? prior.count - prior.misses : 0
          const before = edge.skill.startsWith("Start-") ? "Start" :
            edge.skill.startsWith("Backspace-") ? "Backspace" : names(prompt[i - 1])
          let label = before + " → " + names(letter) + " · "
          if (edge.miss) {
            const fault = edge.fault
            const fixed = fault.fixed === fault.count
            mark = !fixed ? "×" : rollover ? "↻" : backspaceIcon()
            ink = fixed ? "text-(--muted)" : "text-red-500"
            label += (!fixed ? "Missed" : rollover ? "Retried" : "Corrected") + " · " + names(fault.letter) +
              (fault.count > 1 ? " last of " + fault.count : "") +
              (fault.proximity != null ? " · " + fault.kind + " · proximity " + fault.proximity + "/100" :
                fault.kind === "shift" ? " · Shift" : "")
            if (fault.erase != null && fault.retype != null) label += " → Backspace " + fault.erase + " ms → " + names(letter) + " " + fault.retype + " ms"
            if (fault.recovery != null) {
              label += " · +" + fault.recovery + " ms to recover"
              if (edge.ms != null) label += " · " + (edge.ms + fault.recovery) + " ms total"
            }
            if (clean >= 3) label += " · clean median " + prior.medianMs + " ms"
          } else if (clean < 3) {
            mark = "·"
            label += edge.ms + " ms · " + clean + "/3 prior clean moves"
          } else {
            const delta = prior.medianMs - edge.ms
            const steady = Math.abs(delta) < Math.max(20, prior.medianMs * 0.1)
            const record = fastest.get(edge.skill) === i && edge.ms < prior.bestMs
            const exceptional = clean >= 8 && edge.ms > 0 && delta >= Math.max(40, prior.medianMs * 0.3)
            mark = record ? "↑" : steady ? "–" : delta > 0 ? "↑" : "↓"
            if (record || exceptional) {
              ink = "text-[#e2b714]"
              label += record ? "Personal best · previous " + prior.bestMs + " ms · " : "Exceptional speed · "
            } else if (!steady && delta > 0) ink = "text-emerald-500"
            label += edge.ms + " ms · median " + prior.medianMs + " ms over " + clean + " clean moves"
            compared = true
          }
          cell.title = label
          cell.setAttribute("aria-label", label)
          cell.addEventListener("pointerenter", () => inspect(i))
          cell.addEventListener("click", () => inspect(i))
        }
        const indicator = element("span", "inline-flex h-5 items-center font-sans text-base font-semibold leading-5 " + ink)
        indicator.append(mark || " ")
        cell.append(indicator)
        cells.push(cell)
        group.append(cell)
      }
      trace.append(group)
    }
    result.append(trace, details)
    if (selectedEdge >= 0) inspect(selectedEdge)
    else {
      details.append(compared ? "↑ faster   ↓ slower   – steady   · new" : "Building a baseline")
      if (corrected) details.append("   ", rollover ? "↻" : backspaceIcon(), rollover ? " retried" : " corrected")
      if (misses > corrected) details.append("   × missed")
      details.append("    ← → inspect")
    }
    details.classList.add("whitespace-pre-wrap")
    if (selectedEdge < 0 && edges[prompt.length - 1]?.miss) trace.scrollTop = trace.scrollHeight
  }

  function showResult() {
    const stats = element("div", "flex justify-center gap-[5vw] font-mono tabular-nums")
    const accuracy = score()
    for (const [label, value] of [["wpm", wpm(duration)], ["accuracy", accuracy + "%"], ["time", (duration / 1000).toFixed(1) + "s"], ["misses", misses - corrected], ...(corrected ? [["fixed", corrected]] : [])]) {
      const cell = element("div", "flex flex-col items-center text-xs text-(--muted)")
      cell.setAttribute("aria-label", value + " " + label)
      const tone = label === "wpm" ? "text-(--brand)" : "text-(--text)"
      cell.append(element("strong", "text-[clamp(1.25rem,min(6vw,14dvh),3rem)] font-medium " + tone, value), label)
      stats.append(cell)
    }
    result.replaceChildren()
    if (edges.some(Boolean)) showEdges()
    result.append(stats)
    if (rollover) {
      const retries = rollRetries ? " · " + rollRetries + (rollRetries === 1 ? " group retry" : " group retries") : ""
      if (holds.size || rollRetries) result.append(element("p", "text-sm text-(--muted)", (holds.size ? rolls.size + " of " + holds.size + " ordered rolls" : "No required rolls") + retries))
    }
    if (previous && duration < previous && isAccurate()) {
      const gain = wpm(duration) - wpm(previous)
      result.append(element("p", "text-sm text-(--brand)", gain ? "Personal best · +" + gain + " wpm" : "Personal best"))
    } else if (previous && isAccurate()) {
      const delta = wpm(duration) - wpm(previous)
      result.append(element("p", "text-sm text-(--muted)", "Fastest so far " + wpm(previous) + " wpm · " + (delta > 0 ? "+" : "") + delta + " wpm"))
    }
  }

  const exact = element("span", "absolute -top-1 size-1.5 -translate-x-1/2 rounded-full bg-(--brand)")
  const average = element("span", "absolute -bottom-1 size-1.5 -translate-x-1/2 rounded-full bg-(--muted)")
  exact.title = "Fastest run · keystrokes"
  average.title = "Fastest run · average"
  function placeDot(dot, position) {
    const letter = Math.min(prompt.length - 1, Math.floor(position))
    const glyph = glyphs[letter]
    if (dot.parentNode !== glyph) glyph.append(dot)
    dot.style.left = (position - letter) * 100 + "%"
  }
  function followPace() {
    const elapsed = Math.max(0, performance.now() - started)
    placeDot(average, Math.min(1, elapsed / previous) * prompt.length)
    if (replay.length) {
      while (replayStep < replay.length && replay[replayStep][0] <= elapsed) replayStep++
      const last = replay[replayStep - 1]
      const next = replay[replayStep]
      let position = last?.[1] ?? 0
      if (next && !reducedMotion.matches) {
        // Ease into the recorded press, keeping long pauses still and fast taps in sync.
        const gap = next[0] - (last?.[0] ?? 0)
        const glide = Math.min(gap, 50 + gap * 0.2, 150)
        const t = Math.max(0, 1 - (next[0] - elapsed) / glide)
        position += (next[1] - position) * t * t * (3 - 2 * t)
      }
      if (!next && elapsed > last[0]) position = elapsed / previous * prompt.length
      placeDot(exact, Math.min(prompt.length, position))
    }
    if (elapsed < previous) animation = requestAnimationFrame(followPace)
  }

  // Keep the current row on top, even on the last line. The space above it
  // fits the correction labels and a fading edge of the previous row.
  const visibleRows = 2
  let rows = [], topRow = 0, rowHeight = 0, rowMotion
  let rollCenters = [], marked = -1, impact
  function missedAt(position) {
    const fault = edges[position]?.fault
    return position < index && fault && fault.erased < fault.count
  }
  function markRow(glyph, position) {
    const offset = rows[position] - topRow
    glyph.classList.toggle("invisible", offset >= visibleRows)
    glyph.classList.toggle("opacity-65", rows[position] > rows[index])
    glyph.toggleAttribute("data-previous", offset === -1)
  }
  function layoutPrompt() {
    if (duration || !words.firstElementChild || !promptStrip.offsetHeight) return
    rowHeight = glyphs[0].getBoundingClientRect().height + parseFloat(getComputedStyle(words.firstElementChild).paddingTop)
    const top = glyphs[0].offsetTop
    const letters = glyphs.slice(0, prompt.length)
    rows = letters.map(glyph => Math.round((glyph.offsetTop - top) / rowHeight))
    if (rollMarker) {
      // Measure only at layout time. Key presses move the same highlight behind the text.
      const strip = promptStrip.getBoundingClientRect()
      rollCenters = letters.map(glyph => {
        const rect = glyph.getBoundingClientRect()
        return `translate(${rect.left - strip.left + rect.width / 2}px, ${rect.top - strip.top + rect.height / 2}px)`
      })
      marked = -1
      moveMarker()
    }
    const slots = Math.min(visibleRows, rows.at(-1) + 1)
    line.style.height = slots * rowHeight + "px"
    positionPrompt(false)
    rows.forEach((_, position) => markRow(glyphs[position], position))
  }
  new ResizeObserver(layoutPrompt).observe(promptStrip)

  function positionPrompt(animate) {
    // Keep a held Space visible until the next row takes over.
    const row = rows[rollover && lastStroke?.held ? index - 1 : index]
    if (row === undefined || (animate && row === topRow)) return
    topRow = row
    const transform = "translateY(" + (-row * rowHeight) + "px)"
    const from = animate && getComputedStyle(promptStrip).transform
    rowMotion?.cancel()
    line.removeAttribute("data-moving")
    promptStrip.style.transform = transform
    if (animate && !reducedMotion.matches) {
      line.setAttribute("data-moving", "")
      rowMotion = promptStrip.animate([{ transform: from }, { transform }],
        { duration: 150, easing: "cubic-bezier(0.23, 1, 0.32, 1)" })
      rowMotion.onfinish = () => line.removeAttribute("data-moving")
    }
  }

  function moveMarker() {
    const next = pendingRoll ? index : lastStroke?.held && insideRoll() ? index - 1 : -1
    rollMarker.classList.toggle("opacity-0", next < 0)
    if (next === marked) return
    impact?.cancel()
    // Let the strip handle a line break without sliding across the intervening text.
    rollMarker.toggleAttribute("data-glide", next === marked + 1 && rows[next] === rows[marked])
    if (next >= 0) rollMarker.style.transform = rollCenters[next]
    marked = next
  }
  function bumpMarker() {
    const origin = rollCenters[marked < 0 ? index : marked]
    if (!origin) return
    impact?.cancel()
    const offsets = reducedMotion.matches ? [0, 0] : [0, 0.38, -0.085, 0.045, 0]
    impact = rollMarker.animate(offsets.map((x, i) => ({
      transform: origin + " translateX(" + x + "em)",
      opacity: marked < 0 && i === offsets.length - 1 ? 0 : 1,
    })), { duration: 155, easing: "ease-out" })
  }

  function paint() {
    hints.hidden = !duration && !props.finished
    repeat.hidden = closed
    if (props.finished) {
      refocus.hidden = document.hasFocus()
      return
    }
    cancelAnimationFrame(animation)
    const focused = document.hasFocus() && (document.activeElement === input || document.activeElement === document.body)
    if (started && !duration) {
      if (!focused && paused == null) {
        paused = performance.now()
        breakTiming()
      }
      if (focused && paused != null) {
        started += performance.now() - paused
        paused = null
      }
    }
    const chasing = pace && previous && !duration
    keyboard.hidden = !guide || Boolean(duration)
    cue.hidden = Boolean(duration)
    if (rollover && !duration) cue.textContent = rollCue()
    cue.classList.toggle("invisible", !focused || Boolean(started && !(rollover && (guide || rollHint))))
    refocus.hidden = document.hasFocus()
    practice.classList.toggle("blur-[1.25px]", !refocus.hidden)
    practice.classList.toggle("opacity-50", !refocus.hidden)
    line.hidden = Boolean(duration)
    if (!started || duration) fading.replaceChildren()
    result.hidden = !duration
    input.classList.toggle("pointer-events-none", Boolean(duration))
    if (duration) return showResult()
    const expected = prompt[index]
    positionPrompt(true)
    if (rollMarker) moveMarker()
    words.replaceChildren()
    for (const { 0: letters, index: start } of prompt.matchAll(/[^ ↵]+ *↵?|↵| +/g)) {
      const group = element("span", "inline-flex max-w-full flex-wrap justify-center gap-y-[0.125em] whitespace-pre pt-[0.125em] align-top")
      for (const [offset, letter] of [...letters].entries()) {
        const position = start + offset
        const current = position === index
        const missed = missedAt(position)
        const signal = position === marked ? "text-white" :
          rollover && position === index - 1 && lastStroke?.held ? "text-(--brand)" : ""
        const tone = signal || (missed ? "text-red-500" :
          position < index ? "text-(--text)" : current ? "text-(--brand)" : "text-(--muted)")
        const label = missed ? errorGlyph(letter) : (current || signal) && letter === " " ? "·" : letter
        const cell = letter === " " ? "w-[1ch] " : ""
        const preview = position >= index && !signal && holds.has(position)
          ? "before:absolute before:-z-10 before:top-1/2 before:left-1/2 before:-translate-1/2 before:w-[1ch] before:h-[1.125em] before:rounded-[0.125em] before:bg-(--hover) " : ""
        const glyph = element("span", "relative inline-block shrink-0 group-data-moving:visible data-previous:opacity-25 data-previous:mask-t-from-0% data-previous:mask-t-to-50% " + preview + cell + tone, label)
        glyphs[position] = glyph
        markRow(glyph, position)
        if (missed) glyph.append(slipLabel(edges[position].fault))
        if (current && focused && !signal) glyph.append(element("span", "absolute -left-px top-[6%] h-[88%] w-0.5 rounded-full bg-(--brand)"))
        group.append(glyph)
      }
      words.append(group)
      if (letters.endsWith("↵") && start + letters.length < prompt.length) words.append(document.createElement("br"))
    }
    if (chasing && started && focused) followPace()
    const targetKey = boards[layout].byLetter.get(expected)?.code ?? "Space"
    const shift = shiftFor(expected, layout)
    for (const [code, key] of keys) {
      const size = code === "Space" ? "h-[clamp(1.25rem,8dvh,2.5rem)] w-2/5 text-xs" :
        code.startsWith("Shift") || code === "Enter" || code === "Tab" ? "min-w-0 flex-[2] text-[clamp(0.625rem,2.5vw,0.75rem)]" : "aspect-square min-w-0 flex-1"
      const active = code === targetKey || code === shift
      const physical = boards[layout].byCode.get(code)
      if (physical?.upper && physical.base.toUpperCase() !== physical.upper) {
        const shifted = code === targetKey && shift
        key.textContent = shifted ? expected : physical.base
        if (shifted) key.append(element("span", "absolute bottom-0.5 right-1 text-[0.65em] opacity-90", physical.base))
      }
      key.setAttribute("aria-current", String(active))
      const tone = active ? "bg-(--brand) text-white" : "bg-(--hover) text-(--muted) opacity-35"
      const feedback = "motion-safe:transition duration-[125ms] data-fast:duration-[55ms] motion-safe:data-pressed:scale-90 data-pressed:opacity-100 data-pressed:ring-2 data-pressed:ring-(--brand)"
      key.className = "relative flex items-center justify-center rounded-lg font-medium " + feedback + " " + size + " " + tone
    }
  }

  // Physical codes keep overlapping presses independent across layouts.
  function showHands() {
    let hands = 0
    for (const { side } of held.values()) hands |= side
    setFigure?.(reducedMotion.matches ? undefined : [undefined, "left", "right", "both"][hands])
  }
  reducedMotion.addEventListener("change", showHands)
  function release(code, stamp) {
    held.get(code)?.key?.removeAttribute("data-pressed")
    if (!held.delete(code)) return
    // Keep even a quick tap visible without delaying key feedback or timing data.
    clearTimeout(liftTimer)
    const remaining = liftAfter - performance.now()
    if (remaining > 0) liftTimer = setTimeout(showHands, remaining)
    else showHands()
    if (pendingRoll && (pendingRoll.first === code || pendingRoll.second === code)) return settleRoll(code, stamp)
    if (lastStroke?.code === code) lastStroke.held = false
    if (rollover && !duration) {
      if (lastStroke?.code === code && insideRoll()) {
        if (retryingRoll()) rollHint = "Hold " + keyName(index - 1) + " again · retry " + keyName(index)
        else rewindRoll(stamp, "Hold " + keyName(index - 1) + " until " + keyName(index))
      }
      if (!held.size && prompt[index] === " ") rollHint = ""
      paint()
    }
  }
  function releaseAll() {
    pendingRoll = undefined
    clearTimeout(liftTimer)
    for (const { key } of held.values()) key?.removeAttribute("data-pressed")
    held.clear()
    if (lastStroke) lastStroke.held = false
    showHands()
  }
  function press(code, letter, stamp) {
    const key = guide ? keys.get(code) : undefined
    const side = code === "ShiftLeft" || finger(letter, layout)?.startsWith("Left") ? 1 : 2
    clearTimeout(liftTimer)
    liftAfter = performance.now() + 90
    held.set(code, { key, side, stamp })
    showHands()
    if (!key) return
    const fast = index >= 6 && (index - 1) * 12000 > fastWpm * (performance.now() - started)
    key.toggleAttribute("data-fast", fast)
    key.setAttribute("data-pressed", "")
  }

  function slipLabel(fault) {
    return element("span", "pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 font-mono text-[0.625em] leading-none text-red-500",
      errorGlyph(fault.letter))
  }
  function fadeSlip(glyph, fault) {
    // Float outside the line so the next keystroke can repaint immediately.
    const rect = glyph.getBoundingClientRect()
    const origin = fading.getBoundingClientRect()
    const ghost = slipLabel(fault)
    ghost.style.left = rect.left - origin.left + rect.width / 2 + "px"
    ghost.style.bottom = origin.bottom - rect.top + "px"
    fading.style.fontSize = getComputedStyle(glyph).fontSize
    fading.append(ghost)
    const fade = ghost.animate(reducedMotion.matches ? [{ opacity: 1 }, { opacity: 0 }] :
      [{ opacity: 1, transform: "translateY(0) scale(1)" }, { opacity: 0, transform: "translateY(-0.9em) scale(0.55)" }],
      { duration: rollover ? 220 : 500, easing: "ease-out" })
    fade.onfinish = () => ghost.remove()
  }
  const score = (firstTry = false) => {
    const errors = edges.filter(edge => edge.miss && (firstTry || edge.fault.fixed < edge.fault.count)).length
    return Math.round(100 * (prompt.length - errors) / prompt.length)
  }
  function move(to, stamp) {
    if (to === index) return
    if (to < index && !edges[to]?.fault) delete edges[to]
    index = to
    // Wrong keys also move the replay forward. Backspace moves it back.
    moves.push([Math.max(0, Math.round(stamp - started)), index])
  }
  function type(letter, event) {
    if (duration) return
    if (!started) {
      started = event.timeStamp
      firstPress = Math.round(performance.timeOrigin + event.timeStamp)
    }
    const wrong = letter !== prompt[index]
    const anchor = lastStroke
    track(event.timeStamp, event.code, letter, wrong)
    if (wrong) {
      misses++
      const zone = finger(prompt[index], layout).replace(/ (.)/, (_, initial) => initial.toUpperCase())
      const key = zone[0].toLowerCase() + zone.slice(1) + "Misses"
      errors[key] = (errors[key] ?? 0) + 1
      if (rollover) {
        const fault = edges[index].fault
        fault.erased = fault.count
        lastStroke = anchor
        fadeSlip(glyphs[index], fault)
        paint()
        bumpMarker()
        return
      }
    }
    move(index + 1, event.timeStamp)
    if (index === prompt.length) {
      flush()
      duration = Math.max(1, moves.at(-1)[0])
      scheduleWord()
      lesson[roundKey()] = round + 1
      save("lesson", lesson)
      // Both dots follow the same completed run. Keep the first on a tie.
      if (isAccurate() && (!previous || duration < previous)) {
        const trace = moves.map(([ms, at], i) => {
          const [last, before] = moves[i - 1] ?? [0, 0]
          return (at < before ? "-" : "") + (ms - last).toString(36)
        }).join(".")
        const updated = { ...records, [paceKey()]: trace }
        if (JSON.stringify(updated).length <= 4096) {
          records[paceKey()] = trace
          save("challenge", records)
        }
      }
      const counts = {}
      for (const char of prompt) {
        const label = movement(char, layout).key
        counts[label] = (counts[label] ?? 0) + 1
      }
      const mode = guideMode()
      const family = id.startsWith("code-") ? (extraWord ? "recheck" : "code") :
        id.startsWith("words-") ? "words" : id.startsWith("turn-") ? "turns" : props.drill === "finger" ? id : props.drill
      const cohort = ["pulse", "upper", "lower", "inside", "reverse", "positions", "text", "practice", "edges", "vocabulary",
        "high", "home", "low", "land", "recall", "centre", "across", "bottom", "settle", "code", "recheck", "words", "turns"].indexOf(family)
      const attemptEdges = edges
      const context = practiceContext()
      report({
        wpm: wpm(duration), accuracy: score(), firstTryAccuracy: score(true), corrected, durationMs: duration, activeMs, misses, guideUsed: guide, ...errors,
        cohort: (rollover ? 10000 : 0) + cohort * 100 + Object.keys(layouts).indexOf(layout) * 10 + ["guided", "mixed", "independent"].indexOf(mode),
        [layout.split(" ")[0].toLowerCase()]: true,
        ...(rollover && { orderedRolls: rolls.size, rollTargets: holds.size, rollRetries }),
        ...(previous ? { previousWpm: wpm(previous) } : {}),
      }, wpm(duration) + " wpm · " + score() + "%",
      { context, since: firstPress, counts, compare: "keys", records: true }, rows => {
        if (attemptEdges !== edges || !duration) return
        baselines = new Map(rows.map(row => [row.skill, row]))
        showResult()
      })
      ready(true)
    }
    paint()
    if (wrong && !duration && !reducedMotion.matches) glyphs[index - 1].animate(
      [0, -0.14, 0.12, -0.08, 0].map(x => ({ transform: "translateX(" + x + "em)" })),
      { duration: 185, easing: "ease-out" })
  }

  document.addEventListener("keydown", event => {
    if (event.isComposing || event.defaultPrevented) return
    if (closed && !(duration && (event.key === "ArrowLeft" || event.key === "ArrowRight"))) {
      if (event.key.length === 1 && event.key !== " ") event.preventDefault()
      return
    }
    if (!event.altKey && event.ctrlKey && event.key.toLowerCase() === "g") {
      event.preventDefault()
      if (!event.repeat) toggleGuide()
      return
    }
    if (event.key === "Escape" || (event.ctrlKey && event.shiftKey && event.code === "KeyP")) {
      event.preventDefault()
      if (!event.repeat) showSettings()
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.target !== input && event.target !== document.body) return
    if (event.key === "Tab" || event.key === "Enter") {
      const symbol = event.key === "Tab" ? "⇥" : "↵"
      if (!duration && !event.shiftKey && prompt[index] === symbol) {
        event.preventDefault()
        if (!event.repeat) {
          press(event.key, symbol, event.timeStamp)
          type(symbol, event)
        }
        return
      }
      if (event.key === "Enter" || event.shiftKey) return
    }
    if (event.key === "Tab" && !event.shiftKey) {
      event.preventDefault()
      restartButton.focus()
      return
    }
    if (duration) {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault()
        const step = event.key === "ArrowLeft" ? -1 : 1
        let i = selectedEdge < 0 && step < 0 ? edges.length : selectedEdge
        do { i += step } while (i >= 0 && i < edges.length && !edges[i])
        if (edges[i]) {
          selectedEdge = i
          showResult()
        }
        return
      }
      if (event.key.toLowerCase() === "r" && !event.repeat) restart()
      if (event.key.length === 1 && event.key !== " ") event.preventDefault()
      return
    }
    if (event.key === "Backspace") {
      event.preventDefault()
      erase(event.timeStamp)
      return
    }
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
      if (!event.repeat) press(event.code, "", event.timeStamp)
      return
    }
    const key = boards[layout].byCode.get(event.code)
    if (!key && event.key.length !== 1) return
    event.preventDefault()
    if (event.target !== input) input.focus()
    const letter = key ? (event.shiftKey ? key.upper : key.base) : event.key
    if (!event.repeat) {
      press(event.code, letter, event.timeStamp)
      if (rollover) rollPress(letter, event)
      else type(letter, event)
    }
  })
  document.addEventListener("keyup", event => release(event.code, event.timeStamp))
  input.addEventListener("paste", event => event.preventDefault())
  input.addEventListener("input", event => {
    if (!closed && !rollover && input.value.length === 1) type(input.value, event)
    input.value = ""
  })
  document.addEventListener("focusin", paint)
  document.addEventListener("focusout", () => queueMicrotask(paint))
  window.addEventListener("focus", paint)
  window.addEventListener("blur", () => { releaseAll(); paint() })
  if (props.finished) {
    restartButton.hidden = settings.hidden = true
    cue.hidden = line.hidden = keyboard.hidden = true
    result.textContent = props.finished
    ready(true)
  } else restart(false)
  bindKeyboard(input, label => {
    if (label) next.replaceChildren(keycap("Space"), "or", keycap("Enter"), label)
    else next.textContent = "Lesson complete"
    paint()
  }, { hideButton: true, spaceToAdvance: true, dimOnBlur: true, figureSlot })
}
