"use strict";

const spellClasses = {
  animist: { mode: "prepared", tradition: "divine", key: "wis", slots: 2, cantrips: 2 },
  bard: { mode: "spontaneous", tradition: "occult", key: "cha", slots: 3 },
  cleric: { mode: "prepared", tradition: "divine", key: "wis", slots: 3 },
  druid: { mode: "prepared", tradition: "primal", key: "wis", slots: 3 },
  magus: { mode: "prepared", tradition: "arcane", key: "int", slots: 2, bounded: true },
  necromancer: { mode: "prepared", tradition: "occult", key: "int", slots: 2 },
  oracle: { mode: "spontaneous", tradition: "divine", key: "cha", slots: 4 },
  psychic: { mode: "spontaneous", tradition: "occult", key: "", slots: 2, cantrips: 3 },
  sorcerer: { mode: "spontaneous", tradition: "", key: "cha", slots: 4 },
  summoner: { mode: "spontaneous", tradition: "", key: "cha", slots: 2, bounded: true },
  witch: { mode: "prepared", tradition: "", key: "int", slots: 3 },
  wizard: { mode: "prepared", tradition: "arcane", key: "int", slots: 3 },
};
const rankTenFeats = {
  bard: "Perfect Encore", cleric: "Maker of Miracles", druid: "Hierophant's Power",
  oracle: "Oracular Providence", psychic: "Mind Over Matter", sorcerer: "Bloodline Perfection",
  witch: "Patron's Truth", wizard: "Archwizard's Might",
};
const spellRanks = Array.from({ length: 11 }, (_, rank) => rank);
const emptySpellSlots = () => Array(11).fill(0);
const highestSpellSlot = (slots) => Math.max(0, slots.findLastIndex((count) => count > 0));
const spellHeightening = (level) => Math.ceil(level / 2);
const spellNameKey = (name) => name.toLowerCase().replaceAll("’", "'").trim();
const spellKind = (entry) => entry?.kind !== "spell" ? "" : entry.category === "ritual" ? "ritual"
  : entry.traits.includes("focus") || entry.traits.includes("cantrip")
    && entry.traits.some((trait) => ["composition", "hex", "link", "psi", "amp"].includes(trait)) ? "focus" : "normal";
const isCantrip = (entry) => entry.traits.includes("cantrip");
const minimumSpellRank = (entry) => isCantrip(entry) ? 0 : Math.max(1, entry.level ?? 1);
const spellRankLabel = (rank) => rank === 0 ? "Cantrips" : `Rank ${rank}`;
const spellKeyPattern = /^(?:(?:class|archetype|special|manual):[a-z0-9-]+|focus|ritual)$/;
const rankedRepertoireClasses = new Set(["class:sorcerer", "class:bard", "class:oracle", "class:psychic"]);

function baseClassSlots(profile, level) {
  const slots = emptySpellSlots();
  slots[0] = profile.cantrips ?? 5;
  for (let rank = 1; rank <= 9; rank++) {
    const difference = level - (rank * 2 - 1);
    if (difference >= 0) slots[rank] = profile.slots - (difference === 0 ? 1 : 0);
  }
  if (profile.bounded) {
    const highest = highestSpellSlot(slots);
    for (let rank = 1; rank < highest - 1; rank++) slots[rank] = 0;
    if (level >= 5 && level % 2 && highest > 0) slots[highest] = 2;
  } else if (level >= 19) slots[10] = 1;
  return slots;
}

function apparitionSlots(level) {
  const slots = emptySpellSlots();
  slots[0] = level >= 15 ? 4 : level >= 7 ? 3 : 2;
  const highest = Math.min(9, spellHeightening(level));
  for (let rank = 1; rank <= highest; rank++) {
    slots[rank] = level >= 10 && rank <= Math.floor((level - 3) / 2) ? 2 : 1;
  }
  if (level >= 19) slots[10] = 1;
  return slots;
}

function boundedArchetypeSlots(level, basic, expert, master) {
  const slots = emptySpellSlots();
  if (!basic) return slots;
  slots[1] = 1;
  slots[2] = 1;
  if (level >= 10) {
    slots[1] = 0;
    slots[3] = 1;
  }
  if (!expert) return slots;
  slots[3]++;
  if (level >= 14) {
    slots[2] = 0;
    slots[3] = 0;
    slots[4] = 2;
    slots[5] = 1;
  }
  if (level >= 16) {
    slots[4] = 0;
    slots[5] = 2;
    slots[6] = 1;
  }
  if (master) slots[6]++;
  if (master && level >= 20) {
    slots[5] = 0;
    slots[7] = 2;
  }
  return slots;
}

function regularArchetypeSlots(level, basic, expert, master, breadth) {
  const slots = emptySpellSlots();
  const thresholds = [0, 0, 6, 8, 0, 14, 16, 0, 20];
  for (let rank = 1; rank <= 8; rank++) {
    const group = rank <= 3 ? basic : rank <= 6 ? expert : master;
    if (group && level >= thresholds[rank]) slots[rank] = 1;
  }
  if (breadth) {
    const highest = highestSpellSlot(slots);
    for (let rank = 1; rank < highest - 1; rank++) if (slots[rank]) slots[rank]++;
  }
  return slots;
}

function spellcastingState(c, id) {
  return c.casting.entries[id] ?? { mode: "", tradition: "", key: "", rank: null, label: "", exemplar: "", eidolon: "",
    addedAt: 1, limits: {}, spells: [], days: {} };
}

