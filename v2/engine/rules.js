"use strict";

const ATTRIBUTES = {
  str: "Strength", dex: "Dexterity", con: "Constitution",
  int: "Intelligence", wis: "Wisdom", cha: "Charisma",
};
const SKILLS = {
  Acrobatics: "dex", Arcana: "int", Athletics: "str", Crafting: "int",
  Deception: "cha", Diplomacy: "cha", Intimidation: "cha", Medicine: "wis",
  Nature: "wis", Occultism: "int", Performance: "cha", Religion: "wis",
  Society: "int", Stealth: "dex", Survival: "wis", Thievery: "dex",
};
const RANKS = ["Untrained", "Trained", "Expert", "Master", "Legendary"];
const MILESTONES = [5, 10, 15, 20];
const magicTraditions = ["arcane", "divine", "occult", "primal"];
const castingModes = ["prepared", "spontaneous", "flexible"];
const ANCESTRIES = {
  Human: { hp: 8, speed: 25, boosts: [], free: 2, flaw: "" },
  Dwarf: { hp: 10, speed: 20, boosts: ["con", "wis"], free: 1, flaw: "cha" },
  Elf: { hp: 6, speed: 30, boosts: ["dex", "int"], free: 1, flaw: "con" },
};
const BACKGROUNDS = {
  Acolyte: { choices: ["int", "wis"], skill: "Religion", lore: "Scribing Lore", feat: "Student of the Canon" },
  Detective: { choices: ["int", "wis"], skill: "Society", lore: "Underworld Lore", feat: "Streetwise" },
  Farmhand: { choices: ["con", "wis"], skill: "Athletics", lore: "Farming Lore", feat: "Assurance (Athletics)" },
  Laborer: { choices: ["str", "con"], skill: "Athletics", lore: "Labor Lore", feat: "Hefty Hauler" },
};
const ARMOR = ["unarmored", "light", "medium", "heavy"];
const STAT_NAMES = {
  perception: "Perception", fort: "Fortitude", ref: "Reflex", will: "Will",
  classDC: "Class DC", spell: "Spell attack and DC", unarmored: "Unarmored",
  light: "Light armor", medium: "Medium armor", heavy: "Heavy armor",
};
const CLASSES = {
  Fighter: {
    hp: 10, keys: ["str", "dex"], skillChoices: ["Acrobatics", "Athletics"], skillCount: 3,
    ranks: { perception: [1, 1, 7], fort: [1, 1, 9], ref: [1, 1, 15],
      will: [1, 3], classDC: [1, 11, 19],
      unarmored: [1, 11, 17], light: [1, 11, 17], medium: [1, 11, 17], heavy: [1, 11, 17] },
  },
  Wizard: {
    hp: 6, keys: ["int"], skillChoices: ["Arcana"], skillCount: 2, spellKey: "int",
    ranks: { perception: [1, 11], fort: [1, 9], ref: [1, 5], will: [1, 1, 17],
      classDC: [1], spell: [1, 7, 15, 19], unarmored: [1, 13] },
  },
};

const attributeKeys = Object.keys(ATTRIBUTES);
const skillKeys = Object.keys(SKILLS);
const own = (object, key) => Object.hasOwn(object, key);
const skillName = (key) => skillKeys.find((name) => name.toLowerCase() === key);
const integer = (value, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(value) || 0)));
const proficiency = (level, rank) => rank ? level + rank * 2 : 0;
const signed = (value) => value >= 0 ? `+${value}` : String(value).replace("-", "−");
const mapKeys = (keys, makeValue) => Object.fromEntries(keys.map((key) => [key, makeValue(key)]));
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

