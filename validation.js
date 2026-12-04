"use strict";

const featNameKey = (name) => name.toLowerCase().replace(/’/g, "'").trim();
const reviewNames = new Set(catalog.items.filter((entry) => ["feat", "feature"].includes(entry.kind))
  .map((entry) => featNameKey(entry.name)));

function choiceRecord(c, level, key, id, extra = {}) {
  return { level, key, id, entry: catalogById.get(id), ...extra };
}

function selectedFeatRecords(c, level) {
  const step = c.roadmap[level];
  if (!step) return [];
  const records = featSlots(c, level).filter((slot) => step.slots[slot.id]).map((slot) =>
    choiceRecord(c, level, slot.id, step.slots[slot.id], { slot }));
  const abilities = [...automaticEntriesAt(c, level), ...planEntriesAt(c, level)];
  const keys = new Set();
  for (const entry of abilities) {
    for (const spec of catalogChoiceSpecs(entry).filter((choice) => choice.featCategory)) {
      const key = featureChoiceKey(entry, spec);
      if (keys.has(key) || !step.features[key]) continue;
      keys.add(key);
      records.push(choiceRecord(c, level, key, step.features[key], { spec, source: entry }));
    }
  }
  for (const grant of step.extraGrants) {
    if (grant.kind !== "feat" || !grant.value || !abilities.some((entry) => entry.id === grant.source)) continue;
    records.push(choiceRecord(c, level, `grant:${grant.id}`, grant.value, { supplemental: grant }));
  }
  for (const id of step.extras) {
    if (catalogById.get(id)?.kind === "feat") records.push(choiceRecord(c, level, `extra:${id}`, id, { unslotted: true }));
  }
  return records;
}

function withoutRecord(c, record) {
  const { level, key, id } = record;
  const step = c.roadmap[level];
  if (!step) return { ...c, level };
  const row = { ...step, slots: { ...step.slots }, features: { ...step.features } };
  if (record.slot) delete row.slots[key];
  if (record.spec || record.skillChoice) delete row.features[key];
  if (record.unslotted) row.extras = row.extras.filter((entry) => entry !== id);
  if (record.supplemental) row.extraGrants = row.extraGrants.filter((grant) => grant.id !== record.supplemental.id);
  return { ...c, level, roadmap: { ...c.roadmap, [level]: row } };
}

function requirementContext(c) {
  const attrs = getAttributes(c).values;
  const abilities = activeAbilities(c);
  const names = new Set(abilities.map(({ entry }) => featNameKey(entry.name)));
  for (const { entry, gained } of abilities.filter(({ entry }) => multiclassProfile(entry))) {
    for (const option of multiclassSelections(c, entry, gained)) {
      const name = featNameKey(option.name);
      names.add(name);
      for (const [tag, type] of [["bard-muse", "muse"], ["oracle-mystery", "mystery"], ["swashbuckler-style", "style"], ["inventor-innovation", "innovation"]]) {
        if (option.tags?.includes(tag)) names.add(`${name} ${type}`);
      }
    }
  }
  const trained = skillGrants(c);
  const multiclass = multiclassSkillPlan(c, abilities);
  return {
    level: c.level, attrs, names, c, abilities,
    skill: (name) => c.skillEntries[name]?.rank ?? activeSkillIncreases(c, skillBaseRank(c, name, trained), name, abilities, multiclass),
  };
}