function setSpellRemoval(item, level, remove) {
  const dates = [item.removed, ...item.laterRemovals ?? []].filter((date) => date && date !== level);
  if (remove) dates.push(level);
  dates.sort((a, b) => a - b);
  item.removed = dates.shift() ?? 0;
  item.laterRemovals = dates;
}

function ensureSpellcastingState(c, id) {
  c.casting.entries[id] ??= spellcastingState(c, id);
  return c.casting.entries[id];
}

function ensureCastingDay(state, level) {
  state.days[level] ??= { prepared: [], expended: [], used: emptySpellSlots(), collection: [] };
  return state.days[level];
}

function chosenTradition(entries, tag) {
  const options = entries.filter((entry) => entry.tags?.includes(tag));
  for (const entry of options) {
    const match = entry.description?.match(/^\s*(?:spell list|tradition)[ \t]*:?[ \t]+(arcane|divine|occult|primal)\b/im);
    if (match) return match[1].toLowerCase();
  }
  return "";
}

function sorcererBloodline(c) {
  return c.className === "Sorcerer" && automaticEntriesAt(c, 1).find((entry) => entry.tags?.includes("sorcerer-bloodline"));
}

function draconicTradition(c) {
  return spellcastingState(c, "class:sorcerer").tradition || c.casting.tradition;
}

function draconicGiftLine(bloodline, tradition) {
  return bloodline.description?.split("\n").find((line) =>
    line.toLowerCase().startsWith(`• ${tradition}—tradition ${tradition};`));
}

function draconicBloodlineSkills(c) {
  if (sorcererBloodline(c)?.name !== "Bloodline: Draconic") return [];
  const skill = traditionSkill[draconicTradition(c)];
  return ["Intimidation", ...(skill ? [skill] : [])];
}

function schoolCurriculum(entry) {
  const options = new Set();
  for (const line of entry?.description?.split("\n") ?? []) {
    const match = line.match(/^\s*•?\s*(?:cantrips?|[1-9](?:st|nd|rd|th)(?:-rank)?)\s*:\s*(.*)$/i);
    if (match) match[1].split(/,\s*/).map(spellNameKey).forEach((name) => options.add(name));
  }
  return options;
}

