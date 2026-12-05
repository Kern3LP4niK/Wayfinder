"use strict";

function normalizeFoundrySnapshot(raw) {
  if (!raw || !Number.isInteger(raw.level) || raw.level < 1 || raw.level > 20) return null;
  const strings = (rows, count) => (Array.isArray(rows) ? rows : []).filter((row) => typeof row === "string")
    .slice(0, count).map((row) => row.slice(0, 240));
  const skills = Object.fromEntries(Object.entries(raw.skills ?? {}).slice(0, 75)
    .filter(([name, rank]) => (skillKeys.includes(name) || name.startsWith("Lore: ") && name.length <= 90) && Number.isInteger(rank))
    .map(([name, rank]) => [name, integer(rank, 0, 4)]));
  const slots = Object.fromEntries(Object.entries(raw.slots ?? {}).slice(0, 45)
    .filter(([id, counts]) => spellKeyPattern.test(id) && Array.isArray(counts))
    .map(([id, counts]) => [id, spellRanks.map((rank) => integer(counts[rank], 0, 20))]));
  const spells = Array.isArray(raw.spells) ? raw.spells.slice(0, 1000).filter((row) =>
    row && typeof row.source === "string" && spellKeyPattern.test(row.source) && typeof row.key === "string"
    && typeof row.id === "string" && catalogById.get(row.id)?.kind === "spell")
    .map(({ source, key, id, rank }) => ({ source, key: key.slice(0, 150), id, rank: integer(rank, 0, 10) })) : null;
  const unplacedFeats = [...new Set(strings(raw.unplacedFeats, 1000).filter((id) => catalogById.get(id)?.kind === "feat"))];
  return { level: raw.level, skills, slots, spells, languages: strings(raw.languages, 30), notes: strings(raw.notes, 100),
    unplacedFeats, dismissedPlacements: strings(raw.dismissedPlacements, 1000),
    placementOrder: raw.placementOrder === "highest" ? "highest" : "lowest" };
}

const foundryPackIds = new Map(Object.entries(catalog.compendiums ?? {}).map(([id, pack]) => [pack, id]));

function foundryCatalogUuid(value) {
  const uuid = typeof value === "string" && value.match(/^Compendium\.pf2e\.([\w-]+)\.(?:Item\.)?([\da-z]{16})$/i);
  return uuid ? catalogById.get(`${foundryPackIds.get(uuid[1])}/${uuid[2]}`) : undefined;
}

function foundryCatalogItem(item) {
  if (!item || typeof item.name !== "string") return undefined;
  const direct = foundryCatalogUuid(item._stats?.compendiumSource) ?? foundryCatalogUuid(item.flags?.core?.sourceId);
  const names = [item.name, item.name.replace(/\s+\([^()]*\)$/, "")];
  const types = item.type === "feat" ? ["feat", "feature"] : [item.type];
  const entry = direct ?? types.flatMap((kind) => names.map((name) => findCatalogName(kind, name))).find(Boolean);
  const publication = item.system?.publication;
  const remaster = typeof publication?.remaster === "boolean" ? publication.remaster
    : item.name === "Basic Summoner Spellcasting" && [4, 6].includes(item.system?.level?.value)
      ? item.system.level.value === 4 : entry?.remaster;
  return summonerFeatVersion(entry, remaster) ?? entry;
}

function foundryFeatSlot(item) {
  const match = typeof item.system?.location === "string"
    && item.system.location.match(/^(ancestry|class|general|skill|archetype)-(\d{1,2})(?:-([23]))?$/);
  if (!match) return null;
  return { id: match[1] + (match[3] ? `-${match[3]}` : ""), level: Number(match[2]) };
}

