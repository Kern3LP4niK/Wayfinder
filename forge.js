"use strict";

const forgeItemKinds = new Set(["ancestry", "heritage", "background", "class", "feature", "feat", "action", "equipment", "spell", "deity"]);

function compendiumUuid(entry) {
  const [pack, catalogId] = entry?.id?.split("/") ?? [];
  const id = entry?.compendiumId ?? catalogId;
  const compendium = catalog.compendiums?.[pack];
  return compendium && /^[A-Za-z0-9]{16}$/.test(id) ? `Compendium.pf2e.${compendium}.Item.${id}` : "";
}

function transferSpellPayload(c, stats, records) {
  const spells = effectiveSpellRecords(c, stats.casting, stats.abilities);
  const entries = [];
  for (const source of stats.casting) {
    const rows = spells.get(source.id);
    const day = source.state.days[c.level] ?? { prepared: [], expended: [], used: [], collection: [] };
    const keys = new Map();
    for (const row of rows) {
      const uuid = compendiumUuid(row.entry);
      if (!uuid) continue;
      let record = records.find((item) => item.uuid === uuid && item.kind === "spell" && !item.castingSource);
      if (!record) {
        record = { key: `spell:${source.id}:${row.key}`, uuid, kind: "spell", name: row.entry.name, gained: row.gained, selections: {} };
        records.push(record);
      }
      record.castingSource = source.id;
      record.spellRank = row.rank;
      record.signature = isSignature(source, row, c.level) || source.mode === "flexible" && day.collection.includes(row.key);
      keys.set(row.key, record.key);
    }
    if (source.kind === "ritual" || !keys.size && !source.slots.some(Boolean)) continue;
    const slots = spellRanks.map((rank) => {
      const max = source.slots[rank];
      const usePrepared = source.mode === "prepared" || source.mode === "flexible" && rank === 0;
      const prepared = usePrepared ? Array.from({length: max}, (_, index) => {
        const key = day.prepared[rank]?.[index];
        const known = rows.find((row) => row.key === key);
        return { spell: canPrepareSpell(source, known, rank) ? keys.get(key) ?? null : null,
          expended: rank > 0 && day.expended[rank]?.[index] === true };
      }) : [];
      const used = usePrepared ? prepared.filter((row) => row.expended).length : (day.used[rank] ?? 0);
      return { max, value: Math.max(0, max - used), prepared };
    });
    entries.push({ id: source.id, name: source.label, mode: source.mode, tradition: source.tradition,
      key: source.key, rank: source.proficiency, slots });
  }
  const focus = spellFocus(c, stats.casting, spells);
  return { entries, focus: focus.remaining, unassigned: records.filter((record) => record.kind === "spell" && !record.castingSource).map((record) => record.name) };
}