function spellcastingSources(c, abilities = activeAbilities(c)) {
  const rows = [];
  const level = c.level;
  const classKey = String(c.className).toLowerCase();
  const profile = spellClasses[classKey];
  const byName = new Map(abilities.map(({ entry }) => [spellNameKey(entry.name), entry]));
  const has = (name) => byName.has(spellNameKey(name));
  const first = automaticEntriesAt(c, 1);
  const traditions = { witch: "witch-patron", sorcerer: "sorcerer-bloodline", summoner: "summoner-eidolon" };
  function add(id, data) {
    const state = spellcastingState(c, id);
    const mode = data.mode || state.mode || "prepared";
    const slots = data.slots ?? emptySpellSlots();
    const available = slots.map((slot, rank) => state.limits[level]?.[rank] ?? slot);
    rows.push({
      ...data, id, mode, state, modeFixed: Boolean(data.mode),
      key: state.key || data.key || "cha",
      tradition: data.traditionFixed ? data.tradition : state.tradition || data.tradition || "",
      baseSlots: slots,
      slots: available, castingLocked: Boolean(data.castingLocked && !available.some(Boolean)),
    });
  }
  if (profile) {
    const current = profile.bounded && classEntry(c)?.remaster ? { ...profile, bounded: false } : profile;
    const slots = baseClassSlots(current, level);
    if (profile.bounded || classKey === "animist") slots[10] = 0;
    if (rankTenFeats[classKey] && has(rankTenFeats[classKey]) && slots[10]) slots[10]++;
    const tradition = profile.tradition || chosenTradition(first, traditions[classKey]) || c.casting.tradition;
    const key = c.spellKey || profile.key || c.classKey;
    const flexible = ["cleric", "druid", "witch", "wizard"].includes(classKey) && has("Flexible Spellcaster Dedication");
    if (flexible) {
      slots[0] = level >= 4 ? 5 : 4;
      for (let rank = 1; rank <= 9; rank++) if (slots[rank] > 2) slots[rank] = 2;
    }
    if (has("Cantrip Expansion")) slots[0] += 2;
    const doctrine = first.find((entry) => entry.tags?.includes("cleric-doctrine"));
    const clericRank = classKey === "cleric" && doctrine
      ? (level >= 19 && doctrine.name === "Cloistered Cleric" ? 4
        : level >= (doctrine.name === "Cloistered Cleric" ? 15 : 19) ? 3
          : level >= (doctrine.name === "Cloistered Cleric" ? 7 : 11) ? 2 : 1) : 0;
    add(`class:${classKey}`, {
      label: `${c.className} spellcasting`, mode: flexible ? "flexible" : profile.mode, slots, tradition, key,
      proficiency: clericRank, kind: "class", bounded: current.bounded,
      draconic: classKey === "sorcerer" && first.some((entry) => entry.name === "Bloodline: Draconic"),
      signatures: classKey === "summoner" ? (level >= 3 ? "all" : 0) : level >= 3 ? "rank" : 0,
      repertoire: classKey === "summoner" ? (level >= 4 ? 5 : level + 1) : undefined,
    });
    if (classKey === "wizard") {
      const school = first.find((entry) => entry.tags?.includes("wizard-arcane-school"));
      if (school && !school.name.includes("Unified Magical Theory")) {
        add("special:curriculum", {
          label: `${school.name} curriculum`, mode: "prepared", key, tradition, kind: "restricted",
          slots: slots.map((count, rank) => count && rank < 10 ? 1 : 0), allowed: schoolCurriculum(school),
          requirement: "Choose spells from your curriculum or approved substitutes.",
        });
      }
    }
    if (classKey === "cleric") {
      const font = c.casting.font;
      const rank = highestSpellSlot(slots);
      const counts = emptySpellSlots();
      counts[rank] = level >= 15 ? 6 : level >= 5 ? 5 : 4;
      const allowed = font ? new Set(has("Versatile Font") ? ["heal", "harm"] : [font]) : new Set();
      add("special:font", {
        label: "Divine font", mode: "prepared", key, tradition, kind: "restricted", slots: counts, allowed,
        requirement: font ? "Prepare your divine font spells in these slots." : "Choose the font allowed by your deity.",
        defaultSpell: font,
      });
    }
    if (classKey === "animist") {
      add("special:apparition", {
        label: "Apparition spellcasting", mode: "spontaneous", key, tradition, kind: "apparition", slots: apparitionSlots(level),
        signatures: "all", requirement: "Record spells granted by your attuned apparitions.",
      });
    }
    if (classKey === "magus" && level >= 7) {
      const counts = emptySpellSlots();
      counts[level >= 13 ? 4 : level >= 11 ? 3 : 2] = 2;
      const options = new Set(["gecko grip", "spider climb", "sure strike", "true strike", "water breathing"]);
      if (level >= 11) options.add("haste");
      if (level >= 13) options.add("fly");
      const study = first.find((entry) => entry.tags?.includes("magus-hybrid-study"));
      const line = spellNameKey(byName.get("studious spells")?.description ?? "").split("\n")
        .find((text) => study && text.startsWith(spellNameKey(study.name)));
      if (line) for (const match of line.matchAll(/(7|11|13)(?:th)?:\s*([^;\n]+)/g)) {
        if (level >= Number(match[1])) options.add(match[2].trim().replace(/\.$/, ""));
      }
      add("special:studious", {
        label: "Studious spells", mode: "prepared", key, tradition, kind: "restricted", slots: counts,
        allowed: options, requirement: "Prepare studious spells or approved hybrid-study spells.",
      });
    }
  }
  const groups = new Map();
  for (const row of abilities) {
    const group = archetypeGroup(row.entry);
    if (!group) continue;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(row);
  }
  for (const [group, feats] of groups) {
    const dedication = feats.find(({ entry }) => isDedication(entry));
    const caster = spellClasses[group];
    const summoner = group === "summoner";
    const legacySummoner = summoner && dedication && !dedication.entry.remaster;
    const stagedFeats = summoner ? feats.filter(({ entry, gained }) =>
      entry.remaster === dedication?.entry.remaster && entry.level <= gained) : feats;
    const archetypeStage = (stage) => stagedFeats.some(({ entry }) =>
      new RegExp(`^${stage} .+ spellcasting$`, "i").test(entry.name)
      || new RegExp(`you gain the ${stage}(?: bounded)? spellcasting (?:feat )?benefits`, "i").test(entry.description ?? ""));
    const basic = archetypeStage("basic");
    const expert = (!summoner || basic) && archetypeStage("expert");
    const master = (!summoner || expert) && archetypeStage("master");
    if (!dedication || !caster && !basic && !expert && !master) continue;
    const bounded = caster?.bounded && !dedication.entry.remaster
      || stagedFeats.some(({ entry }) => /bounded spellcasting (?:feat )?benefits/i.test(entry.description ?? ""));
    const breadth = feats.some(({ entry }) => /by 1 for each spell rank other than your two highest/i.test(entry.description ?? ""));
    const slots = bounded ? boundedArchetypeSlots(level, basic, expert, master)
      : regularArchetypeSlots(level, basic, expert, master, breadth);
    slots[0] = group === "summoner" && !basic ? 0 : ["psychic", "witch"].includes(group) ? 1 : 2;
    const title = dedication.entry.name.replace(/ Dedication$/, "");
    const dedicationChoices = [...multiclassSelections(c, dedication.entry, dedication.gained), ...planEntriesAt(c, dedication.gained)];
    const bloodline = group === "sorcerer" ? dedicationChoices.find((option) => option.tags?.includes("sorcerer-bloodline")) : null;
    const cantripGift = bloodline?.description?.match(/^(?:Sorcerous Gifts|Granted Spells) cantrip:\s*([^,;\n]+)/im)?.[1];
    const qualification = group === "psychic" ? getAttributes({ ...c, level: dedication.gained }).values : null;
    const eidolon = summonerEidolon(c, dedication.entry);
    const castingLocked = summoner && !basic;
    add(`archetype:${group}`, {
      label: `${title} archetype`, mode: caster?.mode, key: qualification?.int >= 2 && qualification.cha < 2 ? "int" : caster?.key,
      tradition: eidolon?.tradition || caster?.tradition || chosenTradition(dedicationChoices, traditions[group]),
      traditionFixed: Boolean(eidolon?.traditionFixed),
      kind: "archetype", bounded, summoner, legacySummoner, eidolon, castingLocked,
      bookCantrips: { magus: 4, witch: 2, wizard: 4 }[group],
      bookPerRank: ["witch", "wizard"].includes(group) ? 2 : 0, cantripGift: cantripGift && spellNameKey(cantripGift),
      requirement: castingLocked ? `Basic Summoner Spellcasting (level ${legacySummoner ? 6 : 4}) grants the separate repertoire, two cantrips, and spell slots.`
        : group === "psychic" ? "Record the standard psi cantrip you gain from your chosen conscious mind. Use the attribute you qualified with."
          : group === "magus" && basic ? "Record an extra spell of the new rank or lower each time a spell slot of a new rank becomes available." : "",
      slots, proficiency: castingLocked ? 0 : master ? 3 : expert ? 2 : 1, gained: dedication.gained,
      signatures: bounded ? (expert ? 2 : basic ? 1 : 0)
        : (master ? 3 : expert ? 2 : basic && level >= 6 ? 1 : 0),
    });
  }
  if (!profile && c.casting.mode && c.casting.tradition) {
    add("manual:legacy", {
      label: "Custom spellcasting", mode: c.casting.mode, tradition: c.casting.tradition, key: c.spellKey || c.classKey,
      kind: "manual", slots: c.casting.limits[level] ?? emptySpellSlots(), signatures: "rank",
    });
  }
  for (const [id, state] of Object.entries(c.casting.entries)) {
    if (!id.startsWith("manual:") || id === "manual:legacy" || state.addedAt > level) continue;
    add(id, { label: state.label || "Custom spellcasting", kind: state.mode === "innate" ? "innate" : "manual", signatures: "rank" });
  }
  const firstWorld = abilities.find(({ entry }) => entry.name === "First World Magic");
  if (firstWorld) {
    const choice = catalogChoiceSpecs(firstWorld.entry).find((spec) => spec.innate);
    const spell = catalogById.get(c.roadmap[firstWorld.gained]?.features[featureChoiceKey(firstWorld.entry, choice)]);
    add("special:first-world-magic", { label: "First World Magic", kind: "innate", mode: "innate", tradition: choice.innate,
      innateCantrip: spell && spellKind(spell) === "normal" && isCantrip(spell) && spell.traditions.includes(choice.innate) ? spell : null,
      gained: firstWorld.gained, requirement: "Choose the at-will innate cantrip in Progression." });
  }
  const sourceHas = (spellType) => abilities.some(({ entry }) => spellKind(entry) === spellType);
  if (sourceHas("focus") || c.casting.entries.focus || profile || rows.some((row) => row.kind === "archetype" && !row.castingLocked)) {
    const focusKeys = { Monk: "wis", Ranger: "wis", Champion: "cha" };
    add("focus", { label: "Focus spells", mode: "focus", kind: "focus", tradition: rows[0]?.tradition,
      key: c.spellKey || rows[0]?.key || focusKeys[c.className] });
  }
  add("ritual", { label: "Rituals", mode: "ritual", kind: "ritual" });
  const rank = c.rankOverrides.spell ?? Math.max(defaultRank(c, "spell", abilities), ...rows.map((row) => row.proficiency ?? 0));
  for (const row of rows) row.proficiency = row.state.rank ?? (row.kind === "ritual" ? 0 : Math.max(rank, row.kind === "focus" ? 1 : 0));
  return rows;
}