function importFoundryChoices(c, features, snapshot) {
  for (const row of features) {
    const { item, entry, slot } = row;
    if (!slot || !entry || slot.level < 1 || slot.level > c.level) continue;
    const step = planStep(c, slot.level);
    if (step.slots[slot.id]) {
      snapshot.notes.push(`Multiple feats were assigned to the same level ${slot.level} slot. Review ${item.name}.`);
      continue;
    }
    step.slots[slot.id] = entry.id;
  }

  const linked = new Set();
  for (let level = 1; level <= c.level; level++) {
    const all = [...automaticEntriesAt(c, level), ...planEntriesAt(c, level)];
    for (const entry of new Set(all)) {
      const parent = features.find((row) => row.entry?.id === entry.id && (!row.slot || row.slot.level === level));
      if (!parent) continue;
      linked.add(parent.item._id);
      const { item } = parent;
      const selections = { ...item.flags?.pf2e?.rulesSelections, ...item.flags?.system?.rulesSelections };
      const children = features.filter(({ item: child }) => (child.flags?.system?.grantedBy?.id ?? child.flags?.pf2e?.grantedBy?.id) === item._id);
      for (const spec of catalogChoiceSpecs(entry)) {
        if (spec.innate) continue;
        const flag = spec.foundryFlag || spec.flag;
        const value = selections[flag] ?? item.system?.rules?.find?.((rule) => rule?.key === "ChoiceSet" && rule.flag === flag)?.selection;
        const key = featureChoiceKey(entry, spec);
        if (spec.skillRank || spec.trainedSkill) {
          const decorated = item.name.match(/\(([^()]*)\)$/)?.[1];
          const selected = typeof value === "string" ? value.replace(/^system\.skills\.|\.rank$/g, "") : decorated;
          const name = selected && skillName(selected.toLowerCase());
          if (name) planStep(c, level).features[key] = name;
          continue;
        }
        if (spec.lore) {
          if (typeof value === "string" && value.trim()) planStep(c, level).features[key] = value.slice(0, 150);
          continue;
        }
        const permitted = (option) => spec.featCategory ? matchesGrantedFeat(c, option, spec, level)
          : featureOptions(spec).some(({ id }) => id === option.id);
        const exact = foundryCatalogUuid(value);
        const eligible = children.filter(({ entry: option }) => option && permitted(option));
        const summonerChoice = spec.classTrait === "summoner";
        const linkedVersion = summonerChoice && exact
          ? eligible.find(({ entry: option }) => compendiumUuid(option) === compendiumUuid(exact))?.entry : undefined;
        const version = summonerChoice ? summonerFeatVersion(exact, entry.remaster) ?? exact : exact;
        const child = linkedVersion ?? (version && permitted(version) ? version : eligible.length === 1 ? eligible[0].entry : null);
        if (child) {
          planStep(c, level).features[key] = child.id;
          eligible.filter(({ entry: option }) => option.id === child.id).forEach(({ item: match }) => linked.add(match._id));
        }
      }
    }
  }

  const represented = new Set(activeAbilities(c).map(({ entry }) => entry.id).filter(Boolean));
  for (const { item, entry, slot } of features) {
    if (linked.has(item._id) || slot && entry && c.roadmap[slot.level]?.slots[slot.id] === entry.id || represented.has(entry?.id)) continue;
    const parentId = item.flags?.system?.grantedBy?.id ?? item.flags?.pf2e?.grantedBy?.id;
    const parent = parentId && features.find((row) => row.item._id === parentId);
    if (entry?.kind === "feat" && parent?.entry && parent.slot && represented.has(parent.entry.id)) {
      planStep(c, parent.slot.level).extraGrants.push({ id: makeId(), kind: "feat", source: parent.entry.id, value: entry.id });
    } else if (entry?.kind === "feat" && !slot && !parentId && !repeatableFeat(entry)) {
      snapshot.unplacedFeats.push(entry.id);
    } else {
      snapshot.notes.push(`Verify ${item.name} from Forge. Its place in the roadmap is unassigned.`);
    }
  }
}

