"use strict";

function freeImportSlots(level, kind, label, count, values = []) {
  return Array.from({ length: count }, (_, index) => ({ id: `${kind}:${level}:${index}`, level, index, kind, label }))
    .filter(({ index }) => !values[index]);
}

function matchImportPlacements(candidates) {
  const assigned = new Map();
  function place(candidate, seen) {
    for (const slot of candidate.options) {
      if (seen.has(slot.id)) continue;
      seen.add(slot.id);
      const other = assigned.get(slot.id);
      if (!other || place(other.candidate, seen)) {
        assigned.set(slot.id, { candidate, slot });
        return true;
      }
    }
    return false;
  }
  for (const candidate of [...candidates].sort((a, b) => a.options.length - b.options.length)) {
    place(candidate, new Set());
  }
  return [...assigned.values()].sort((a, b) => a.slot.level - b.slot.level || a.candidate.name.localeCompare(b.candidate.name));
}

function importLanguageCandidates(c) {
  const plan = languagePlan(c);
  const options = [...plan.rows].flatMap(([level, row]) => level <= c.foundry.level
    ? freeImportSlots(level, "languages", "Language choice", row.count, row.stored) : []);
  const plannedLater = new Set([...plan.rows].flatMap(([level, row]) => level > c.foundry.level ? row.chosen : []));
  return plan.unplaced.filter((key) => !plannedLater.has(key)).map((key) => ({
    id: `language:${key}`, name: languageLabel(key), options,
    apply(target, slot) { planStep(target, slot.level).languages[slot.index] = key; },
  }));
}

function recordImportedSkill(c, name, slot) {
  if (slot.kind === "starting") c.skillTraining.push(name);
  else planStep(c, slot.level)[slot.kind][slot.index] = name;
}

function importSkillCandidates(c) {
  const { level } = c.foundry;
  const timeline = { ...c, level, foundry: null };
  const { chosen, required, granted } = startingSkillChoices(timeline);
  const starting = freeImportSlots(1, "starting", "Starting skill training", Math.max(0, (required ?? 0) - chosen.length));
  const slots = [...starting];
  for (let at = 2; at <= level; at++) {
    const step = c.roadmap[at];
    slots.push(...freeImportSlots(at, "bonusSkills", "Training from Intelligence", bonusTrainingCount(c, at), step?.bonusSkills),
      ...freeImportSlots(at, "skills", "Skill increase", skillIncreaseCount(c, at), step?.skills));
  }
  return foundrySkillComparison(c).flatMap(({ name, rank, planned }) => {
    if (rank <= planned) return [];
    const options = slots.filter((slot) => {
      const isIncrease = slot.kind === "skills";
      if (!isIncrease && !skillKeys.includes(name)) return false;
      if (slot.kind === "starting" && (granted.has(name) || c.skillTraining.includes(name))) return false;
      const before = effectiveSkillRank({ ...timeline, level: slot.level }, name);
      if (isIncrease ? before >= maximumSkillRank(slot.level) : before > 0) return false;
      const step = timeline.roadmap[slot.level] ?? blankPlanStep();
      const draft = { ...timeline, skillTraining: [...timeline.skillTraining], roadmap: { ...timeline.roadmap,
        [slot.level]: { ...step, skills: [...step.skills], bonusSkills: [...step.bonusSkills] } } };
      recordImportedSkill(draft, name, slot);
      return effectiveSkillRank(draft, name) === planned + 1;
    });
    return [{
      id: `skill:${name}:${planned + 1}`, name: `${name} → ${RANKS[planned + 1]}`, options,
      apply(target, slot) { recordImportedSkill(target, name, slot); },
    }];
  });
}