function addFeatureSpells(c, rows, abilities) {
  const gained = (name) => abilities.find(({ entry }) => entry.name === name)?.gained;
  function grant(source, title, level, rank) {
    const entry = title && findCatalogName("spell", title.trim().replace(/\s*\([^)]*\)\s*$/, "").replace(/\.$/, ""));
    const list = rows.get(source);
    if (!entry || !list || !level || level > c.level) return;
    const spellRank = rank ?? minimumSpellRank(entry);
    const known = list.find((item) => item.id === entry.id && item.rank === spellRank);
    const offList = source === "class:sorcerer";
    if (known) {
      if (offList) known.offList = true;
      return;
    }
    list.push({ entry, id: entry.id, key: `grant:${entry.id}`, rank: spellRank, gained: level, automatic: true, offList });
  }
  const initial = automaticEntriesAt(c, 1);
  const school = initial.find((entry) => entry.tags?.includes("wizard-arcane-school"));
  const bloodline = initial.find((entry) => entry.tags?.includes("sorcerer-bloodline"));
  const study = initial.find((entry) => entry.tags?.includes("magus-hybrid-study"));
  function focusLine(feature, label, stages) {
    const line = feature?.description?.split("\n").find((text) => text.startsWith(label));
    if (!line) return;
    for (const match of line.matchAll(/(initial|advanced|greater):\s*([^;,]+)/gi)) {
      grant("focus", match[2], stages[match[1].toLowerCase()]);
    }
  }
  if (c.className === "Wizard") focusLine(school, "School Spells", { initial: 1, advanced: gained("Advanced School Spell") });
  if (c.className === "Magus") {
    const name = study?.description?.match(/^Conflux Spell\s+([^\n]+)/m)?.[1];
    grant("focus", name, 1);
  }
  if (c.className === "Sorcerer") {
    focusLine(bloodline, "Bloodline Spells", { initial: 1, advanced: gained("Advanced Bloodline"), greater: gained("Greater Bloodline") });
    const gifts = bloodline?.description?.split("\n").find((text) => /^(?:Sorcerous Gifts|Granted Spells) /.test(text));
    if (gifts) for (const match of gifts.matchAll(/(cantrip|\d+(?:st|nd|rd|th)):?\s+([^,;]+)/gi)) {
      const rank = Number.parseInt(match[1], 10) || 0;
      grant("class:sorcerer", match[2], Math.max(1, rank * 2 - 1), rank);
    }
    if (bloodline?.name === "Bloodline: Draconic") {
      const line = draconicGiftLine(bloodline, draconicTradition(c));
      if (line) for (const match of (line.split("Sorcerous Gifts")[1] ?? "").matchAll(/(\d+)(?:st|nd|rd|th):\s*([^;]+)/gi)) {
        const rank = Number(match[1]);
        grant("class:sorcerer", match[2], rank * 2 - 1, rank);
      }
    }
  }
}