function importFoundryCasting(c, items, snapshot) {
  const sourceList = spellcastingSources(c);
  const initial = effectiveSpellRecords(c, sourceList);
  const primary = sourceList.find(({ kind }) => kind === "class");
  const entries = items.filter(({type}) => type === "spellcastingEntry");
  const spells = items.filter(({type}) => type === "spell");
  const mappings = new Map();
  const handled = new Set();
  function modeOf(item) {
    return item.system?.prepared?.flexible === true ? "flexible" : item.system?.prepared?.value;
  }
  const primalInnate = entries.filter((item) => modeOf(item) === "innate" && item.system?.tradition?.value === "primal");
  const primaryCandidates = primary ? entries.filter((item) => modeOf(item) === primary.mode
    && (!primary.tradition || item.system?.tradition?.value === primary.tradition)) : [];
  const namedPrimary = primaryCandidates.filter((item) => new RegExp(`\\b${slug(c.className)}\\b`, "i").test(item.name));
  const primaryItem = namedPrimary.length === 1 ? namedPrimary[0] : primaryCandidates.length === 1 ? primaryCandidates[0] : null;

  for (const [index, item] of entries.entries()) {
    const mode = modeOf(item);
    const system = item.system ?? {};
    const content = spells.filter((spell) => spell.system?.location?.value === item._id);
    const tradition = magicTraditions.includes(system.tradition?.value) ? system.tradition.value : "";
    const source = item === primaryItem ? primary : ["focus", "ritual"].includes(mode) ? sourceList.find(({ id }) => id === mode)
      : sourceList.find(({ kind, label, mode: expected }) => ["archetype", "restricted"].includes(kind) && expected === mode && item.name === label);
    let sourceId = source?.id ?? (mode === "focus" ? "focus" : `manual:foundry-${index + 1}`);
    if (primalInnate.length === 1 && item === primalInnate[0]) {
      const firstWorld = activeAbilities(c).filter(({entry}) => entry.name === "First World Magic");
      const cantrips = content.map(foundryCatalogItem).filter((entry) => entry?.kind === "spell" && isCantrip(entry) && entry.traditions.includes("primal"));
      if (firstWorld.length === 1 && cantrips.length === 1 && content.length === 1) {
        const { entry, gained } = firstWorld[0];
        const choice = catalogChoiceSpecs(entry).find((spec) => spec.innate);
        const id = cantrips[0].id;
        planStep(c, gained).features[featureChoiceKey(entry, choice)] = id;
        snapshot.spells.push({ source: "special:first-world-magic", id, key: `grant:${id}`, rank: 0 });
        content.forEach((spell) => handled.add(spell));
        continue;
      }
    }
    if (!castingModes.includes(mode) && !["innate", "focus", "ritual"].includes(mode)) {
      snapshot.notes.push(`Verify the ${item.name} casting entry in Forge.`);
      continue;
    }
    if (["focus", "ritual"].includes(mode)) sourceId = mode;
    const state = ensureSpellcastingState(c, sourceId);
    if (sourceId.startsWith("manual:")) Object.assign(state, { mode, label: item.name, addedAt: c.level });
    if (tradition && !state.tradition) state.tradition = tradition;
    if (attributeKeys.includes(system.ability?.value)) state.key = system.ability.value;
    if (sourceId.startsWith("manual:") && Number.isInteger(system.proficiency?.value)) state.rank = system.proficiency.value;
    const counts = spellRanks.map((rank) => integer(system.slots?.[`slot${rank}`]?.max, 0, 20));
    if (source && !["focus", "ritual", "innate"].includes(mode)) snapshot.slots[sourceId] = counts;
    if (sourceId.startsWith("manual:") && mode !== "innate") state.limits[c.level] = counts;
    mappings.set(item._id, { sourceId, source, state, mode, counts, system, spellKeys: new Map() });
  }

  const grants = effectiveSpellRecords(c, spellcastingSources(c));
  for (const item of spells) {
    if (handled.has(item)) continue;
    const entry = foundryCatalogItem(item);
    const location = item.system?.location ?? {};
    const mapping = mappings.get(location.value);
    if (entry?.kind !== "spell" || !mapping && spellKind(entry) !== "ritual") {
      snapshot.notes.push(`Verify the spell ${item.name} in Forge. Its catalog entry or casting source is unassigned.`);
      continue;
    }
    const { sourceId, state } = mapping ?? { sourceId: "ritual", state: ensureSpellcastingState(c, "ritual") };
    const rank = isCantrip(entry) ? 0 : integer(location.heightenedLevel ?? minimumSpellRank(entry), minimumSpellRank(entry), 10);
    const known = (grants.get(sourceId) ?? initial.get(sourceId))?.find((row) => row.id === entry.id && row.rank === rank);
    const key = known?.key ?? makeId();
    const signature = location.signature === true;
    if (!known || signature) state.spells.push({ id: entry.id, key, rank, gained: known?.gained ?? c.level,
      historyUnassigned: !known, signatures: signature ? [{ level: c.level, value: true }] : [] });
    snapshot.spells.push({ source: sourceId, id: entry.id, key, rank });
    mapping?.spellKeys.set(item._id, key);
  }

  for (const { state, counts, system, mode, spellKeys } of mappings.values()) {
    if (!["prepared", "flexible", "spontaneous"].includes(mode)) continue;
    const day = ensureCastingDay(state, c.level);
    for (const rank of spellRanks) {
      const slot = system.slots?.[`slot${rank}`];
      if (!slot) continue;
      if (mode === "spontaneous" || mode === "flexible") day.used[rank] = Number.isFinite(slot.value) ? Math.max(0, counts[rank] - slot.value) : 0;
      if (mode !== "spontaneous" && !(mode === "flexible" && rank)) {
        const prepared = Array.isArray(slot.prepared) ? slot.prepared.slice(0, counts[rank]) : [];
        day.prepared[rank] = prepared.map((row) => spellKeys.get(row?.id) ?? "");
        day.expended[rank] = prepared.map((row) => row?.expended === true);
      }
    }
    if (mode === "flexible") day.collection = state.spells.filter((row) => row.signatures.length).map((row) => row.key);
  }
}

