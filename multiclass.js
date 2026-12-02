"use strict";

const traditionSkill = { arcane: "Arcana", divine: "Religion", occult: "Occultism", primal: "Nature" };
const multiclassProfiles = {
  alchemist: { fixed: ["Crafting"], manual: "Record the four additional formulas from Alchemist Dedication." },
  animist: { choice: ["apparition", "Apparition", "animist-apparition"], manual: "Track the selected apparition’s skills and rank while attuned." },
  barbarian: { fixed: ["Athletics"], choice: ["instinct", "Instinct", "barbarian-instinct"] },
  bard: { fixed: ["Occultism", "Performance"], choice: ["dedicationMuse", "Muse", "bard-muse"] },
  champion: { fixed: ["Religion"], choice: ["cause", "Cause", "champion-cause"], deity: true, manual: "Confirm the deity permits the chosen cause and sanctification." },
  cleric: { fixed: ["Religion"], deity: true },
  druid: { fixed: ["Nature"], choice: ["order", "Druidic order", "druid-order"], associated: true },
  exemplar: { choice: ["ikon", "Ikon", "exemplar-ikon"], grantsChoice: true },
  fighter: { oneOf: ["Acrobatics", "Athletics"] },
  gunslinger: { choice: ["way", "Gunslinger way", "gunslinger-way"], associated: true },
  inventor: { fixed: ["Crafting"], noReplacements: true, choice: ["innovation", "Innovation", "inventor-innovation"],
    manual: "Record the innovation’s base equipment or construct details." },
  investigator: { fixed: ["Society"], extra: 1 },
  kineticist: { fixed: ["Nature"], choice: ["elementOne", "Kinetic element", "kineticist-kinetic-gate"] },
  magus: { fixed: ["Arcana"] },
  monk: { oneOf: ["Acrobatics", "Athletics"] },
  oracle: { fixed: ["Religion"], choice: ["mystery", "Mystery", "oracle-mystery"], associated: true },
  psychic: { fixed: ["Occultism"], choice: ["consciousMind", "Conscious mind", "psychic-conscious-mind"] },
  ranger: { fixed: ["Survival"] },
  rogue: { oneOf: ["Stealth", "Thievery"], skillFlag: "rogueDedication", extra: 1, bonusFeat: true },
  sorcerer: { choice: ["bloodline", "Bloodline", "sorcerer-bloodline"], associated: true },
  summoner: {},
  swashbuckler: { fixed: [], choice: ["style", "Swashbuckler style", "swashbuckler-style"], associated: true },
  thaumaturge: { oneOf: Object.values(traditionSkill), choice: ["implement", "Implement", "thaumaturge-implement"] },
  witch: { choice: ["patron", "Patron", "witch-patron"], associated: true },
  wizard: { fixed: ["Arcana"], choice: ["school", "Arcane school", "wizard-arcane-school"] },
};

function multiclassProfile(entry) {
  const group = isDedication(entry) && entry.traits.includes("multiclass") && archetypeGroup(entry);
  return group && Object.hasOwn(multiclassProfiles, group) ? multiclassProfiles[group] : null;
}

function multiclassChoices(entry, existing) {
  const profile = multiclassProfile(entry);
  if (profile) {
    const choices = existing.filter(({ flag }) => flag !== profile.skillFlag && flag !== profile.choice?.[0]);
    if (profile.choice) {
      const [flag, label, tag] = profile.choice;
      choices.push({ flag, label, tags: [tag], subclass: true, referenceOnly: !profile.grantsChoice });
    }
    if (profile.deity) choices.push({ flag: "deity", label: "Deity", deity: true, referenceOnly: true });
    if (profile.bonusFeat) choices.push({ flag: "bonusSkillFeat", label: "Granted skill feat", featCategory: "skill" });
    return choices;
  }
  const group = archetypeGroup(entry);
  if (!Object.hasOwn(multiclassProfiles, group)) return existing;
  if (isMulticlassSkillMastery(entry)) return [...existing, { flag: "masteryFeat", label: "Skill Mastery feat", featCategory: "skill", associated: true }];
  const description = entry.description ?? "";
  const basic = description.match(/^You gain (?:a|one) 1st- or 2nd-level ([a-z]+) feat\b/i);
  const advanced = description.match(/^You gain (?:a|an|one) ([a-z]+) feat\. For the purpose of meeting its prerequisites, your \1 level is equal to half/i);
  const classTrait = (basic ?? advanced)?.[1]?.toLowerCase();
  return classTrait === group && !existing.some((choice) => choice.featCategory)
    ? [...existing, { flag: group === "summoner" ? "summonerFeat" : "classFeat",
      foundryFlag: group === "summoner" && entry.name === "Basic Synergy" && entry.remaster ? "basicSynergy" : "",
      featCategory: "class", classTrait,
      maxLevel: basic ? 2 : 20, halfLevel: Boolean(advanced) }] : existing;
}

