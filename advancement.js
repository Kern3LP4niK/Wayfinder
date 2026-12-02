"use strict";

const bundledCatalog = globalThis.WAYFINDER_CATALOG ?? { revision: "", items: [] };
const catalog = { ...bundledCatalog, items: [...bundledCatalog.items, ...remasteredSummonerFeats(bundledCatalog.items)] };
const catalogById = new Map(catalog.items.map((entry) => [entry.id, entry]));
const catalogIdentity = new Map();
const catalogTypes = new Map();
const catalogTags = new Map();

for (const entry of catalog.items) {
  const key = `${entry.kind}/${entry.name}`;
  const known = catalogIdentity.get(key);
  if (!known || entry.remaster && !known.remaster) catalogIdentity.set(key, entry);
  if (!catalogTypes.has(entry.kind)) catalogTypes.set(entry.kind, []);
  catalogTypes.get(entry.kind).push(entry);
  for (const tag of entry.tags ?? []) {
    if (!catalogTags.has(tag)) catalogTags.set(tag, []);
    catalogTags.get(tag).push(entry);
  }
}

const findCatalogName = (kind, name) => catalogIdentity.get(`${kind}/${name}`);
const catalogNames = (kind, defaults) =>
  [...new Set([...defaults, ...(catalogTypes.get(kind) ?? []).map((entry) => entry.name)])].sort((a, b) => a.localeCompare(b));
const classEntry = (c) => findCatalogName("class", c.className);
const ancestryEntry = (c) => findCatalogName("ancestry", c.ancestry);
const backgroundEntry = (c) => findCatalogName("background", c.background);
const heritageEntry = (c) => catalogById.get(c.heritageId);
const slotLabels = {
  ancestry: "Ancestry feat", class: "Class feat", general: "General feat", skill: "Skill feat", archetype: "Free Archetype feat",
};
const defaultSchedules = {
  ancestry: [1, 5, 9, 13, 17],
  class: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20],
  general: [3, 7, 11, 15, 19],
  skill: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20],
  increases: [3, 5, 7, 9, 11, 13, 15, 17, 19],
};
const beforeClassSchedule = { ...defaultSchedules, class: [], skill: [], increases: [] };

function advancementSchedule(c) {
  if (!c.className) return beforeClassSchedule;
  const profile = classEntry(c)?.profile;
  if (profile?.schedule) return profile.schedule;
  if (c.className === "Fighter") return { ...defaultSchedules, class: [1, ...defaultSchedules.class] };
  return defaultSchedules;
}

function featSlots(c, level) {
  const schedule = advancementSchedule(c);
  return Object.keys(slotLabels).flatMap((kind) =>
    (kind === "archetype" ? c.campaign.freeArchetype && level % 2 === 0 ? [level] : [] : schedule[kind])
      .filter((step) => step === level).map((_, index) => ({
      id: index ? `${kind}-${index + 1}` : kind,
      kind,
      label: slotLabels[kind],
    })));
}

const isArchetypeFeat = (entry) => entry?.kind === "feat" && (entry.traits.includes("archetype")
  || ["archetype", "class-archetype"].includes(entry.category));