function importFoundryCharacter(actor) {
  const level = actor?.system?.details?.level?.value;
  const systemId = actor?.flags?.exportSource?.system;
  if (actor?.type !== "character" || systemId && systemId !== "pf2e" || !Number.isInteger(level) || level < 1 || level > 20
      || !Array.isArray(actor.items) || typeof actor.name !== "string") {
    throw new Error("Choose a Wayfinder export or a Pathfinder 2e character actor JSON from Foundry or Forge.");
  }
  const system = actor.system;
  const items = actor.items.filter((item) => typeof item?.name === "string" && typeof item.type === "string").slice(0, 1000);
  const identity = (type) => items.find((item) => item.type === type);
  const actorAncestry = identity("ancestry");
  const actorBackground = identity("background");
  const actorClass = identity("class");
  const ancestry = foundryCatalogItem(actorAncestry);
  const background = foundryCatalogItem(actorBackground);
  const actorHeritage = identity("heritage");
  const heritage = foundryCatalogItem(actorHeritage);
  const characterClassItem = foundryCatalogItem(actorClass);
  const alternate = actorAncestry?.system?.alternateAncestryBoosts;
  const acceptedKeys = actorClass?.system?.keyAbility?.value;
  const boosts = system.build?.attributes?.boosts;
  const worn = items.find((item) => item.type === "armor" && item.system?.equipped?.inSlot);
  const features = items.filter(({ type }) => type === "feat").map((item) => ({ item, entry: foundryCatalogItem(item), slot: foundryFeatSlot(item) }));
  const gear = items.filter(({ type }) => ["armor", "backpack", "consumable", "equipment", "treasure", "weapon"].includes(type));
  const lore = items.filter(({ type }) => type === "lore").map((item) => ({ name: item.name, rank: background?.profile?.lore?.includes(item.name) ? 1 : 0 }));
  const languageList = system.details?.languages?.value;
  const languages = Array.isArray(languageList) ? languageList : system.traits?.languages?.value;
  const skills = Object.fromEntries(Object.entries(system.skills ?? {}).flatMap(([key, value]) => {
    const name = skillName(key);
    return name && Number.isInteger(value?.rank) && value.rank > 0 ? [[name, value.rank]] : [];
  }));
  const raw = {
    name: actor.name, level, ancestry: ancestry?.name ?? "Custom", customAncestry: actorAncestry?.name ?? "",
    background: background?.name ?? (actorBackground ? "Custom" : ""), customBackground: actorBackground?.name ?? "",
    className: characterClassItem?.name ?? "Custom", customClass: actorClass?.name ?? "",
    heritageId: heritage?.id ?? "", heritage: heritage ? "" : actorHeritage?.name ?? "",
    ancestryMode: Array.isArray(alternate) && alternate.length === 2 ? "alternate" : "printed",
    ancestryBoosts: Array.isArray(alternate) && alternate.length === 2 ? alternate : Object.values(actorAncestry?.system?.boosts ?? {})
      .filter((row) => row?.value?.length > 1).map((row) => row.selected),
    backgroundBoosts: Object.values(actorBackground?.system?.boosts ?? {}).map((row) => row?.selected),
    classKey: acceptedKeys?.length === 1 ? acceptedKeys[0] : actorClass?.system?.keyAbility?.selected ?? system.details?.keyability?.value,
    freeBoosts: boosts?.[1], milestoneBoosts: boosts,
    campaign: { freeArchetype: features.some(({ slot }) => slot?.id.startsWith("archetype")) },
    hp: system.attributes?.hp?.value, tempHP: system.attributes?.hp?.temp, xp: system.details?.xp?.value,
    hero: system.resources?.heroPoints?.value, lore,
    armorCategory: worn?.system?.category, armorItem: worn?.system?.acBonus, dexCap: worn?.system?.dexCap,
    equipment: gear.map((item) => `${integer(item.system?.quantity ?? 1, 0, 999999)} × ${item.name}`).join("\n"),
    foundry: { level, skills, languages, spells: [], slots: {}, notes: [] },
  };
  for (const item of items.filter(({ type }) => type === "lore")) {
    if (item.name.length <= 84 && Number.isInteger(item.system?.proficient?.value)) raw.foundry.skills[`Lore: ${item.name}`] = item.system.proficient.value;
  }
  const c = normalizeCharacter(raw);
  const snapshot = c.foundry;
  importFoundryChoices(c, features, snapshot);
  const modifiers = getAttributes(c).values;
  c.strikes = gear.filter((item) => item.type === "weapon" && /^d(?:4|6|8|10|12)$/.test(item.system?.damage?.die)).slice(0, 20).map((item) => {
    const { damage, traits, category, runes, range } = item.system;
    const finesse = traits?.value?.includes("finesse");
    const ranged = Number(range) > 0;
    const dice = integer(damage.dice, 1, 20);
    const attribute = ranged || finesse && modifiers.dex > modifiers.str ? "dex" : "str";
    return { name: item.name, damage: `${dice}${damage.die} ${damage.damageType ?? ""}`.trim(),
      rank: actorClass?.system?.attacks?.[category] ?? 0, adjustment: runes?.potency ?? 0,
      attribute, agile: traits?.value?.includes("agile") };
  });
  const draconic = features.find(({ entry }) => entry?.name === "Bloodline: Draconic");
  if (draconic) {
    const exemplar = draconic.item.name.match(/\(([^()]*)\)$/)?.[1];
    if (exemplar) ensureSpellcastingState(c, "class:sorcerer").exemplar = exemplar;
  }
  importFoundryCasting(c, items, snapshot);
  const focus = system.resources?.focus?.value;
  if (Number.isInteger(focus)) {
    const sources = spellcastingSources(c);
    const pool = spellFocus(c, sources, effectiveSpellRecords(c, sources));
    if (pool.max || focus) c.casting.focus[level] = { spent: Math.max(0, pool.max - focus), max: focus > pool.max ? focus : null };
  }
  return normalizeCharacter(c);
}