function newCharacter() {
  return {
    id: makeId(), name: "", player: "", heritage: "", heritageId: "", level: 1,
    ancestry: "Human", background: "", className: "",
    customAncestry: "", customBackground: "", customClass: "",
    ancestryHP: 8, baseSpeed: 25, classHP: 8, hpAdjustment: 0, speedAdjustment: 0,
    ancestryMode: "printed", ancestryFixed: ["", ""], ancestryFlaw: "", ancestryFreeCount: 2,
    ancestryBoosts: ["", "", "", "", "", ""], backgroundBoosts: ["", "", "", "", "", ""], classKey: "",
    freeBoosts: ["", "", "", ""],
    milestoneBoosts: mapKeys(MILESTONES, () => ["", "", "", ""]),
    eidolonBoosts: mapKeys(MILESTONES, () => ["", "", "", ""]),
    rankOverrides: {}, saveAdjustments: {}, classSkill: "", skillTraining: [], skillEntries: {}, lore: [],
    spellKey: "", armorCategory: "unarmored", armorItem: 0, dexCap: null,
    shieldRaised: false, shieldBonus: 2, acAdjustment: 0,
    hp: null, tempHP: 0, dying: 0, wounded: 0, hero: 1, xp: 0, conditions: "",
    strikes: [], feats: "", equipment: "", spells: "", notes: "", roadmap: {},
    campaign: { freeArchetype: false, waiveDedication: false },
    casting: normalizeCasting(),
    foundry: null,
  };
}

function ancestryProfile(c) {
  const fromCatalog = ancestryEntry(c)?.profile;
  const custom = {
    hp: c.ancestryHP, speed: c.baseSpeed, boosts: [...new Set(c.ancestryFixed.filter(Boolean))],
    flaw: c.ancestryFlaw, free: c.ancestryFreeCount,
  };
  const ancestry = fromCatalog
    ? { ...fromCatalog, boosts: fromCatalog.groups.filter((group) => group.length === 1).flat(),
      choices: fromCatalog.groups.filter((group) => group.length > 1) }
    : own(ANCESTRIES, c.ancestry) ? ANCESTRIES[c.ancestry] : custom;
  if (c.ancestryMode === "alternate") return { ...ancestry, boosts: [], flaws: [], choices: [attributeKeys, attributeKeys] };
  return {
    ...ancestry,
    flaws: ancestry.flaws ?? (ancestry.flaw ? [ancestry.flaw] : []),
    choices: ancestry.choices ?? Array(ancestry.free).fill(attributeKeys),
  };
}

function characterClass(c) {
  const profile = classEntry(c)?.profile;
  const preset = own(CLASSES, c.className) ? CLASSES[c.className] : null;
  if (!profile) return preset ?? { hp: c.classHP, keys: attributeKeys, ranks: {} };
  const ranks = profile.ranks;
  const fixedCasterKeys = { Champion: "cha", Cleric: "wis", Magus: "int", Ranger: "wis", Summoner: "cha" };
  const spellKey = ranks.spell?.length ? fixedCasterKeys[c.className]
    ?? (profile.keys.length === 1 ? profile.keys[0] : c.classKey) : undefined;
  const featureKeys = automaticEntriesAt(c, 1).flatMap((entry) => entry.facts?.keys ?? []);
  const keys = [...new Set([...profile.keys, ...featureKeys])].filter((key) => own(ATTRIBUTES, key));
  return {
    hp: profile.hp, keys: keys.length ? keys : attributeKeys,
    skillChoices: preset?.skillChoices ?? [], skillCount: profile.extraSkills,
    skills: profile.skills.map(skillName).filter(Boolean), spellKey: preset?.spellKey ?? spellKey,
    ranks: preset?.ranks ?? {}, catalogRanks: ranks,
  };
}

function characterBackground(c) {
  const entry = backgroundEntry(c);
  const profile = entry?.profile;
  const preset = own(BACKGROUNDS, c.background) ? BACKGROUNDS[c.background] : null;
  if (!profile) return {
    groups: [preset?.choices ?? attributeKeys, attributeKeys],
    skills: preset ? [preset.skill] : [], lore: preset ? [preset.lore] : [], feat: preset?.feat,
  };
  return {
    groups: profile.groups, skills: profile.skills.map(skillName).filter(Boolean),
    lore: profile.lore.map((name) => / lore$/i.test(name) ? name : `${name} Lore`),
    feat: grantEntries(entry).map((grant) => grant.name).join(", "),
  };
}