function isMulticlassSkillMastery(entry) {
  return ["rogue", "investigator"].includes(archetypeGroup(entry)) && /^Skill Mastery\b/.test(entry.name);
}

function multiclassSelections(c, entry, level) {
  return catalogChoiceSpecs(entry).filter((choice) => choice.subclass || choice.deity)
    .map((choice) => featureOptions(choice).find(({ id }) => c.roadmap[level]?.features[featureChoiceKey(entry, choice)] === id)).filter(Boolean);
}

function changeSummonerEdition(c, level, previous, selected) {
  if (!isSummonerDedication(previous) || !isSummonerDedication(selected) || previous.remaster === selected.remaster) return;
  const replacements = new Map(catalogTypes.get("feat").flatMap((entry) => {
    const version = entry.remaster === previous.remaster && summonerFeatVersion(entry, selected.remaster);
    return version ? [[entry.id, version.id]] : [];
  }));
  const replace = (id) => replacements.get(id) ?? id;
  const newKey = (key) => {
    const prefix = key.split(":")[0];
    return replace(prefix) + key.slice(prefix.length);
  };
  for (const [at, row] of Object.entries(c.roadmap)) {
    if (Number(at) < level) continue;
    row.slots = Object.fromEntries(Object.entries(row.slots).map(([key, id]) => [key, replace(id)]));
    row.features = Object.fromEntries(Object.entries(row.features).map(([key, value]) => [newKey(key), replace(value)]));
    row.waivers = Object.fromEntries(Object.entries(row.waivers).map(([key, waiver]) =>
      [key.startsWith("extra:") ? `extra:${replace(key.slice(6))}` : newKey(key), { ...waiver, entry: replace(waiver.entry) }]));
    row.extras = row.extras.map(replace);
    for (const grant of row.extraGrants) {
      grant.source = replace(grant.source);
      if (grant.kind === "feat") grant.value = replace(grant.value);
    }
  }
  if (selected.remaster && summonerDragonEidolon(c, previous)) {
    const state = ensureSpellcastingState(c, "archetype:summoner");
    state.tradition ||= "arcane";
  }
}