function foundrySkillComparison(c) {
  const snapshot = c.foundry;
  if (!snapshot) return [];
  const plan = { ...c, level: snapshot.level, foundry: null };
  const trained = skillGrants(plan);
  const abilities = activeAbilities(plan);
  const multiclass = multiclassSkillPlan(plan, abilities);
  return Object.entries(snapshot.skills).map(([name, rank]) => {
    const planned = plan.skillEntries[name]?.rank ?? activeSkillIncreases(plan, skillBaseRank(plan, name, trained), name, abilities, multiclass);
    return { name, rank, planned };
  });
}

function foundrySkillHistory(c) {
  const history = { training: [], ranks: 0 };
  for (const { name, rank, planned } of foundrySkillComparison(c)) {
    if (rank <= planned) continue;
    if (planned === 0 && skillKeys.includes(name)) history.training.push(name);
    history.ranks += rank - planned;
  }
  return history;
}

function outstandingFoundryFeats(c) {
  if (!c.foundry.unplacedFeats?.length) return [];
  const timeline = activeAbilities({ ...c, level: 20 });
  const present = new Set(timeline.map(({ entry }) => featNameKey(entry.name)));
  return c.foundry.unplacedFeats.map((id) => catalogById.get(id)).filter((entry) => entry && !present.has(featNameKey(entry.name)));
}

function foundryReview(c) {
  const snapshot = c.foundry;
  if (!snapshot || snapshot.level > c.level) return [];
  const level = snapshot.level;
  const savedLevel = { ...c, level };
  const sources = spellcastingSources(savedLevel);
  const issues = snapshot.notes.map((message) => ({ level, type: "review", message }));
  for (const feat of outstandingFoundryFeats(c)) {
    issues.push({ level, type: "review", message: `Verify ${feat.name} from Forge. Its place in the roadmap is unassigned.` });
  }
  for (const source of sources) {
    const maximum = snapshot.slots[source.id];
    if (!maximum) continue;
    const differences = spellRanks.slice(1).flatMap((rank) => maximum[rank] === source.slots[rank] ? []
      : [`rank ${rank} (${maximum[rank]} in Forge, ${source.slots[rank]} in Wayfinder)`]);
    if (differences.length) issues.push({ level, type: "review", spells: true, message: `${source.label} slot counts differ for ${differences.join(", ")}.` });
  }
  const undated = Object.values(c.casting.entries).flatMap((entry) => entry.spells.filter((spell) => spell.historyUnassigned));
  if (undated.length) issues.push({ level, type: "history", spells: true,
    message: `${undated.length} imported ${undated.length === 1 ? "spell has" : "spells have"} no recorded learning level. Assign known levels in Spells.` });
  return issues;
}