function effectiveSpellRecords(c, sources, abilities = activeAbilities(c)) {
  const rows = new Map(sources.map((source) => [source.id, []]));
  const explicit = new Set();
  for (const source of sources) {
    if (source.castingLocked) continue;
    for (const item of source.state.spells) {
      const entry = catalogById.get(item.id);
      if (!entry || item.key === `grant:${item.id}` || item.gained > c.level || item.removed && item.removed <= c.level) continue;
      rows.get(source.id).push({ ...item, entry });
      explicit.add(item.id);
    }
  }
  const main = sources.find((source) => !source.castingLocked && ["class", "archetype", "manual"].includes(source.kind));
  for (const { entry, gained } of abilities) {
    const kind = spellKind(entry);
    if (!kind || explicit.has(entry.id)) continue;
    const source = kind === "normal" ? main : sources.find((row) => row.kind === kind);
    if (!source) continue;
    rows.get(source.id)?.push({ entry, id: entry.id, key: `grant:${entry.id}`, rank: minimumSpellRank(entry), gained,
      automatic: true, planned: c.roadmap[gained]?.extras.includes(entry.id) });
    explicit.add(entry.id);
  }
  for (const source of sources) {
    if (source.innateCantrip) {
      const entry = source.innateCantrip;
      rows.get(source.id).push({ entry, id: entry.id, key: `grant:${entry.id}`, rank: 0, gained: source.gained, automatic: true });
    }
    if (!source.defaultSpell) continue;
    const entry = findCatalogName("spell", source.defaultSpell === "heal" ? "Heal" : "Harm");
    if (entry && !rows.get(source.id).some((item) => item.id === entry.id)) {
      rows.get(source.id).push({ entry, id: entry.id, key: `grant:${entry.id}`, rank: minimumSpellRank(entry), gained: 1, automatic: true });
    }
  }
  addFeatureSpells(c, rows, abilities);
  const primary = sources.find((source) => source.kind === "class");
  if (primary) for (const specialty of sources.filter((source) => ["special:curriculum", "special:studious"].includes(source.id))) {
    const normal = rows.get(primary.id);
    const restricted = rows.get(specialty.id);
    const share = (target, learned) => {
      if (target.some((row) => row.id === learned.id)) return;
      target.push({ ...learned, key: `shared:${learned.key}`, automatic: true });
    };
    for (const item of [...normal]) if (specialty.allowed?.has(spellNameKey(item.entry.name))) share(restricted, item);
    for (const item of restricted) if (!item.key.startsWith("shared:")) share(normal, item);
  }
  for (const source of sources) {
    const signatures = new Map(source.state.spells.filter((item) => item.key === `grant:${item.id}`)
      .map((item) => [item.key, item.signatures]));
    for (const item of rows.get(source.id)) {
      if (signatures.has(item.key)) item.signatures = signatures.get(item.key);
    }
  }
  return rows;
}

function spellEligibility(entry, source, level, rank = minimumSpellRank(entry), offList = false) {
  const messages = [];
  const kind = spellKind(entry);
  if (kind !== (["focus", "ritual"].includes(source.kind) ? source.kind : "normal")) return ["This spell belongs to a different casting type."];
  if (kind === "focus" && minimumSpellRank(entry) > spellHeightening(level)) return ["This focus spell is above your current spell rank."];
  if (kind !== "normal") return messages;
  const bloodlineCantrip = rank === 0 && source.cantripGift === spellNameKey(entry.name);
  if (source.tradition && entry.traditions.length && !entry.traditions.includes(source.tradition) && !offList && !bloodlineCantrip) {
    messages.push(`Requires access outside the ${source.tradition} spell list.`);
  }
  if (source.allowed && source.allowed.size && !source.allowed.has(spellNameKey(entry.name))) messages.push("This spell is outside the entry’s restricted list.");
  if (source.kind === "innate") return messages;
  if (source.id === "special:font" && !source.allowed?.size) messages.push("Choose the deity’s divine font first.");
  if (rank !== 0 && (rank < minimumSpellRank(entry) || rank > highestSpellSlot(source.slots) || rank > spellHeightening(level))) {
    messages.push("This entry cannot learn or prepare that rank at this level.");
  }
  if (rank === 0 && !source.slots[0]) messages.push("This entry has no cantrips at this level.");
  return messages;
}

function isSignature(source, item, level) {
  if (!item || item.rank === 0 || source.mode !== "spontaneous") return false;
  if (source.signatures === "all") return true;
  const event = item.signatures?.filter((choice) => choice.level <= level).at(-1);
  return Boolean(event?.value && source.signatures);
}