function getAttributes(c) {
  const values = mapKeys(attributeKeys, () => 0);
  const partials = new Set();
  const pending = [];
  if (!c.background || c.background === "Custom" && !c.customBackground.trim()) pending.push("a background");
  if (c.ancestry === "Custom" && !c.customAncestry.trim()) pending.push("an ancestry name");
  if (!c.className) pending.push("a class");
  else if (c.className === "Custom" && !c.customClass.trim()) pending.push("a class name");
  const ap = ancestryProfile(c);
  for (const key of ap.flaws) if (own(ATTRIBUTES, key)) values[key] -= 1;
  function apply(label, choices, allowed, fixed = []) {
    const selected = [...fixed];
    for (const [index, key] of choices.entries()) {
      if (allowed[index].includes(key) && !selected.includes(key)) selected.push(key);
    }
    if (selected.length < choices.length + fixed.length) pending.push(label);
    for (const key of selected) {
      if (values[key] >= 4 && !partials.has(key)) partials.add(key);
      else {
        values[key] += 1;
        partials.delete(key);
      }
    }
  }
  const supplied = (groups, values) => groups.map((group, index) => group.length === 1 ? group[0] : values[index] ?? "");
  apply("ancestry boosts", supplied(ap.choices, c.ancestryBoosts), ap.choices, ap.boosts);
  const backgroundGroups = characterBackground(c).groups;
  apply("background boosts", supplied(backgroundGroups, c.backgroundBoosts), backgroundGroups);
  if (c.className) apply("class boost", [c.classKey], [characterClass(c).keys]);
  apply("four free boosts", c.freeBoosts, Array(4).fill(attributeKeys));
  for (const level of MILESTONES.filter((level) => c.level >= level)) {
    apply(`level ${level} boosts`, c.milestoneBoosts[level], Array(4).fill(attributeKeys));
  }
  return { values, partials, pending };
}

function defaultRank(c, stat, abilities = activeAbilities(c)) {
  const profile = characterClass(c);
  const progression = profile.catalogRanks?.[stat] ?? [];
  let rank = (profile.ranks[stat] ?? []).filter((level) => c.level >= level).length;
  for (let index = 0; index < progression.length; index += 2) {
    if (progression[index] <= c.level) rank = Math.max(rank, progression[index + 1]);
  }
  for (const { entry } of abilities) rank = Math.max(rank, entry.facts?.ranks?.[stat] ?? 0);
  return rank;
}

function skillGrants(c) {
  const profile = characterClass(c);
  const background = characterBackground(c);
  const skills = new Set([...background.skills, ...profile.skills ?? [], ...draconicBloodlineSkills(c)]);
  const classSkill = profile.skillChoices?.length === 1 ? profile.skillChoices[0] : c.classSkill;
  if (profile.skillChoices?.includes(classSkill)) skills.add(classSkill);
  for (const { entry } of activeAbilities({ ...c, level: 1 })) {
    for (const [key, rank] of Object.entries(entry.facts?.skills ?? {})) {
      const name = skillName(key);
      if (name && rank) skills.add(name);
    }
  }
  for (const skill of c.skillTraining) skills.add(skill);
  return skills;
}

function startingSkillChoices(c) {
  const profile = characterClass(c);
  const granted = skillGrants({ ...c, skillTraining: [] });
  const classSkill = profile.skillChoices?.length === 1 ? profile.skillChoices[0] : c.classSkill;
  const classSkills = new Set([...(profile.skills ?? []), ...draconicBloodlineSkills(c), classSkill]);
  const overlaps = characterBackground(c).skills.filter((name) => classSkills.has(name)).length;
  const chosen = c.skillTraining.filter((name) => !granted.has(name));
  const required = profile.skillCount === undefined ? null
    : Math.max(0, profile.skillCount + getAttributes({ ...c, level: 1 }).values.int) + overlaps;
  return { chosen, granted, required };
}

function skillBaseRank(c, name, trained = skillGrants(c)) {
  if (!name.startsWith("Lore: ")) return trained.has(name) ? 1 : 0;
  const lore = name.slice(6);
  return Math.max(c.lore.find((entry) => entry.name === lore)?.rank ?? 0, Number(characterBackground(c).lore.includes(lore)));
}

function effectiveSkillRank(c, name, trained = skillGrants(c)) {
  const base = skillBaseRank(c, name, trained);
  return c.skillEntries[name]?.rank ?? activeSkillIncreases(c, base, name);
}