function forgeTransfer(c) {
  const stats = sheetStats(c);
  const identity = [ancestryEntry(c), heritageEntry(c), backgroundEntry(c), classEntry(c)].filter(Boolean);
  const active = [
    ...identity.map((entry) => ({ entry, gained: 1 })),
    ...stats.abilities.filter(({ entry }) => forgeItemKinds.has(entry.kind)),
  ];
  const records = active.flatMap(({ entry, gained }) => {
    const uuid = compendiumUuid(entry);
    if (!uuid) return [];
    const key = `${entry.id}@${gained}`;
    const row = c.roadmap[gained];
    const selections = {};
    for (const choice of catalogChoiceSpecs(entry)) {
      const value = row?.features[featureChoiceKey(entry, choice)];
      if (!value || choice.lore) continue;
      if (choice.skillRank || choice.trainedSkill) {
        const name = selectedSkill(c, entry, choice, gained);
        if (name) selections[choice.flag] = choice.skillPath ? `system.skills.${name.toLowerCase()}.rank` : name.toLowerCase();
      } else {
        const selectedUuid = compendiumUuid(catalogById.get(value));
        if (selectedUuid) selections[choice.foundryFlag || choice.flag] = selectedUuid;
      }
    }
    const remaster = archetypeGroup(entry) === "summoner" ? entry.remaster : undefined;
    return [{ key, uuid, name: entry.name, kind: entry.kind, gained, selections, remaster }];
  });
  const recordByKey = new Map(records.map((record) => [record.key, record]));
  const existing = (id, level) => recordByKey.get(`${id}@${level}`);
  for (let level = 1; level <= c.level; level++) {
    for (const selection of selectedFeatRecords(c, level)) {
      const record = existing(selection.id, level);
      if (!record) continue;
      if (selection.slot && featSlotMatch(selection.entry, selection.slot.kind) && fitsBuild(selection.entry, c, selection.slot.kind)) {
        record.slot = selection.slot.kind;
      }
      const sourceId = selection.source?.id ?? selection.supplemental?.source;
      if (sourceId) record.parent = existing(sourceId, level)?.key;
    }
  }
  for (const { entry, gained } of active) {
    const parent = existing(entry.id, gained);
    if (!parent) continue;
    const owned = c.roadmap[gained]?.features ?? {};
    const childIds = (entry.grants ?? []).map((grant) => [grant.id, entry.kind === "class" ? grant.level : gained]);
    for (const choice of catalogChoiceSpecs(entry)) {
      if (choice.skillRank || choice.trainedSkill || choice.lore || choice.innate) continue;
      const id = owned[featureChoiceKey(entry, choice)];
      if (id) childIds.push([id, gained]);
    }
    for (const [id, level] of childIds) {
      const child = existing(id, level);
      if (child && !child.slot && child.key !== parent.key) child.parent ??= parent.key;
    }
  }
  const magic = transferSpellPayload(c, stats, records);
  const manual = stats.abilities.filter(({ entry }) => forgeItemKinds.has(entry.kind) && !compendiumUuid(entry)).map(({ entry }) => entry.name);
  const loreNames = [...new Set([...c.lore, ...grantedLore(c, stats.abilities)].map(({ name }) => name.trim()).filter(Boolean))];
  const seenSkills = new Set();
  const skills = {};
  for (const name of skillKeys) {
    const rank = effectiveSkillRank(c, name);
    if (rank) skills[name.toLowerCase()] = { rank };
    if (c.skillEntries[name]?.rank != null || c.skillEntries[name]?.adjustment) seenSkills.add(name);
  }
  const notes = [c.notes, c.feats, c.spells, c.equipment,
    ...Array.from({length: c.level}, (_, index) => c.roadmap[index + 1]?.note).filter(Boolean)];
  for (const source of stats.casting) {
    if (source.draconic && source.state.exemplar) notes.push(`Dragon exemplar — ${source.state.exemplar}`);
    if (source.summoner && source.state.eidolon) notes.push(`Eidolon — ${source.state.eidolon}`);
  }
  const approvals = validateBuild(c).approved;
  if (approvals.length) notes.push(...approvals.map((approval) => `GM exception at level ${approval.level} — ${approval.subject}${approval.reason ? ` (${approval.reason})` : ""}`));
  if (manual.length) notes.push(`Review unmatched grants: ${[...new Set(manual)].join(", ")}.`);
  if (seenSkills.size) notes.push(`Review manual skill entries: ${[...seenSkills].join(", ")}.`);
  if (magic.unassigned.length) notes.push(`Unassigned spells: ${magic.unassigned.join(", ")}.`);
  const lore = loreNames.map((name) => ({ name, rank: effectiveSkillRank(c, `Lore: ${name}`) })).filter((row) => row.rank);
  return {
    name: labelName(c), level: c.level, key: c.classKey, freeArchetype: c.campaign.freeArchetype,
    value: stats.values, hp: stats.hp, tempHP: c.tempHP, xp: c.xp, hero: c.hero, skills, lore,
    records, notes: notes.filter((note) => note?.trim()).join("\n\n"),
    languages: languagesAt(c).filter((key) => !ancestryEntry(c)?.profile?.languages?.includes(key)),
    spellcasting: magic.entries, focus: magic.focus,
  };
}