function spellPlanChoices(c, source, rows) {
  const { id, mode, baseSlots: slots } = source;
  const book = { "class:wizard": [10, 5], "class:witch": [10, 5], "class:magus": [8, 4] }[id];
  if (!book && !source.bookCantrips && (mode !== "spontaneous" || !["class", "archetype"].includes(source.kind))) return [];
  const highest = highestSpellSlot(slots);
  const onList = (row) => row.override || row.rank === 0 && source.cantripGift === spellNameKey(row.entry.name) || !source.tradition || !row.entry.traditions.length
    || row.entry.traditions.includes(source.tradition) || row.offList;
  const valid = rows.filter((row) => !row.key.startsWith("shared:") && onList(row));
  const earlierThanImport = c.level < (c.foundry?.level ?? 0);
  const historical = earlierThanImport ? source.state.spells.flatMap((row) => {
    if (!row.historyUnassigned || row.gained <= c.level || row.removed && row.removed <= c.level) return [];
    const entry = catalogById.get(row.id);
    const candidate = { ...row, entry };
    return spellKind(entry) === "normal" && row.rank <= highest && onList(candidate) ? [candidate] : [];
  }) : [];
  const choiceId = (row) => `${spellNameKey(row.entry.name)}@${row.rank}`;
  const distinctSpells = (list) => new Set(list.map(choiceId));
  const choices = [];
  function add(key, label, target, eligible, { perLevel = false, signature = false, repertoire = null } = {}) {
    if (!target) return;
    const recorded = distinctSpells(valid.filter((row) => (signature || !row.automatic || row.planned)
      && (!perLevel || row.gained === c.level) && eligible(row)));
    const remaining = Math.max(0, target - recorded.size);
    const candidates = signature ? 0 : distinctSpells(historical.filter((row) => eligible(row) && !recorded.has(choiceId(row)))).size;
    const history = Math.min(remaining, candidates);
    choices.push({ key, label, target, perLevel, eligible, recorded: Math.min(target, recorded.size), missing: remaining - history, history, repertoire });
  }
  const byRank = (rank) => (row) => row.rank === rank;
  const label = (rank) => rank ? `Rank ${rank} spells` : "Cantrips";
  if (book) {
    if (c.level === 1) book.forEach((target, rank) => add(`spell:${rank}`, label(rank), target, byRank(rank), { perLevel: true }));
    else add("book", "Spells to learn", 2, (row) => row.rank > 0 && row.rank <= highest, { perLevel: true });
    return choices;
  }
  if (source.bookCantrips) {
    add("spell:0", "Cantrips to learn", source.bookCantrips, byRank(0));
    if (source.bookPerRank) for (const rank of spellRanks.slice(1).filter((rank) => slots[rank])) {
      add(`spell:${rank}`, `Rank ${rank} spells to learn`, source.bookPerRank, byRank(rank));
    }
    return choices;
  }
  if (rankedRepertoireClasses.has(id)) {
    for (const rank of spellRanks) {
      // Sorcerous gifts already occupy one repertoire place at each of these ranks.
      const gift = id === "class:sorcerer" && rank < 10 && slots[rank] > 0;
      const target = rank === 10 ? slots[rank] && 2 : Math.max(0, slots[rank] - Number(gift));
      const repertoire = gift ? {
        total: slots[rank],
        gifts: [...new Set(rows.filter((row) => row.rank === rank && row.offList).map((row) => row.entry.name))],
      } : null;
      add(`spell:${rank}`, label(rank), target, (row) => row.rank === rank && !row.offList, { repertoire });
    }
  } else {
    if (id !== "archetype:psychic") add("spell:0", label(0), slots[0], byRank(0));
    if (source.kind === "archetype" && !source.bounded) {
      for (const rank of spellRanks.slice(1)) add(`spell:${rank}`, label(rank), slots[rank], byRank(rank));
    } else {
      const target = source.repertoire ?? slots.slice(1).reduce((total, count) => total + (source.bounded ? Number(count > 0) : count), 0);
      add("ranked", "Ranked spells", target, (row) => row.rank > 0 && row.rank <= highest);
    }
  }
  if (source.signatures === "rank") {
    for (const rank of spellRanks.slice(1).filter((rank) => slots[rank])) {
      add(`signature:${rank}`, `Rank ${rank} signature spell`, 1, (row) => row.rank === rank && isSignature(source, row, c.level), { signature: true });
    }
  } else if (Number.isInteger(source.signatures)) {
    add("signature", "Signature spells", source.signatures, (row) => isSignature(source, row, c.level), { signature: true });
  }
  return choices;
}

function spellLevelPlan(c, sources, spells) {
  const levels = new Map();
  for (const source of sources) {
    const rows = spells.get(source.id);
    levels.set(source.id, { source, choices: spellPlanChoices(c, source, rows),
      learned: rows.filter((row) => row.gained === c.level && !row.historyUnassigned && !row.key.startsWith("shared:")) });
  }
  return levels;
}

function spellPlanAt(c, level) {
  if (level === 0) return new Map();
  const preview = { ...c, level };
  const sources = spellcastingSources(preview);
  return spellLevelPlan(preview, sources, effectiveSpellRecords(preview, sources));
}

const spellChoiceChanged = ({ gained, opened }) => gained > 0 || opened;

function spellLevelChanges(current, previous) {
  const ids = new Set([...current.keys(), ...previous.keys()]);
  return [...ids].flatMap((id) => {
    const now = current.get(id);
    const before = previous.get(id);
    const slots = spellRanks.map((rank) => (now?.source.slots[rank] ?? 0) - (before?.source.slots[rank] ?? 0));
    const previousChoices = new Map((before?.choices ?? []).map((choice) => [choice.key, choice]));
    const choices = (now?.choices ?? []).map((choice) => {
      const prior = previousChoices.get(choice.key);
      const gained = choice.perLevel ? choice.target : Math.max(0, choice.target - (prior?.target ?? 0));
      const opened = choice.missing > (prior?.missing ?? 0) || choice.history > (prior?.history ?? 0);
      return { ...choice, gained, opened };
    });
    const learned = now?.learned ?? [];
    const boundedSwap = now?.source.bounded && now.source.mode === "spontaneous" && before
      && spellRanks.slice(1).some((rank) => before.source.baseSlots[rank] && !now.source.baseSlots[rank]);
    return slots.some(Boolean) || learned.length || choices.some(({ gained, missing, history }) => gained || missing || history)
      || boundedSwap ? [{ source: now?.source ?? before.source, slots, choices, learned, boundedSwap }] : [];
  });
}