function sheetStats(c) {
  const attrs = getAttributes(c);
  const ap = ancestryProfile(c);
  const profile = characterClass(c);
  const abilities = activeAbilities(c);
  const { values } = attrs;
  const defaultRanks = mapKeys(Object.keys(STAT_NAMES), (stat) => defaultRank(c, stat, abilities));
  const rank = (stat) => c.rankOverrides[stat] ?? defaultRanks[stat];
  const check = (stat, key) => (values[key] ?? 0) + proficiency(c.level, rank(stat)) + (c.saveAdjustments[stat] ?? 0);
  const casting = spellcastingSources(c, abilities);
  const primaryCasting = casting.find((entry) => !entry.castingLocked && ["class", "archetype", "manual"].includes(entry.kind));
  const spellKey = primaryCasting?.key || c.spellKey || profile.spellKey;
  const activeKey = profile.keys.includes(c.classKey) ? c.classKey : "";
  const spellRank = primaryCasting?.proficiency ?? rank("spell");
  const spellAttack = spellKey ? (values[spellKey] ?? 0) + proficiency(c.level, spellRank) + (c.saveAdjustments.spell ?? 0) : null;
  const unique = new Map(abilities.filter(({ entry }) => entry.facts).map(({ entry }) => [entry.name, entry.facts]));
  let extraHP = 0;
  let extraSpeed = 0;
  for (const facts of unique.values()) {
    extraHP += (facts.hpPerLevel ?? 0) * c.level;
    extraSpeed += facts.landSpeed ?? 0;
  }
  const maxHP = Math.max(1, ap.hp + c.level * (profile.hp + values.con) + extraHP + c.hpAdjustment);
  const ac = 10 + Math.min(values.dex, c.dexCap ?? Infinity) + proficiency(c.level, rank(c.armorCategory))
    + c.armorItem + c.acAdjustment + (c.shieldRaised ? c.shieldBonus : 0);
  return {
    ...attrs, maxHP, hp: Math.min(c.hp ?? maxHP, maxHP), ac, classDC: activeKey ? 10 + check("classDC", activeKey) : null,
    speed: Math.max(0, ap.speed + c.speedAdjustment + extraSpeed), defaultRanks, abilities, casting,
    perception: check("perception", "wis"), fort: check("fort", "con"),
    ref: check("ref", "dex"), will: check("will", "wis"),
    spellAttack, spellDC: spellAttack === null ? null : 10 + spellAttack,
  };
}

function skillModifier(c, stats, skill) {
  return stats.values[skill.attribute] + proficiency(c.level, skill.rank) + skill.adjustment;
}

function strikeModifiers(c, stats, strike) {
  const attack = skillModifier(c, stats, strike);
  const penalty = strike.agile ? 4 : 5;
  return [attack, attack - penalty, attack - 2 * penalty];
}

function changeHP(c, kind, amount) {
  const { hp, maxHP } = sheetStats(c);
  if (kind === "damage") {
    const absorbed = Math.min(amount, c.tempHP);
    c.tempHP -= absorbed;
    c.hp = Math.max(0, hp - (amount - absorbed));
  } else {
    c.hp = Math.min(maxHP, hp + amount);
  }
}