function multiclassSkillRules(c, { entry, gained }) {
  if (isMulticlassSkillMastery(entry)) return { upgrades: [2, 1] };
  const profile = multiclassProfile(entry);
  if (!profile) return null;
  const group = archetypeGroup(entry);
  const [subclass] = multiclassSelections(c, entry, gained).filter(({ kind }) => kind !== "deity");
  const fixed = [...profile.fixed ?? []];
  const warnings = [];
  let related;
  if (group === "summoner") {
    const dragon = summonerDragonEidolon(c, entry);
    return dragon ? { fixed: dragon.skills } : null;
  }
  let oneOf = profile.oneOf;
  if (profile.deity) {
    const deity = multiclassSelections(c, entry, gained).find(({ kind }) => kind === "deity");
    const skills = (deity?.divineSkills ?? deitySkills[deity?.id.split("/").at(-1)] ?? []).map(skillName).filter(Boolean);
    if (skills.length === 1) fixed.push(skills[0]);
    else if (skills.length > 1) related = { flag: "deitySkill", label: "Associated deity skill", options: skills };
    else if (deity) warnings.push("Confirm the deity’s associated skill and record its training.");
  }
  if (subclass && profile.associated) {
    const description = subclass.description ?? "";
    const fromFacts = Object.keys(subclass.facts?.skills ?? {}).map(skillName).filter(Boolean);
    const named = (pattern) => skillKeys.filter((skill) => pattern?.[1]?.toLowerCase().split(/\W+/).includes(skill.toLowerCase()));
    const tradition = group === "sorcerer" && subclass.name === "Bloodline: Draconic"
      ? spellcastingState(c, "archetype:sorcerer").tradition : chosenTradition([subclass], subclass.tags?.[0]);
    const associated = group === "sorcerer" ? (subclass.name === "Bloodline: Draconic"
      ? ["Intimidation", traditionSkill[tradition]].filter(Boolean) : named(description.match(/^Bloodline Skills? ([^\n]+)/im)))
      : group === "witch" ? [traditionSkill[tradition]].filter(Boolean)
        : fromFacts.length ? fromFacts : named(description.match(/^(?:Order Skill|Way Skill|Mystery Skill) ([^\n]+)/im)
          ?? description.match(/(?:are|’re|'re) trained in (\w+)/i));
    if (group === "swashbuckler" && associated.length) oneOf = ["Acrobatics", ...associated];
    else if (group === "gunslinger" && associated.length > 1) related = { flag: "waySkill", label: "Associated way skill", options: associated };
    else fixed.push(...associated);
    if (!associated.length || group === "oracle" && /Mystery Skill .*Lore skill of your choice/i.test(description)) {
      warnings.push("Verify the associated skill or Lore from the selected option.");
    }
  }
  return { ...profile, fixed, oneOf, related, warnings };
}

function managesDedicationTraining(c, entry) {
  return Boolean(multiclassProfile(entry) && (archetypeGroup(entry) !== "summoner" || summonerDragonEidolon(c, entry)));
}

function multiclassSkillPlan(c, abilities) {
  const plan = new Map();
  for (const row of abilities) {
    if (row.gained > c.level) continue;
    const rules = multiclassSkillRules(c, row);
    if (!rules) continue;
    const { entry, gained } = row;
    const atLevel = { ...c, level: gained, foundry: null };
    const trained = skillGrants(atLevel);
    const rank = (name) => c.skillEntries[name]?.rank ?? activeSkillIncreases(atLevel, skillBaseRank(atLevel, name, trained), name, abilities, plan);
    const available = new Set(skillKeys.filter((name) => rank(name) === 0));
    const granted = [];
    const improved = {};
    const choices = [];
    const step = c.roadmap[gained];
    const saved = (step?.extraGrants ?? []).filter((grant) => grant.source === entry.id
      && grant.kind === (rules.upgrades ? "increase" : "training") && grant.value);
    const used = new Set();
    function pick(flag, label, options, improvement = 1) {
      const key = `${entry.id}:${flag}`;
      let stored = step?.features[key] ?? "";
      if (!Object.hasOwn(step?.features ?? {}, key)) {
        const older = saved.find((row) => !used.has(row.id) && options.includes(row.value));
        if (older) { stored = older.value; used.add(older.id); }
      }
      const chosen = options.includes(stored) ? stored : "";
      if (chosen && improvement === 1) { granted.push(chosen); available.delete(chosen); }
      if (chosen && improvement > 1) improved[chosen] = improvement;
      choices.push({ key, label, options, chosen, stored });
      return chosen;
    }
    const replacement = [];
    const related = rules.related && pick(rules.related.flag, rules.related.label, rules.related.options, 0);
    for (const skill of [...rules.fixed ?? [], ...(related ? [related] : [])]) {
      if (available.delete(skill)) granted.push(skill);
      else if (!rules.noReplacements) replacement.push(skill);
    }
    if (rules.oneOf?.length) {
      const allowed = [...new Set(rules.oneOf)].filter((name) => available.has(name));
      pick(rules.skillFlag ?? "dedicationSkill", "Skill training", allowed.length ? allowed : [...available]);
    }
    replacement.forEach((skill, index) => pick(`replacement${index + 1}`, `Replacement for ${skill}`, [...available]));
    for (let index = 1; index <= (rules.extra ?? 0); index++) pick(`extraSkill${index}`, "Additional skill training", [...available]);
    for (const from of rules.upgrades ?? []) {
      pick(from === 2 ? "toMaster" : "toExpert", from === 2 ? "Expert skill to raise to Master" : "Trained skill to raise to Expert",
        skillKeys.filter((name) => !improved[name] && rank(name) === from), from + 1);
    }
    const warnings = [...rules.warnings ?? [], ...(rules.manual ? [rules.manual] : [])];
    if (saved.some((row) => !used.has(row.id) && !choices.some(({ chosen }) => chosen === row.value))) {
      warnings.push("Some saved training grants exceed the choices this dedication provides or duplicate training.");
    }
    plan.set(`${entry.id}@${gained}`, { gained, entry, granted, improved, choices, warnings });
  }
  return plan;
}