function canPrepareSpell(source, item, rank) {
  if (!item || !source.slots[rank]) return false;
  if (source.tradition && item.entry.traditions.length && !item.entry.traditions.includes(source.tradition) && !item.override) return false;
  if (source.allowed?.size && !source.allowed.has(spellNameKey(item.entry.name)) && !item.override) return false;
  return rank === 0 ? item.rank === 0 : item.rank > 0 && minimumSpellRank(item.entry) <= rank;
}

function canCastRepertoire(source, item, rank, level) {
  if (!item || !source.slots[rank] || rank === 0 || item.rank === 0) return false;
  if (source.tradition && item.entry.traditions.length && !item.entry.traditions.includes(source.tradition) && !item.override && !item.offList) return false;
  if (source.mode === "flexible") return minimumSpellRank(item.entry) <= rank;
  return item.rank === rank || isSignature(source, item, level) && minimumSpellRank(item.entry) <= rank;
}

function spellFocus(c, sources, spells) {
  const state = c.casting.focus[c.level] ?? { spent: 0, max: null, other: false };
  const known = sources.filter((source) => source.kind === "focus").flatMap((source) => spells.get(source.id) ?? []);
  const psychic = c.className === "Psychic";
  const psychicPoints = psychic ? c.level >= 5 ? 3 : 2 : 0;
  const animistPoints = c.className === "Animist" ? c.level >= 15 ? 3 : c.level >= 7 ? 2 : 1 : 0;
  const minimum = Math.max(psychicPoints, animistPoints,
    ["Bard", "Druid", "Magus", "Oracle", "Summoner", "Witch"].includes(c.className) ? 1 : 0);
  const count = new Set(known.filter((row) => !isCantrip(row.entry)).map((row) => row.id)).size;
  const max = state.max ?? Math.min(3, Math.max(minimum, count + psychicPoints));
  return { max, remaining: Math.max(0, max - state.spent), recovery: psychic && !state.other ? 2 : 1, known };
}

function checkSpellRequirement(term, c) {
  const wording = /^ability to cast (?:(\d+)(?:st|nd|rd|th)[- ](?:rank|level) )?(?:(arcane|divine|occult|primal) )?spells(?: from spell slots)?$/i;
  const match = term.match(wording);
  if (!match && term.toLowerCase() !== "spellcasting class feature") return null;
  const sources = spellcastingSources(c);
  const rank = match?.[1] == null ? 1 : Number(match[1]);
  const tradition = match?.[2]?.toLowerCase();
  const matchesTradition = (source) => !tradition || source.tradition === tradition;
  const hasSlots = sources.some((source) => ["class", "archetype", "manual"].includes(source.kind)
    && highestSpellSlot(source.slots) >= rank && matchesTradition(source));
  if (hasSlots || !match || match[1] || /from spell slots$/i.test(term)) return hasSlots;
  const spells = effectiveSpellRecords(c, sources);
  return sources.some((source) => source.kind !== "ritual" && matchesTradition(source)
    && (source.slots[0] > 0 || spells.get(source.id).length > 0)) || null;
}