function normalizeCharacter(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid character.");
  const c = newCharacter();
  const string = (value, max = 200) => typeof value === "string" ? value.slice(0, max) : "";
  const choice = (value, choices, fallback = "") => choices.includes(value) ? value : fallback;
  const attr = (value) => choice(value, attributeKeys);
  const array = (value) => Array.isArray(value) ? value : [];
  const boosts = (value, count) => Array.from({ length: count }, (_, i) => attr(array(value)[i]));
  const ranks = (value) => integer(value, 0, 4);
  const adjustment = (value) => integer(value, -99, 99);
  const entry = (row) => ({ rank: ranks(row?.rank), adjustment: adjustment(row?.adjustment) });
  const rows = (value) => array(value).slice(0, 100).filter((row) => row && typeof row === "object");
  for (const key of Object.keys(c)) {
    if (typeof c[key] === "string" && typeof raw[key] === "string") c[key] = string(raw[key], 20000);
  }
  c.id = string(raw.id) || c.id;
  c.ancestry = choice(c.ancestry, [...catalogNames("ancestry", Object.keys(ANCESTRIES)), "Custom"], "Human");
  c.background = choice(c.background, [...catalogNames("background", Object.keys(BACKGROUNDS)), "Custom"]);
  c.className = choice(c.className, [...catalogNames("class", Object.keys(CLASSES)), "Custom"]);
  c.ancestryMode = choice(c.ancestryMode, ["printed", "alternate"], "printed");
  c.armorCategory = choice(c.armorCategory, ARMOR, "unarmored");
  c.ancestryFlaw = attr(c.ancestryFlaw);
  c.classKey = attr(c.classKey);
  c.spellKey = attr(c.spellKey);
  c.classSkill = choice(c.classSkill, skillKeys);
  c.skillTraining = [...new Set(array(raw.skillTraining).filter((skill) => skillKeys.includes(skill)))];
  for (const [key, min, max] of [
    ["level", 1, 20], ["ancestryHP", 1, 40], ["baseSpeed", 0, 200], ["classHP", 1, 30],
    ["ancestryFreeCount", 0, 2], ["hpAdjustment", -999, 999], ["speedAdjustment", -200, 200],
    ["armorItem", 0, 20], ["shieldBonus", 0, 20], ["acAdjustment", -99, 99],
    ["tempHP", 0, 9999], ["dying", 0, 20], ["wounded", 0, 20], ["hero", 0, 3], ["xp", 0, 999999],
  ]) c[key] = integer(raw[key] ?? c[key], min, max);
  c.dexCap = raw.dexCap == null ? null : integer(raw.dexCap, 0, 20);
  c.hp = raw.hp == null ? null : integer(raw.hp, 0, 9999);
  c.shieldRaised = raw.shieldRaised === true;
  c.ancestryFixed = boosts(raw.ancestryFixed, 2);
  c.ancestryBoosts = boosts(raw.ancestryBoosts, 6);
  c.backgroundBoosts = boosts(raw.backgroundBoosts, 6);
  c.freeBoosts = boosts(raw.freeBoosts, 4);
  c.milestoneBoosts = mapKeys(MILESTONES, (level) => boosts(raw.milestoneBoosts?.[level], 4));
  c.eidolonBoosts = mapKeys(MILESTONES, (level) => boosts(raw.eidolonBoosts?.[level], 4));
  for (const stat of Object.keys(STAT_NAMES)) {
    if (raw.rankOverrides?.[stat] != null) c.rankOverrides[stat] = ranks(raw.rankOverrides[stat]);
    if (raw.saveAdjustments?.[stat] != null) c.saveAdjustments[stat] = adjustment(raw.saveAdjustments[stat]);
  }
  for (const skill of skillKeys) {
    if (raw.skillEntries?.[skill] != null) c.skillEntries[skill] = {
      rank: raw.skillEntries[skill].rank == null ? null : ranks(raw.skillEntries[skill].rank),
      adjustment: adjustment(raw.skillEntries[skill].adjustment),
    };
  }
  c.lore = rows(raw.lore).map((row) => ({ ...entry(row), name: string(row.name) }));
  c.strikes = rows(raw.strikes).map((row) => ({
    ...entry(row), name: string(row.name), attribute: attr(row.attribute) || "str",
    damage: string(row.damage), agile: row.agile === true,
  }));
  c.heritageId = string(raw.heritageId);
  c.roadmap = normalizeRoadmap(raw.roadmap);
  c.campaign.freeArchetype = raw.campaign?.freeArchetype === true;
  c.campaign.waiveDedication = raw.campaign?.waiveDedication === true;
  c.casting = normalizeCasting(raw.casting);
  c.foundry = normalizeFoundrySnapshot(raw.foundry);
  const classId = String(c.className).toLowerCase();
  if (!raw.casting?.entries && spellClasses[classId] && Object.keys(c.casting.limits).length) {
    const state = ensureSpellcastingState(c, `class:${classId}`);
    state.limits = mapKeys(Object.keys(c.casting.limits), (level) => c.casting.limits[level].map((count) => count || null));
  }
  return c;
}