const isDedication = (entry) => isArchetypeFeat(entry) && entry.traits.includes("dedication");
const archetypeGroup = (entry) => entry?.path?.match(/^packs\/feats\/archetype\/([^/]+)\//)?.[1] ?? "";
const isSummonerDedication = (entry) => archetypeGroup(entry) === "summoner" && isDedication(entry);

function summonerDragonEidolon(c, entry) {
  if (!isSummonerDedication(entry)) return null;
  const state = spellcastingState(c, "archetype:summoner");
  const name = state.eidolon.trim();
  const attribute = /^cunning dragon$/i.test(name) ? "dex" : /^marauding dragon$/i.test(name) ? "str" : "";
  if (!attribute && !(entry.remaster && /^dragon(?: eidolon)?$/i.test(name))) return null;
  const tradition = entry.remaster ? state.tradition : "arcane";
  return { name, attribute, tradition, skills: [traditionSkill[tradition], "Intimidation"].filter(Boolean) };
}

function summonerFeatVersion(entry, remaster) {
  if (archetypeGroup(entry) !== "summoner") return undefined;
  if (entry.remaster === remaster) return entry;
  return catalogById.get(remaster ? `${entry.id}-remaster` : entry.id.replace(/-remaster$/, ""));
}

function featSlotMatch(entry, slot) {
  if (entry.kind !== "feat") return false;
  if (slot === "general") return entry.category === "general" || entry.category === "skill" && !isArchetypeFeat(entry);
  if (slot === "archetype") return isArchetypeFeat(entry) && entry.category !== "skill" && !entry.traits.includes("skill");
  if (slot === "class") return ["class", "archetype", "class-archetype"].includes(entry.category)
    && !(isArchetypeFeat(entry) && entry.traits.includes("skill"));
  return entry.category === slot;
}

function skillIncreaseCount(c, level) {
  return advancementSchedule(c).increases.filter((step) => step === level).length;
}

const maximumSkillRank = (level) => level >= 15 ? 4 : level >= 7 ? 3 : 2;

function bonusTrainingCount(c, level) {
  if (level < 2 || !MILESTONES.includes(level)) return 0;
  const before = getAttributes({ ...c, level: level - 1 }).values.int;
  const after = getAttributes({ ...c, level }).values.int;
  return Math.max(0, after - before);
}

function activeSkillIncreases(c, baseRank, skill, abilities = activeAbilities(c), multiclass = multiclassSkillPlan(c, abilities)) {
  let rank = baseRank;
  const grants = new Map();
  for (const { entry, gained } of abilities) {
    const value = managesDedicationTraining(c, entry) ? 0 : entry.facts?.skills?.[skill.toLowerCase()];
    if (value) grants.set(gained, Math.max(value, grants.get(gained) ?? 0));
  }
  for (const { gained, granted, improved } of multiclass.values()) {
    const value = improved[skill] ?? (granted.includes(skill) ? 1 : 0);
    if (value) grants.set(gained, Math.max(value, grants.get(gained) ?? 0));
  }
  const examinesBonus = !skill.startsWith("Lore: ");
  const lore = examinesBonus ? null : grantedLore(c, abilities).find((option) => option.name === skill.slice(6));
  for (let level = 1; level <= c.level; level++) {
    const row = c.roadmap[level];
    rank = Math.max(rank, grants.get(level) ?? 0);
    const entries = abilities.filter((ability) => ability.gained === level).map(({entry}) => entry);
    for (const entry of entries) {
      for (const choice of catalogChoiceSpecs(entry)) {
        if (choice.skillRank && selectedSkill(c, entry, choice, level) === skill) rank = Math.max(rank, choice.skillRank);
      }
    }
    if (lore && lore.level <= level) rank = Math.max(rank, level >= 15 ? 4 : level >= 7 ? 3 : level >= 3 ? 2 : 1);
    for (const grant of row?.extraGrants ?? []) {
      const source = entries.find((entry) => entry.id === grant.source);
      if (grant.value !== skill || !source || grant.kind === "training" && managesDedicationTraining(c, source)
          || grant.kind === "increase" && isMulticlassSkillMastery(source)) continue;
      if (grant.kind === "training") rank = Math.max(rank, 1);
      if (grant.kind === "increase" && rank < maximumSkillRank(level)) rank++;
    }
    if (examinesBonus && row?.bonusSkills?.includes(skill) && row.bonusSkills.indexOf(skill) < bonusTrainingCount(c, level)) rank = Math.max(rank, 1);
    const skills = row?.skills ?? [];
    for (const choice of skills.slice(0, skillIncreaseCount(c, level))) {
      if (choice === skill && rank < maximumSkillRank(level)) rank++;
    }
    if (level === c.foundry?.level) rank = Math.max(rank, c.foundry.skills[skill] ?? 0);
  }
  return rank;
}

function grantEntries(entry, maxLevel = 1, exact = false) {
  return (entry?.grants ?? []).filter((grant) => exact ? grant.level === maxLevel : grant.level <= maxLevel)
    .map((grant) => catalogById.get(grant.id)
      ?? (grant.name ? { name: grant.name, kind: "feature", traits: [], level: grant.level } : null))
    .filter(Boolean);
}

function identityGrants(c) {
  return [ancestryEntry(c), heritageEntry(c), backgroundEntry(c)].flatMap((entry) => grantEntries(entry));
}

const featureChoiceKey = (entry, choice) => `${entry.id}:${choice.flag}`;

function catalogChoiceSpecs(entry) {
  let choices = [...entry.choices ?? []];
  if (entry.kind !== "feat") return choices;
  choices = multiclassChoices(entry, choices);
  if (entry.name === "Skill Training" && !choices.some((choice) => choice.skillRank)) {
    choices.push({ flag: "skill", skillRank: 1, newSkill: true });
  }
  if (entry.name === "Natural Ambition" && !choices.some((choice) => choice.flag === "naturalAmbition")) {
    choices.push({ flag: "naturalAmbition", featCategory: "class", maxLevel: 1, ownClass: true });
  }
  if (entry.name === "General Training" && !choices.some((choice) => choice.featCategory === "general")) {
    choices.push({ flag: "generalTraining", featCategory: "general", maxLevel: 1 });
  }
  if (entry.name === "Multitalented" && !choices.some((choice) => choice.featCategory)) {
    choices.push({ flag: "multitalented", featCategory: "archetype", maxLevel: 2, multiclass: true, waiveDedication: true });
  }
  if (entry.name === "Assurance") choices.push({ flag: "skill", trainedSkill: true });
  if (entry.name === "Arcane Evolution") choices.push({ flag: "skill", skillRank: 1, newSkill: true });
  if (entry.name === "First World Magic") choices.push({ flag: "cantrip", innate: "primal", label: "Primal innate cantrip" });
  if (entry.name === "Additional Lore") choices.push({ flag: "additionalLore", lore: true });
  return choices;
}

function selectedSkill(c, entry, choice, level) {
  const name = c.roadmap[level]?.features[featureChoiceKey(entry, choice)];
  return skillKeys.includes(name) && (!choice.skills || choice.skills.includes(name.toLowerCase())) ? name : "";
}

function grantedLore(c, abilities = activeAbilities(c)) {
  const lore = new Map();
  for (const { entry, gained } of abilities) {
    for (const choice of catalogChoiceSpecs(entry).filter((choice) => choice.lore)) {
      const input = c.roadmap[gained]?.features[featureChoiceKey(entry, choice)]?.trim();
      if (!input) continue;
      const name = / lore$/i.test(input) ? input : `${input} Lore`;
      if (!lore.has(name)) lore.set(name, { name, level: gained });
    }
  }
  return [...lore.values()];
}

function featureOptions(choice) {
  if (choice.deity) return catalogTypes.get("deity") ?? [];
  if (choice.innate) return (catalogTypes.get("spell") ?? []).filter((entry) =>
    spellKind(entry) === "normal" && isCantrip(entry) && entry.traditions.includes(choice.innate));
  const list = choice.ids
    ? choice.ids.map((id) => catalogById.get(id)).filter(Boolean)
    : (catalogTags.get(choice.tags?.[0]) ?? []).filter((entry) => choice.tags.every((tag) => entry.tags.includes(tag)));
  const names = new Map();
  for (const entry of list) {
    if (choice.subclass && entry.kind !== "feature") continue;
    if (!names.has(entry.name) || entry.remaster) names.set(entry.name, entry);
  }
  return [...names.values()];
}

function matchesGrantedFeat(c, entry, choice, level) {
  const limit = choice.halfLevel ? Math.floor(level / 2) : level;
  if (entry?.kind !== "feat" || (entry.level ?? 0) > Math.min(choice.maxLevel ?? 20, limit)) return false;
  if (choice.classTrait === "summoner" && entry.traits.includes("tandem")) return false;
  if (choice.multiclass) return isDedication(entry) && entry.traits.includes("multiclass");
  if (choice.classTrait) return entry.category === "class" && entry.traits.includes(choice.classTrait);
  if (choice.ownClass) return entry.category === "class" && !isArchetypeFeat(entry) && entry.traits.includes(slug(c.className));
  return !choice.featCategory || featSlotMatch(entry, choice.featCategory);
}

function expandGrants(c, entries, level) {
  const seen = new Set();
  const chosen = c.roadmap[level]?.features ?? {};
  const result = [];
  function add(entry) {
    if (!entry) return;
    const key = entry.id ?? entry.name;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(entry);
    grantEntries(entry).forEach(add);
    if (multiclassProfile(entry) && archetypeGroup(entry) === "inventor") add(findCatalogName("feat", "Inventor"));
    for (const choice of catalogChoiceSpecs(entry)) {
      const key = featureChoiceKey(entry, choice);
      const id = chosen[key];
      if (!id) continue;
      if (choice.featCategory) {
        const option = catalogById.get(id);
        if (matchesGrantedFeat(c, option, choice, level) || c.roadmap[level]?.waivers[key]?.entry === id) add(option);
      } else if (!choice.referenceOnly && !choice.skillRank && !choice.trainedSkill && !choice.lore && !choice.innate) {
        add(featureOptions(choice).find((option) => option.id === id));
      }
    }
    for (const grant of c.roadmap[level]?.extraGrants ?? []) {
      if (grant.kind === "feat" && grant.source === entry.id) add(catalogById.get(grant.value));
    }
  }
  entries.forEach(add);
  return result;
}

function automaticEntriesAt(c, level) {
  return expandGrants(c, [
    ...(level === 1 ? identityGrants(c) : []),
    ...grantEntries(classEntry(c), level, true),
  ], level);
}

function planEntriesAt(c, level) {
  const step = c.roadmap[level];
  if (!step) return [];
  const grants = [...featSlots(c, level).map(({ id }) => step.slots[id]).filter(Boolean), ...step.extras];
  return expandGrants(c, grants.map((id) => catalogById.get(id)
    ?? { id, name: "Unavailable catalog entry", kind: "unknown", level, traits: [] }), level);
}

function activeAbilities(c) {
  const rows = [];
  for (let level = 1; level <= c.level; level++) {
    for (const entry of [...automaticEntriesAt(c, level), ...planEntriesAt(c, level)]) rows.push({ entry, gained: level });
  }
  const seen = new Set();
  return rows.filter(({ entry }) => {
    const key = entry.id ?? entry.name;
    if (seen.has(key) && !repeatableFeat(entry)) return false;
    seen.add(key);
    return true;
  });
}

function repeatableFeat(entry) {
  return entry.kind === "feat" && /(?:select|take|gain) this feat (?:more than once|multiple times|again|up to|a second)/i.test(entry.description ?? "");
}

function normalizeRoadmap(input) {
  const output = {};
  for (let level = 1; level <= 20; level++) {
    const row = input?.[level];
    if (!row || typeof row !== "object") continue;
    const clean = (value, size) => typeof value === "string" ? value.slice(0, size) : "";
    const list = (items, limit, size) => Array.isArray(items)
      ? items.slice(0, limit).map((item) => clean(item, size)) : [];
    const slots = {};
    for (const key of Object.keys(slotLabels)) {
      for (const slot of [key, `${key}-2`, `${key}-3`]) {
        const id = clean(row.slots?.[slot], 150);
        if (id) slots[slot] = id;
      }
    }
    const features = Object.fromEntries(Object.entries(row.features ?? {}).slice(0, 120)
      .filter(([key, value]) => /^[a-z-]+\/[a-zA-Z0-9]{16}(?:-remaster)?:[A-Za-z0-9_-]{1,60}$/.test(key) && typeof value === "string")
      .map(([key, value]) => [key, clean(value, 150)]));
    output[level] = {
      slots, skills: list(row.skills, 5, 80),
      bonusSkills: list(row.bonusSkills, 6, 80), languages: list(row.languages, 20, 80).map(languageKey), features,
      waivers: Object.fromEntries(Object.entries(row.waivers ?? {}).slice(0, 160)
        .filter(([key, value]) => /^[A-Za-z0-9_:/-]{1,125}$/.test(key) && typeof value?.entry === "string")
        .map(([key, value]) => [key, { entry: clean(value.entry, 150), note: clean(value.note, 500) }])),
      extraGrants: Array.isArray(row.extraGrants) ? row.extraGrants.slice(0, 50)
        .filter((grant) => grant && /^[A-Za-z0-9-]{1,80}$/.test(grant.id) && ["training", "increase", "feat"].includes(grant.kind))
        .map((grant) => ({ id: grant.id, kind: grant.kind, source: clean(grant.source, 150), value: clean(grant.value, 150) })) : [],
      extras: [...new Set(list(row.extras, 100, 150).filter(Boolean))],
      note: clean(row.note, 5000),
    };
  }
  return output;
}

function planStep(c, level) {
  c.roadmap[level] ??= blankPlanStep();
  return c.roadmap[level];
}

function blankPlanStep() {
  return { slots: {}, skills: [], bonusSkills: [], languages: [], features: {}, waivers: {}, extraGrants: [], extras: [], note: "" };
}