function reviewCasting(c) {
  const issues = [];
  const approved = [];
  const sources = spellcastingSources(c);
  const spells = effectiveSpellRecords(c, sources);
  const earlierPlans = new Map([[c.level, spellLevelPlan(c, sources, spells)]]);
  const planAt = (level) => {
    if (!earlierPlans.has(level)) earlierPlans.set(level, spellPlanAt(c, level));
    return earlierPlans.get(level);
  };
  const add = (message, level = c.level, type = "review") => issues.push({ level, type, message });
  function reportMissing(source, choices, level) {
    const open = choices.filter(({ missing }) => missing).map(({ label, missing }) => `${label} (${missing} open)`);
    if (open.length) issues.push({ level, type: "incomplete", spells: true, message: `${source.label} — ${open.join(" · ")}` });
    const history = choices.filter((choice) => choice.history).map(({ label, history }) => `${label} (${history})`);
    if (history.length) issues.push({ level, type: "history", spells: true, message: `${source.label} — confirm learning levels for ${history.join(", ")}. The Forge export lists the spells at level ${c.foundry.level}.` });
  }
  let previous = new Map();
  for (let level = 1; level <= c.level; level++) {
    const current = planAt(level);
    for (const { source, choices } of spellLevelChanges(current, previous)) {
      if (!source.castingLocked) reportMissing(source, choices.filter(spellChoiceChanged), level);
    }
    previous = current;
  }
  for (const source of sources) {
    if (source.castingLocked) {
      if (source.state.spells.some((row) => row.gained <= c.level && (!row.removed || row.removed > c.level))) {
        add("Recorded Summoner spells become available with Basic Summoner Spellcasting.", c.level);
      }
      continue;
    }
    const rows = spells.get(source.id);
    const ordinary = !["focus", "ritual"].includes(source.kind);
    if (ordinary && !source.tradition) add(source.draconic ? "Choose your dragon exemplar’s tradition in Progression at level 1."
      : `${source.label}: choose a tradition.`, source.draconic ? 1 : c.level, "incomplete");
    if (source.id === "special:font" && !c.casting.font) add("Choose your cleric’s divine font.", 1, "incomplete");
    for (const item of rows.filter((row) => !row.automatic)) {
      if (item.override) {
        approved.push({ level: item.gained, subject: item.entry.name, reason: item.override, findings: [] });
        continue;
      }
      const acquired = source.kind === "archetype" && !item.historyUnassigned ? item.gained : c.level;
      const original = acquired === c.level ? source : planAt(acquired).get(source.id)?.source;
      const checks = !ordinary ? [] : !original || original.castingLocked ? ["This archetype had no spellcasting at that level."]
        : spellEligibility(item.entry, original, acquired, item.rank, item.offList).filter((reason) =>
          !reason.includes("cannot learn or prepare") || item.gained === acquired || source.kind === "archetype");
      for (const check of checks) issues.push({ level: acquired, type: "error", spells: true, message: `${item.entry.name} — ${check}` });
      if (["uncommon", "rare", "unique"].includes(item.entry.rarity)) add(`${item.entry.name} — confirm access.`, item.gained);
    }
    if (source.mode !== "spontaneous" || source.kind === "apparition") continue;
    const ranked = rows.filter((item) => item.rank);
    const ordinaryCantrips = rows.filter((item) => item.rank === 0);
    if (ordinaryCantrips.length > source.slots[0]) add(`${source.label}: more cantrips than the base repertoire allows.`);
    if (source.repertoire != null && ranked.length > source.repertoire) {
      add(`${source.label}: ${ranked.length} ranked spells exceed the base repertoire of ${source.repertoire}.`);
    } else if (!source.bounded && source.repertoire == null) {
      for (let rank = 1; rank <= 10; rank++) {
        const limit = rank === 10 && rankedRepertoireClasses.has(source.id) && source.baseSlots[rank] ? 2 : source.slots[rank];
        if (ranked.filter((item) => item.rank === rank).length > limit) {
          add(`${source.label}: review the number of rank ${rank} repertoire spells.`);
        }
      }
    }
    const signatures = ranked.filter((item) => isSignature(source, item, c.level));
    if (source.signatures === "rank" && new Set(signatures.map((item) => item.rank)).size !== signatures.length
      || Number.isInteger(source.signatures) && signatures.length > source.signatures) {
      add(`${source.label}: too many signature spells for this level.`, c.level, "error");
    }
  }
  return { issues, approved };
}

function normalizeCasting(raw) {
  const casting = {
    mode: castingModes.includes(raw?.mode) ? raw.mode : "",
    tradition: magicTraditions.includes(raw?.tradition) ? raw.tradition : "",
    font: ["heal", "harm"].includes(raw?.font) ? raw.font : "",
    limits: {}, entries: {}, focus: {},
  };
  const str = (value, max = 150) => typeof value === "string" ? value.slice(0, max) : "";
  const list = (value, max) => Array.isArray(value) ? value.slice(0, max) : [];
  const counts = (value) => spellRanks.map((rank) => value?.[rank] == null ? null : integer(value[rank], 0, 20));
  for (let level = 1; level <= 20; level++) {
    if (Array.isArray(raw?.limits?.[level])) casting.limits[level] = counts(raw.limits[level]);
    const focus = raw?.focus?.[level];
    if (focus) casting.focus[level] = { spent: integer(focus.spent, 0, 3),
      max: focus.max == null ? null : integer(focus.max, 0, 3), other: focus.other === true };
  }
  for (const [id, source] of Object.entries(raw?.entries ?? {}).slice(0, 70)) {
    if (!spellKeyPattern.test(id) || !source || typeof source !== "object") continue;
    const state = {
      mode: castingModes.includes(source.mode) || source.mode === "innate" && id.startsWith("manual:") ? source.mode : "",
      tradition: magicTraditions.includes(source.tradition) ? source.tradition : "",
      key: attributeKeys.includes(source.key) ? source.key : "",
      rank: source.rank == null ? null : integer(source.rank, 0, 4),
      label: str(source.label, 80), exemplar: str(source.exemplar, 80), eidolon: str(source.eidolon, 80),
      addedAt: integer(source.addedAt ?? 1, 1, 20),
      spells: list(source.spells, 250).filter((item) => item?.id && typeof item.key === "string").map((item) => ({
        id: str(item.id), key: str(item.key), gained: integer(item.gained, 1, 20), rank: integer(item.rank, 0, 10),
        historyUnassigned: item.historyUnassigned === true,
        removed: item.removed ? integer(item.removed, 1, 20) : 0,
        laterRemovals: [...new Set(list(item.laterRemovals, 20))]
          .filter((level) => Number.isInteger(level) && level > item.removed && level <= 20).sort((a, b) => a - b),
        replaces: str(item.replaces),
        override: str(item.override, 300),
        signatures: list(item.signatures, 20).filter(Boolean).map((event) => ({ level: integer(event.level, 1, 20), value: event.value === true }))
          .sort((a, b) => a.level - b.level),
      })), limits: {}, days: {},
    };
    for (let level = 1; level <= 20; level++) {
      if (Array.isArray(source.limits?.[level])) state.limits[level] = counts(source.limits[level]);
      const day = source.days?.[level];
      if (day) state.days[level] = {
        prepared: spellRanks.map((rank) => list(day.prepared?.[rank], 20).map((value) => str(value))),
        expended: spellRanks.map((rank) => list(day.expended?.[rank], 20).map((value) => value === true)),
        used: spellRanks.map((rank) => integer(day.used?.[rank], 0, 20)),
        collection: list(day.collection, 150).map((value) => str(value)),
      };
    }
    casting.entries[id] = state;
  }
  return casting;
}