async function createForgeActor(plan) {
  if (game.system.id !== "pf2e") throw new Error("Open a Pathfinder 2e world before running this macro.");
  if (typeof Actor.canUserCreate === "function" && !Actor.canUserCreate(game.user)) {
    throw new Error("Ask the GM to run this macro or grant permission to create an actor.");
  }
  const getDocument = foundry.utils.fromUuid ?? globalThis.fromUuid;
  const loaded = await Promise.all(plan.records.map(async (record) => {
    const document = await getDocument(record.uuid);
    return { record, item: document?.documentName === "Item" ? document.toObject() : null };
  }));
  const missing = loaded.filter(({ item }) => !item).map(({ record }) => record.name);
  if (missing.length) throw new Error("Your PF2e compendiums are missing these entries: " + missing.join(", "));
  const wrongEdition = loaded.filter(({ record, item }) =>
    record.remaster !== undefined && record.remaster !== item.system?.publication?.remaster);
  if (wrongEdition.length) {
    throw new Error("Your PF2e compendiums need the selected Summoner edition for: " +
      wrongEdition.map(({ record }) => `${record.name} (${record.remaster ? "Remaster" : "Legacy"})`).join(", "));
  }
  const itemByKey = new Map();
  const usedLocations = new Map();
  const ids = new Map();
  const uniqueId = () => foundry.utils.randomID();
  const spellIds = new Map(plan.spellcasting.map((entry) => [entry.id, uniqueId()]));
  const worldArchetype = game.pf2e?.settings?.variants?.fa;
  for (const { record, item } of loaded) {
    item._id = uniqueId();
    ids.set(record.key, item._id);
    delete item.folder;
    delete item.ownership;
    delete item._stats;
    item.flags ??= {};
    item.flags.core ??= {};
    item.flags.core.sourceId = record.uuid;
    item.flags.pf2e ??= {};
    delete item.flags.pf2e.grantedBy;
    delete item.flags.pf2e.itemGrants;
    item.flags.pf2e.rulesSelections = { ...item.flags.pf2e.rulesSelections, ...record.selections };
    for (const rule of item.system.rules ?? []) {
      if (rule.key === "ChoiceSet" && Object.hasOwn(record.selections, rule.flag)) {
        rule.selection = record.selections[rule.flag];
      }
    }
    if (item.type === "feat") {
      const slot = record.slot === "archetype" && !worldArchetype ? "" : record.slot;
      const location = slot ? `${slot}-${record.gained}` : "";
      const used = usedLocations.get(location) ?? 0;
      item.system.location = location ? used ? `${location}-${used + 1}` : location : null;
      if (location) usedLocations.set(location, used + 1);
      item.system.level ??= {};
      item.system.level.taken = record.gained;
    }
    if (item.type === "spell") {
      item.system.location ??= {};
      item.system.location.value = spellIds.get(record.castingSource) ?? null;
      if (record.signature) item.system.location.signature = true;
      if (record.spellRank > (item.system.level?.value ?? 0)) item.system.location.heightenedLevel = record.spellRank;
    }
    itemByKey.set(record.key, item);
  }
  for (const { record, item } of loaded) {
    const parent = itemByKey.get(record.parent);
    if (!parent || parent._id === item._id) continue;
    parent.flags.pf2e.itemGrants ??= {};
    const grantName = record.name.replace(/[^A-Za-z0-9]/g, "") + item._id;
    parent.flags.pf2e.itemGrants[grantName] = { id: item._id, onDelete: "detach" };
    item.flags.pf2e.grantedBy = { id: ids.get(record.parent), onDelete: "detach" };
  }
  const castingItem = (entry) => ({
    _id: spellIds.get(entry.id), name: entry.name, type: "spellcastingEntry",
    system: {
      ability: { value: entry.key }, tradition: { value: entry.tradition },
      prepared: { value: entry.mode === "flexible" ? "prepared" : entry.mode, flexible: entry.mode === "flexible" },
      proficiency: { value: entry.rank },
      slots: Object.fromEntries(entry.slots.map((slot, rank) => [`slot${rank}`, {
        max: slot.max, value: slot.value,
        prepared: slot.prepared.map((preparation) => ({ id: ids.get(preparation.spell) ?? null, expended: preparation.expended })),
      }])),
    },
  });
  const items = [...itemByKey.values(), ...plan.lore.map(({ name, rank }) => ({
    _id: uniqueId(), name, type: "lore", system: { proficient: { value: rank } },
  }))];
  items.push(...plan.spellcasting.map(castingItem));
  const escape = (value) => value.replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char]);
  const actor = await Actor.create({
    name: plan.name, type: "character", items,
    system: {
      abilities: Object.fromEntries(Object.entries(plan.value).map(([key, mod]) => [key, { mod }])),
      details: { level: { value: plan.level }, keyability: { value: plan.key }, xp: { value: plan.xp }, languages: { value: plan.languages },
        biography: { campaignNotes: plan.notes.split("\n\n").filter(Boolean).map((note) => `<p>${escape(note).replaceAll("\n", "<br>")}</p>`).join("") } },
      attributes: { hp: { value: plan.hp, temp: plan.tempHP } },
      resources: { heroPoints: { value: plan.hero }, focus: { value: plan.focus } }, skills: plan.skills,
    },
  }, { keepEmbeddedIds: true, renderSheet: true });
  if (!actor) throw new Error("Foundry did not create the actor.");
  if (plan.freeArchetype && !worldArchetype) {
    ui.notifications.warn("Turn on Free Archetype in the world to use its dedicated feat slots. The imported feats are on the actor.");
  }
  ui.notifications.info(`Created ${actor.name} at level ${plan.level}.`);
}

function forgeMacro(c) {
  const data = JSON.stringify(forgeTransfer(c), null, 2).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `// Wayfinder actor transfer for Pathfinder 2e. Creates a new actor from installed compendiums.
const plan = ${data};
try {
  await (${createForgeActor.toString()})(plan);
} catch (error) {
  ui.notifications.error(error.message);
}`;
}

function forgeView(c) {
  const missing = [["ancestry", ancestryEntry(c)], ["background", backgroundEntry(c)], ["class", classEntry(c)]]
    .filter(([, entry]) => !entry).map(([name]) => name);
  return `${card(`Transfer level ${c.level} to Forge`, `<p>Copy the macro and run it in a Pathfinder 2e world as a Foundry <strong>Script</strong> macro. It creates a new actor using the compendiums installed in that world.</p>
    ${missing.length ? `<p class="muted">Choose a library ${escapeHTML(missing.join(", "))} in Build to enable transfer.</p>` : `
      <p class="muted">The transfer includes the current spellcasting entries, known spells, preparations, and expended slots. Review equipment, manual adjustments, and world settings in Foundry.</p>
      <textarea class="forge-script" aria-label="Foundry Script macro" rows="8" readonly>\n${escapeHTML(forgeMacro(c))}</textarea>`}`,
    missing.length ? '<button type="button" data-view="build">Open Build</button>' : '<button type="button" data-plan="copy-macro">Copy macro</button>')}
    ${card("Spellcasting", '<p class="muted">Use the Spells tab to review the casting entries before copying the macro.</p>', '<button type="button" data-view="spells">Open Spells</button>')}`;
}