function importSpellSlots(c, maxLevel) {
  const cumulative = new Map();
  const perLevel = [];
  let previous = new Map();
  for (let level = 1; level <= maxLevel; level++) {
    const current = spellPlanAt(c, level);
    for (const [id, { source, choices }] of current) {
      if (source.castingLocked || !source.tradition) continue;
      for (const choice of choices) {
        if (choice.key.startsWith("signature:") || choice.key === "signature") continue;
        const kind = `spell:${id}:${choice.key}`;
        const label = `${source.label} · ${choice.label}`;
        const remaining = choice.target - choice.recorded;
        const makeSlots = (count) => freeImportSlots(level, kind, label, count)
          .map((slot) => ({ ...slot, source, eligible: choice.eligible }));
        if (choice.perLevel) {
          perLevel.push(...makeSlots(remaining));
        } else {
          const prior = previous.get(id)?.choices.find(({ key }) => key === choice.key);
          const gained = Math.max(0, choice.target - (prior?.target ?? 0));
          const slots = [...(cumulative.get(kind) ?? []), ...makeSlots(gained)];
          cumulative.set(kind, slots.slice(0, remaining));
        }
      }
    }
    previous = current;
  }
  return [...perLevel, ...[...cumulative.values()].flat()];
}

function importSpellCandidates(c) {
  const { level } = c.foundry;
  const preview = { ...c, level };
  const sources = spellcastingSources(preview);
  const loose = sources.flatMap((source) => {
    if (source.castingLocked || !["class", "archetype"].includes(source.kind) || !source.tradition) return [];
    return source.state.spells.filter((row) => row.historyUnassigned && row.gained <= level && (!row.removed || row.removed > level))
      .flatMap((row) => {
        const entry = catalogById.get(row.id);
        return spellKind(entry) === "normal" ? [{ source, row, entry }] : [];
      });
  });
  if (!loose.length) return [];
  const entries = Object.fromEntries(Object.entries(c.casting.entries).map(([id, state]) =>
    [id, { ...state, spells: state.spells.filter((row) => !row.historyUnassigned) }]));
  const dated = { ...preview, foundry: null, casting: { ...c.casting, entries } };
  const slots = importSpellSlots(dated, level);
  const known = effectiveSpellRecords(dated, spellcastingSources(dated));
  const seen = new Set();
  return loose.flatMap(({ source, row, entry }) => {
    const record = `${source.id}:${spellNameKey(entry.name)}:${row.rank}`;
    if (seen.has(record) || known.get(source.id)?.some((spell) => sameKnownSpell(spell, entry, row.rank))) return [];
    seen.add(record);
    const options = slots.filter((slot) => slot.source.id === source.id && slot.level <= row.gained
      && slot.eligible({ ...row, entry }) && !spellEligibility(entry, slot.source, slot.level, row.rank).length);
    return [{
      id: `spell:${source.id}:${row.key}`, name: entry.name, options,
      apply(target, slot) {
        const spell = target.casting.entries[source.id].spells.find(({ key }) => key === row.key);
        spell.gained = slot.level;
        spell.historyUnassigned = false;
      },
    }];
  });
}

function importFeatCandidates(c) {
  const pending = outstandingFoundryFeats(c);
  if (!pending.length) return [];
  const slots = [];
  for (let level = 1; level <= c.foundry.level; level++) {
    for (const { id, kind, label } of featSlots(c, level)) {
      if (!c.roadmap[level]?.slots[id]) slots.push({ id: `feat:${level}:${id}`, level, label, kind, slot: id });
    }
  }
  const assessments = new Map();
  return pending.map((entry) => {
    const options = slots.filter((slot) => {
      if (entry.level > slot.level || !matchesLibrarySlot(c, entry, slot)) return false;
      if (!assessments.has(slot.id)) assessments.set(slot.id, assessFeatPicker(c, slot));
      return !assessments.get(slot.id)(entry).length;
    });
    return {
      id: `feat:${entry.id}`, name: entry.name, options,
      apply(target, slot) { planStep(target, slot.level).slots[slot.slot] = entry.id; },
    };
  });
}

function importPlacementSuggestions(c) {
  const dismissed = new Set(c.foundry.dismissedPlacements);
  const candidates = [...importLanguageCandidates(c), ...importSkillCandidates(c), ...importSpellCandidates(c), ...importFeatCandidates(c)];
  return matchImportPlacements(candidates.filter(({ id, options }) => options.length && !dismissed.has(id)));
}