function checkRequirement(text, context) {
  const term = String(text).replace(/[.;]$/, "").trim();
  const normalized = featNameKey(term);
  if (context.names.has(normalized)) return true;
  if (reviewNames.has(normalized)) return false;
  const identity = term.match(/^(.+) (class|ancestry|heritage)$/i);
  if (identity) {
    const kind = identity[2].toLowerCase();
    const required = featNameKey(identity[1]);
    if (catalogTypes.get(kind)?.some(({ name }) => featNameKey(name) === required)) {
      const current = { class: context.c.className, ancestry: context.c.ancestry,
        heritage: heritageEntry(context.c)?.name ?? context.c.heritage }[kind];
      return featNameKey(current) === required;
    }
  }
  const level = term.match(/^(\d+)(?:st|nd|rd|th)?(?:[- ]level)(?: or higher)?$/i);
  if (level) return context.level >= Number(level[1]);
  const eitherAttribute = term.match(/^((?:(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) or )+(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma))\s*\+([1-7])$/i);
  if (eitherAttribute) return eitherAttribute[1].split(/ or /i).some((name) => context.attrs[name.slice(0, 3).toLowerCase()] >= Number(eitherAttribute[2]));
  const attribute = term.match(/^(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?: modifier)?\s*\+([1-7])(?: or higher)?$/i);
  if (attribute) return context.attrs[attribute[1].slice(0, 3).toLowerCase()] >= Number(attribute[2]);
  const spellcasting = checkSpellRequirement(term, context.c);
  if (spellcasting !== null) return spellcasting;
  if (normalized === "bloodline that grants arcane spells") {
    const source = spellcastingSources(context.c).find(({ id }) => id === "class:sorcerer" || id === "archetype:sorcerer");
    if (source?.tradition) return source.tradition === "arcane";
  }
  const associatedRank = normalized.match(/^(trained|expert|master|legendary) in the skill associated with your (eidolon|patron)'s tradition$/);
  if (associatedRank) {
    const source = spellcastingSources(context.c).find(({ id }) => id === (associatedRank[2] === "eidolon" ? "archetype:summoner" : "archetype:witch"));
    const skill = traditionSkill[source?.tradition];
    return skill ? checkRequirement(`${associatedRank[1]} in ${skill}`, context) : null;
  }
  const anySkill = normalized.match(/^(trained|expert|master|legendary) in at least one skill$/);
  if (anySkill) return skillKeys.some((name) => context.skill(name) >= RANKS.findIndex((rank) => rank.toLowerCase() === anySkill[1]));
  if (normalized === "focus pool") {
    const sources = spellcastingSources(context.c);
    if (spellFocus(context.c, sources, effectiveSpellRecords(context.c, sources)).max) return true;
  }
  const rank = term.match(/^(trained|expert|master|legendary) in (.+)$/i);
  if (rank) {
    const required = RANKS.findIndex((name) => name.toLowerCase() === rank[1].toLowerCase());
    const targets = rank[2].replace(/,?\s+and\s+/gi, ",").split(/\s+or\s+/i);
    const groups = targets.map((part) => part.split(/,\s*/).map((name) => name.trim()).filter(Boolean)
      .map((name) => skillName(name.toLowerCase()) ?? (/ lore$/i.test(name) ? `Lore: ${name}` : "")));
    if (groups.every((group) => group.length && !group.includes(""))) {
      if (groups.some((group) => group.every((name) => context.skill(name) >= required))) return true;
      const snapshot = context.c.foundry;
      if (snapshot && context.level < snapshot.level && groups.some((group) =>
        group.every((name) => Math.max(context.skill(name), snapshot.skills[name] ?? 0) >= required))) return null;
      return false;
    }
  }
  const archetype = term.match(/^(.+) archetype$/i);
  if (archetype && reviewNames.has(featNameKey(`${archetype[1]} Dedication`))) {
    return context.names.has(featNameKey(`${archetype[1]} Dedication`));
  }
  for (const joiner of [" or ", " and "]) {
    const parts = term.split(new RegExp(joiner, "i"));
    if (parts.length < 2) continue;
    const outcomes = parts.map((part) => checkRequirement(part, context));
    if (joiner === " or ") return outcomes.includes(true) ? true : outcomes.includes(null) ? null : false;
    return outcomes.includes(false) ? false : outcomes.includes(null) ? null : true;
  }
  return null;
}

function isWaived(c, record) {
  return c.roadmap[record.level]?.waivers[record.key]?.entry === record.id;
}

function identityFinding(c, entry) {
  if (entry.kind === "heritage" && entry.ancestry && entry.ancestry !== ancestrySlug(c)) {
    return { type: "error", message: `Requires ${entry.ancestry.replaceAll("-", " ")} ancestry.` };
  }
  if (["uncommon", "rare", "unique"].includes(entry.rarity)) {
    return { type: "review", message: `Confirm access to this ${entry.rarity} option.` };
  }
  return null;
}

function buildIdentityChoices(c) {
  const choices = [["ancestry", ancestryEntry(c)], ["heritageId", heritageEntry(c)],
    ["background", backgroundEntry(c)], ["className", classEntry(c)]];
  return choices.filter(([, entry]) => entry).map(([field, entry]) => {
    const finding = identityFinding(c, entry);
    return { key: `identity:${field}`, entry, issue: finding?.message ?? "", type: finding?.type };
  });
}

function featIssues(c, record, earlier, baseline) {
  const entry = record.entry;
  if (!entry) return [{ type: "error", message: "Catalog entry is missing." }];
  const issues = [];
  const add = (message, type = "error") => issues.push({ type, message });
  if (entry.level > record.level) add(`Requires character level ${entry.level}.`);
  if (record.slot && (!featSlotMatch(entry, record.slot.kind) || !fitsBuild(entry, c, record.slot.kind))) {
    add(`Does not fit the ${record.slot.label.toLowerCase()} slot for this build.`);
  }
  if (record.spec && !matchesGrantedFeat(c, entry, record.spec, record.level)) {
    if (record.spec.halfLevel && entry.level > Math.floor(record.level / 2)) {
      add(`Requires character level ${entry.level * 2} through ${record.source.name}.`);
    } else if (entry.level > (record.spec.maxLevel ?? 20)) {
      add(`${record.source.name} grants feats up to level ${record.spec.maxLevel}.`);
    } else {
      add(`Does not meet the options granted by ${record.source.name}.`);
    }
  }
  if (isMulticlassSkillMastery(entry) && earlier.filter(({ id }) => id === entry.id).length >= 5) {
    add("This Skill Mastery feat can be selected up to five times.");
  }
  if (record.unslotted) add("Added without a feat slot or a granting feature.");
  const context = record.spec?.halfLevel ? { ...baseline, level: Math.floor(record.level / 2) } : baseline;
  if (record.source && !context.abilities.some(({ entry: source }) => source.id === record.source.id)) {
    add(`Requires the granting feat ${record.source.name} first.`);
  }
  if (record.spec?.associated) {
    const picks = ["toMaster", "toExpert"].map((flag) => c.roadmap[record.level]?.features[`${record.source.id}:${flag}`]);
    const print = (entry.prerequisites ?? []).join(" ").toLowerCase().split(/\W+/);
    if (!picks.some((name) => skillKeys.includes(name) && print.includes(name.toLowerCase()))) {
      add("Verify that the bonus skill feat is associated with one of the skills raised by Skill Mastery.", "review");
    }
  }
  if (record.supplemental && !context.abilities.some(({ entry: source }) => source.id === record.supplemental.source)) {
    add("Requires the granting feature first.");
  }
  if (context.names.has(featNameKey(entry.name)) && !repeatableFeat(entry)) add("Already gained on this roadmap.");
  const tandem = entry.traits.includes("tandem");
  if ((entry.name === "Steed Form" || tandem) && context.abilities.some(({ entry }) => isSummonerDedication(entry))) {
    if (tandem) add("Summoner Dedication bars tandem actions.");
    else add("Confirm mounted movement with your GM. Steed Form gives the eidolon’s mounted Move actions the tandem trait, which Summoner Dedication bars.", "review");
  }
  for (const prerequisite of entry.prerequisites ?? []) {
    if (!prerequisite || typeof prerequisite !== "string") continue;
    const canSkipAttribute = record.spec?.waiveDedication && slug(heritageEntry(c)?.name ?? "") === "aiuvarin"
      && /^(?:strength|dexterity|constitution|intelligence|wisdom|charisma)\s*\+\d/i.test(prerequisite)
      && !/\b(?:trained|expert|master|legendary|feat)\b/i.test(prerequisite);
    if (canSkipAttribute) continue;
    const outcome = checkRequirement(prerequisite, context);
    if (outcome === false) add(`Missing prerequisite: ${prerequisite}.`);
    if (outcome === null) {
      const sources = entry.name === "Energized Font" && /innate spell.*shares a tradition/i.test(prerequisite)
        ? spellcastingSources(context.c) : [];
      const innate = sources.find(({ id }) => id === "special:first-world-magic");
      const focus = sources.find(({ id }) => id === "focus");
      const mismatched = innate?.innateCantrip && focus?.tradition && focus.tradition !== innate.tradition;
      add(mismatched ? `Check matching traditions. The recorded ancestry cantrip is ${innate.tradition} and the focus entry is ${focus.tradition}.`
        : `Check prerequisite: ${prerequisite}.`, "review");
    }
  }
  const group = archetypeGroup(entry);
  const summonerDedication = group === "summoner" && !isDedication(entry)
    && earlier.find(({ entry: prior }) => isSummonerDedication(prior))?.entry;
  if (summonerDedication && entry.remaster !== summonerDedication.remaster) {
    add(`Choose a ${editionLabel(summonerDedication.remaster)} feat for this Summoner Dedication.`);
  }
  if (isDedication(entry) && entry.traits.includes("multiclass") && group === slug(c.className)) {
    add("A multiclass dedication must be for a different class.");
  }
  if (isArchetypeFeat(entry) && !isDedication(entry) && group
    && !earlier.some(({ entry: other }) => isDedication(other) && archetypeGroup(other) === group)) {
    add(`Choose the ${group.replaceAll("-", " ")} dedication first.`);
  }
  if (isDedication(entry) && !(c.campaign.freeArchetype && c.campaign.waiveDedication) && !record.spec?.waiveDedication) {
    const latest = earlier.findLast(({ entry: other }) => isDedication(other));
    if (latest && archetypeGroup(latest.entry) && archetypeGroup(latest.entry) !== group) {
      const count = earlier.filter((other) => other.level >= latest.level && !isDedication(other.entry)
        && !other.source && !other.supplemental && archetypeGroup(other.entry) === archetypeGroup(latest.entry)).length;
      if (count < 2) add(`Finish ${latest.entry.name} first. It needs ${2 - count} more archetype ${count === 1 ? "feat" : "feats"}.`);
    }
  }
  if (["uncommon", "rare", "unique"].includes(entry.rarity)) add(`Confirm access to this ${entry.rarity} option.`, "review");
  return issues;
}

function auditFeatLevel(c, level, records, accepted, rejected) {
  const pending = records.slice();
  const results = [];
  while (pending.length) {
    const view = [...rejected, ...pending].reduce(withoutRecord, c);
    const context = requirementContext({ ...view, level });
    const evaluations = pending.map((record) => ({ record, findings: featIssues(c, record, accepted, context) }));
    const eligible = ({ record, findings }) => isWaived(c, record) || !findings.some(({ type }) => type === "error");
    let index = evaluations.findIndex((candidate) => !isDedication(candidate.record.entry) && eligible(candidate));
    if (index < 0) index = evaluations.findIndex(eligible);
    if (index < 0) {
      results.push(...evaluations);
      rejected.push(...pending);
      break;
    }
    results.push(evaluations[index]);
    accepted.push(...pending.splice(index, 1));
  }
  return results;
}

function auditFeatTimeline(c) {
  const accepted = [];
  const rejected = [];
  const levels = new Map();
  for (let level = 1; level <= c.level; level++) {
    levels.set(level, auditFeatLevel(c, level, selectedFeatRecords(c, level), accepted, rejected));
  }
  return { levels, accepted, rejected };
}

function assessFeatPicker(c, pick) {
  const { level, slot, grantKey, spec, source, supplement } = pick;
  const key = slot ?? grantKey ?? `grant:${supplement}`;
  const previous = selectedFeatRecords(c, level).find((record) => record.key === key);
  const preview = { ...(previous ? withoutRecord(c, previous) : c), level };
  const { accepted, rejected } = auditFeatTimeline(preview);
  const context = requirementContext({ ...rejected.reduce(withoutRecord, preview), level });
  const descriptor = {
    level, key, spec, source,
    slot: featSlots(c, level).find(({ id }) => id === slot),
    supplemental: supplement && c.roadmap[level]?.extraGrants.find(({ id }) => id === supplement),
  };
  return (entry) => featIssues(c, { ...descriptor, entry, id: entry.id }, accepted, context);
}

function skillChoiceFinding(c, entry, spec, level) {
  const choice = selectedSkill(c, entry, spec, level);
  if (!choice) return "";
  const view = withoutRecord(c, { level, key: featureChoiceKey(entry, spec), skillChoice: true });
  if (spec.newSkill) view.roadmap[level].skills = [];
  const rank = effectiveSkillRank(view, choice);
  return rank > 0 && spec.newSkill ? `${choice} is already trained.` : rank === 0 && spec.trainedSkill
    ? `Record training in ${choice} at level ${level} or earlier.` : "";
}

function auditSkillIncreases(c, level, step) {
  if (!step.skills.some(Boolean)) return [];
  const count = skillIncreaseCount(c, level);
  const messages = [];
  const before = { ...c, level, foundry: null, roadmap: { ...c.roadmap, [level]: { ...step, skills: [] } } };
  const ranks = new Map();
  const context = requirementContext(before);
  for (const [index, name] of step.skills.entries()) {
    if (!name) continue;
    const lore = name.startsWith("Lore: ") && [...c.lore, ...grantedLore(before)].some((entry) => name === `Lore: ${entry.name}`);
    if (!skillKeys.includes(name) && !lore) messages.push(`Skill increase references an unavailable skill (${name}).`);
    else if (index >= count) messages.push(`No skill increase slot is available for ${name} at this level.`);
    else {
      const current = ranks.get(name) ?? context.skill(name);
      if (current >= maximumSkillRank(level)) messages.push(`${name} already reaches the skill rank cap for level ${level}.`);
      else ranks.set(name, current + 1);
    }
  }
  return messages;
}

function validateBuild(c) {
  const issues = [];
  const approved = [];
  const add = (level, message, type = "incomplete") => issues.push({ level, message, type });
  const attrs = getAttributes({ ...c, level: 1 });
  if (attrs.pending.length) add(1, `Choose ${attrs.pending.join(", ")}.`);
  if (!c.heritageId && !c.heritage.trim()) add(1, "Choose a heritage.");
  for (const { key, entry, issue, type } of buildIdentityChoices(c)) {
    if (isWaived(c, { level: 1, key, id: entry.id })) {
      approved.push({ level: 1, subject: entry.name, reason: c.roadmap[1].waivers[key].note, findings: issue ? [{ message: issue }] : [] });
    } else if (issue) {
      add(1, `${entry.name} — ${issue}`, type);
    }
  }
  const profile = characterClass(c);
  if (profile.skillChoices?.length > 1 && !profile.skillChoices.includes(c.classSkill)) add(1, "Choose your starting class skill.");
  const starting = startingSkillChoices(c);
  const languages = languagePlan(c);
  const skillHistory = foundrySkillHistory(c);
  function skillChoices(level, remaining, candidates, openMessage, subject) {
    const history = level <= (c.foundry?.level ?? 0) ? Math.min(remaining, candidates) : 0;
    if (history) add(level, `Confirm ${subject} (${history}). Forge lists skill ranks at level ${c.foundry.level} without their acquisition levels.`, "history");
    if (remaining > history) add(level, openMessage);
  }
  if (starting.required != null) {
    const message = `Starting skill trainings: ${starting.chosen.length} of ${starting.required} documented.`;
    const remaining = starting.required - starting.chosen.length;
    if (remaining < 0) add(1, message, "error");
    else skillChoices(1, remaining, skillHistory.training.length, message, "starting skill training");
  }
  const featAudits = auditFeatTimeline(c).levels;
  const summoner = spellcastingSources(c).find(({ id }) => id === "archetype:summoner");
  const dedicationTraining = multiclassSkillPlan(c, activeAbilities(c));
  for (let level = 1; level <= c.level; level++) {
    const step = c.roadmap[level] ?? blankPlanStep();
    const language = languages.rows.get(level);
    if (language.history) add(level, `Confirm the learning level for ${language.history === 1 ? "an imported language" : `${language.history} imported languages`}.`, "history");
    if (language.missing) add(level, `Choose ${language.missing} additional ${language.missing === 1 ? "language" : "languages"}.`);
    for (const reason of language.invalid) add(level, reason, "error");
    if (MILESTONES.includes(level) && new Set(c.milestoneBoosts[level].filter(Boolean)).size < 4) {
      add(level, "Choose four different attribute boosts.");
    }
    if (summoner?.gained === level && (!summoner.state.eidolon || summoner.dragon && !summoner.tradition)) {
      const message = summoner.state.eidolon ? "Choose your dragon eidolon’s tradition." : "Record your eidolon type under Summoner Dedication.";
      issues.push({ level, type: "incomplete", message, focusTarget: "eidolon-choices" });
    }
    if (summoner && level >= summoner.gained && MILESTONES.includes(level)
        && new Set(c.eidolonBoosts[level].filter(Boolean)).size < 4) add(level, "Choose four different eidolon boosts.");
    for (const { entry, gained, choices, warnings } of dedicationTraining.values()) {
      if (gained !== level) continue;
      for (const { label, chosen, stored } of choices) {
        if (!chosen) add(level, `${entry.name} — ${label}${stored ? ` (${stored} is already trained or unavailable)` : ""}.`, stored ? "error" : "incomplete");
      }
      for (const warning of warnings) add(level, `${entry.name} — ${warning}`, "review");
    }
    const slots = featSlots(c, level);
    const missing = slots.filter((slot) => !step.slots[slot.id]);
    if (missing.length) add(level, `Open feat slots: ${missing.map((slot) => slot.label).join(", ")}.`);
    for (const [key, id] of Object.entries(step.slots)) {
      if (slots.some((slot) => slot.id === key)) continue;
      const name = catalogById.get(id)?.name ?? "Stored feat";
      if (key.startsWith("archetype") && !c.campaign.freeArchetype) add(level, `${name} uses a Free Archetype slot while the variant is disabled.`, "review");
      else add(level, `${name} is assigned to a feat slot unavailable at this level.`, "error");
    }
    const count = skillIncreaseCount(c, level);
    skillChoices(level, count - step.skills.slice(0, count).filter(Boolean).length, skillHistory.ranks,
      "Choose remaining skill increases.", "skill increases");
    for (const message of auditSkillIncreases(c, level, step)) add(level, message, "error");
    const bonus = bonusTrainingCount(c, level);
    skillChoices(level, bonus - step.bonusSkills.slice(0, bonus).filter(Boolean).length, skillHistory.training.length,
      "Choose training from your Intelligence increase.", "training from the Intelligence increase");
    for (const { record, findings } of featAudits.get(level)) {
      const waiver = step.waivers[record.key];
      const subject = record.entry?.name ?? "Unavailable feat";
      if (isWaived(c, record)) {
        approved.push({ level, subject, reason: waiver.note, findings });
      } else {
        issues.push(...findings.map((finding) => ({ ...finding, level, message: `${subject} — ${finding.message}` })));
      }
    }
    const abilities = [...automaticEntriesAt(c, level), ...planEntriesAt(c, level)];
    for (const grant of step.extraGrants) {
      if (!grant.value || !abilities.some((entry) => entry.id === grant.source)) add(level, "Finish the granted choice or restore its granting feature.");
    }
    for (const entry of new Set(abilities)) for (const spec of catalogChoiceSpecs(entry)) {
      if (!spec.featCategory && !spec.skillRank && !spec.trainedSkill && !spec.lore && !featureOptions(spec).length) continue;
      const key = featureChoiceKey(entry, spec);
      if (!step.features[key]) {
        add(level, `Choose ${spec.label ?? "the option"} granted by ${entry.name}.`);
        continue;
      }
      if ((spec.subclass || spec.deity || spec.innate) && !featureOptions(spec).some(({ id }) => id === step.features[key])) {
        add(level, `${entry.name} — the recorded ${spec.label} is unavailable for this choice.`, "error");
      }
      if (spec.newSkill || spec.trainedSkill) {
        const choice = selectedSkill(c, entry, spec, level);
        const message = skillChoiceFinding(c, entry, spec, level);
        if (choice && isWaived(c, { level, key, id: choice })) {
          approved.push({ level, subject: `${entry.name} — ${choice}`, reason: step.waivers[key].note,
            findings: message ? [{ message }] : [] });
        } else if (message) {
          add(level, `${entry.name} — ${message}`, "error");
        }
      }
    }
  }
  const casting = reviewCasting(c);
  return { issues: [...issues, ...casting.issues, ...foundryReview(c)], approved: [...approved, ...casting.approved] };
}
