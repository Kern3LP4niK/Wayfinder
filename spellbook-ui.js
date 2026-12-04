"use strict";

const spellAction = (command, name, source = "", extra = "") =>
  `<button type="button" data-spell-action="${command}" data-source="${escapeHTML(source)}" ${extra}>${name}</button>`;
const spellModeLabels = { prepared: "Prepared", spontaneous: "Spontaneous", flexible: "Flexible prepared", focus: "Focus", ritual: "Ritual", innate: "Innate" };

function spellControl(source, key, value, options, placeholder) {
  return select(key, value, options, placeholder)
    .replace(`data-path="${key}"`, `data-spell-field="${key}" data-source="${escapeHTML(source)}"`);
}

function spellNumber(source, key, value, min, max, nullable = false, extra = "") {
  return numberField(key, value, min, max, nullable)
    .replace(`data-path="${key}"`, `data-spell-field="${key}" data-source="${escapeHTML(source)}" ${extra}`);
}

function spellText(source, key, value, placeholder = "") {
  return textField(key, value, placeholder, 80)
    .replace(`data-path="${key}"`, `data-spell-field="${key}" data-source="${escapeHTML(source)}"`);
}

function knownSpellList(c, source, rows, pool) {
  const byRank = new Map();
  for (const row of rows) {
    if (!byRank.has(row.rank)) byRank.set(row.rank, []);
    byRank.get(row.rank).push(row);
  }
  const repertoire = source.mode === "spontaneous";
  const group = repertoire ? "Repertoire" : ["focus", "ritual", "innate"].includes(source.kind) ? "Known spells" : "Available spells";
  return `<section class="spell-known"><h3>${group}</h3>${rows.length ? [...byRank].sort(([a], [b]) => a - b).map(([rank, spells]) =>
    `<div class="spell-group"><strong>${spellRankLabel(rank)}</strong>
    <div class="rule-list">${spells.map((row) => {
      const key = escapeHTML(row.key);
      const entry = row.entry;
      const signature = isSignature(source, row, c.level);
      const signatureButton = repertoire && source.signatures && source.signatures !== "all" && rank
        ? spellAction("signature", signature ? "Remove signature" : "Make signature", source.id, `data-key="${key}" aria-pressed="${signature}"`) : "";
      const edits = row.automatic || row.offList ? "" :
        spellAction("replace", "Replace spell", source.id, `data-key="${key}"`)
        + spellAction("remove", `Remove from level ${c.level}`, source.id, `data-key="${key}" class="ghost"`);
      const focus = source.kind === "focus" && (!isCantrip(entry) || entry.traits.includes("psi") || /\bAmp\b/.test(entry.description ?? ""));
      const use = focus ? spellAction(isCantrip(entry) ? "amp" : "focus-cast", isCantrip(entry) ? "Amp cantrip" : "Spend Focus Point", source.id,
        `data-key="${key}"${pool.remaining ? "" : " disabled"}`) : "";
      const history = row.historyUnassigned && source.kind !== "manual" && source.kind !== "innate" ? field("Level learned",
        spellControl(source.id, "learned-level", "", Array.from({length: row.gained}, (_, i) => i + 1)
          .filter((level) => level >= Math.max(1, row.rank * 2 - 1, source.gained ?? 1)).map((level) => [level, `Level ${level}`]), "Unassigned")
          .replace('data-spell-field="learned-level"', `data-spell-field="learned-level" data-key="${key}"`)) : "";
      const label = [signature ? "Signature" : "", source.id === "class:sorcerer" && row.offList ? "Bloodline gift" : "",
        row.override ? "GM exception" : "",
        row.historyUnassigned ? "Imported · level unassigned" : `Level ${row.gained}`].filter(Boolean).join(" · ");
      return catalogCard(entry, history + signatureButton + use + edits, `<span class="rule-level">${label}</span>`);
    }).join("")}</div></div>`).join("") : '<p class="muted">No spells recorded for this entry.</p>'}</section>`;
}

function removedSpellList(c, source, known) {
  const resolved = new Set(known.filter((row) => row.gained === c.level).map(({ replaces }) => replaces));
  const rows = source.state.spells.filter((row) => row.removed === c.level && !resolved.has(row.key) && catalogById.has(row.id));
  if (!rows.length) return "";
  return `<section class="spell-removals"><h3>Removed at level ${c.level}</h3>
    ${rows.map(({ key, id }) => `<div class="spell-tools"><strong>${escapeHTML(catalogById.get(id).name)}</strong>
      ${spellAction("replace", "Choose replacement", source.id, `data-key="${escapeHTML(key)}"`)}
      ${spellAction("restore", "Restore spell", source.id, `data-key="${escapeHTML(key)}" class="ghost"`)}
    </div>`).join("")}</section>`;
}

function preparedSlots(source, known, day) {
  return spellRanks.filter((rank) => source.slots[rank]).map((rank) => {
    const eligible = known.filter((item) => canPrepareSpell(source, item, rank));
    const options = eligible.map((item) => [item.key, item.entry.name]);
    return `<fieldset class="spell-rank"><legend>${spellRankLabel(rank)} · ${source.slots[rank]}</legend>
      ${Array.from({ length: source.slots[rank] }, (_, slot) => {
        const current = day.prepared[rank]?.[slot] ?? "";
        const spent = rank > 0 && day.expended[rank]?.[slot];
        const valid = options.some(([key]) => key === current);
        const choices = current && !valid ? [...options, [current, "Previously prepared · unavailable", true]] : options;
        const selectSlot = spellControl(source.id, "prepare", current, choices, "Choose spell").replace('data-spell-field="prepare"',
          `data-spell-field="prepare" data-rank="${rank}" data-index="${slot}"`);
        return `<div class="prepared-spell${spent ? " expended" : ""}">${field(rank === 0 ? `Cantrip ${slot + 1}` : `Slot ${slot + 1}`, selectSlot)}
          ${rank ? spellAction("prepared-use", spent ? "Restore" : "Cast", source.id,
            `data-rank="${rank}" data-index="${slot}"${!spent && !valid ? " disabled" : ""}`) : ""}</div>`;
      }).join("")}</fieldset>`;
  }).join("");
}

function pooledSlots(c, source, known, day) {
  const flexible = source.mode === "flexible";
  const collectionLimit = source.slots.slice(1).reduce((sum, value) => sum + value, 0);
  const inCollection = known.filter((item) => day.collection.includes(item.key) && item.rank);
  const available = flexible ? inCollection : known;
  const collection = flexible ? `<fieldset><legend>Daily spell collection · ${inCollection.length} / ${collectionLimit}</legend>
    <div class="spell-collection">${known.filter((item) => item.rank > 0).map((item) => {
      const picked = day.collection.includes(item.key);
      return spellAction("collection", `${picked ? "Remove" : "Prepare"} ${escapeHTML(item.entry.name)}`, source.id,
        `data-key="${escapeHTML(item.key)}" aria-pressed="${picked}"${!picked && inCollection.length >= collectionLimit ? " disabled" : ""}`);
    }).join("") || '<p class="muted">Add ranked spells before preparing a collection.</p>'}</div>
    ${inCollection.length && !inCollection.some((item) => minimumSpellRank(item.entry) === 1) && source.slots[1]
      ? '<p class="muted">Include a 1st-rank spell in the collection.</p>' : ""}</fieldset>` : "";
  const cantrips = flexible && source.slots[0] ? preparedSlots({ ...source, slots: source.slots.map((value, rank) => rank ? 0 : value) }, known, day) : "";
  return collection + cantrips + spellRanks.filter((rank) => rank && source.slots[rank]).map((rank) => {
    const max = source.slots[rank];
    const used = Math.min(max, day.used[rank] ?? 0);
    const eligible = available.filter((item) => canCastRepertoire(source, item, rank, c.level));
    return `<form class="spell-pool" data-spell-form="cast" data-source="${escapeHTML(source.id)}" data-rank="${rank}">
      <div><strong>${spellRankLabel(rank)}</strong><small>${max - used} / ${max} remaining</small></div>
      <label class="field"><span>Spell to cast</span><select name="spell"${!eligible.length ? " disabled" : ""}>
        ${eligible.map((item) => `<option value="${escapeHTML(item.key)}">${escapeHTML(item.entry.name)}</option>`).join("") || '<option>None available</option>'}
      </select></label>
      <button type="submit"${!eligible.length || used >= max ? " disabled" : ""}>Cast</button>
      ${spellAction("restore-rank", "Restore", source.id, `data-rank="${rank}"${used ? "" : " disabled"}`)}</form>`;
  }).join("");
}

function castingSettings(c, source) {
  const manual = source.kind === "manual" || source.kind === "innate" && source.id.startsWith("manual:");
  const legacy = source.id === "manual:legacy";
  const state = source.state;
  const regular = !["focus", "ritual", "innate"].includes(source.kind);
  const fields = [
    manual && !legacy ? field("Entry name", spellText(source.id, "label", state.label)) : "",
    (manual && !legacy && source.kind !== "innate") || source.kind === "archetype" && !source.modeFixed ? field("Casting type",
      spellControl(source.id, "mode", state.mode, Object.entries(spellModeLabels).filter(([mode]) => castingModes.includes(mode)), "Automatic")) : "",
    source.kind !== "ritual" && !source.traditionFixed && !source.draconic && !source.summoner ? field("Tradition", spellControl(source.id, "tradition", state.tradition,
      valuesOf(magicTraditions), source.tradition ? `Automatic · ${source.tradition}` : "Choose tradition")) : "",
    source.kind !== "ritual" && !source.castingLocked ? field("Casting attribute", spellControl(source.id, "key", state.key, attributeOptions, `Automatic · ${ATTRIBUTES[source.key]}`)) : "",
    source.kind !== "ritual" && !source.castingLocked ? field("Spell proficiency override", spellControl(source.id, "rank", state.rank ?? "", rankOptions, `Automatic · ${RANKS[source.proficiency]}`)) : "",
  ].filter(Boolean);
  if (!fields.length && !regular) return "";
  return `<details class="spell-config" data-casting-config="${escapeHTML(source.id)}"><summary>Entry settings${regular ? " and slot overrides" : ""}</summary>
    <div class="fields">${fields.join("")}</div>
    ${regular ? `<fieldset><legend>Slot overrides for level ${c.level}</legend><div class="fields">${spellRanks.map((rank) =>
      field(spellRankLabel(rank), spellNumber(source.id, "limit", state.limits[c.level]?.[rank], 0, 20, true, `data-rank="${rank}"`))).join("")}</div>
      <p class="muted">Blank fields use the calculated counts.</p></fieldset>` : ""}</details>`;
}

function spellSourceCard(c, stats, source, known, focus) {
  const id = source.id;
  const day = source.state.days[c.level] ?? { prepared: [], expended: [], used: [], collection: [] };
  const casting = !source.castingLocked && !["focus", "ritual", "innate"].includes(source.kind);
  const attack = (stats.values[source.key] ?? 0) + proficiency(c.level, source.proficiency) + (c.saveAdjustments.spell ?? 0);
  const summary = id === "ritual" ? "" : `<p class="muted">${escapeHTML([source.draconic ? source.state.exemplar : source.summoner ? source.state.eidolon : "",
    source.summoner ? editionLabel(!source.legacySummoner) : "",
    source.castingLocked ? "Summoner Dedication" : spellModeLabels[source.mode], source.tradition,
    source.castingLocked ? "" : `${signed(attack)} spell attack · DC ${10 + attack}`].filter(Boolean).join(" · "))}</p>`;
  const font = id === "special:font" ? field("Divine font", spellControl(id, "font", c.casting.font,
    [["heal", "Healing font"], ["harm", "Harmful font"]], "Choose font")) : "";
  const focusControls = id === "focus" ? `<div class="focus-controls"><p><strong>${focus.remaining} / ${focus.max}</strong> Focus Points</p>
    ${spellAction("refocus", `Refocus · recover ${focus.recovery}`, id, `${focus.remaining >= focus.max ? "disabled" : ""}`)}
    ${field("Pool maximum override", spellNumber(id, "focus-max", c.casting.focus[c.level]?.max, 0, 3, true))}</div>` : "";
  return card(escapeHTML(source.label), `${summary}${source.requirement ? `<p class="muted">${escapeHTML(source.requirement)}</p>` : ""}
    ${source.draconic ? '<button type="button" data-plan="level" data-level="1" data-focus-target="dragon-exemplar">Edit dragon exemplar in Progression</button>' : ""}
    ${source.summoner ? `<button type="button" data-plan="level" data-level="${source.gained}" data-focus-target="eidolon-choices">Edit eidolon in Progression</button>` : ""}
    ${source.summoner ? '<p class="muted">Summoner Dedication grants Manifest Eidolon and bars tandem actions such as Act Together.</p>' : ""}
    ${source.dragon ? `<p class="muted">Initial Eidolon Ability grants the dragon’s ${source.legacySummoner ? "Breath Weapon" : "Dragon Breath"}.</p>` : ""}
    ${font}${focusControls}
    ${casting && !source.tradition && !source.draconic && !source.summoner ? '<p class="muted">Choose a tradition in Entry settings to filter its spell list.</p>' : ""}
    ${casting ? `<div class="spell-slots">${source.mode === "prepared" ? preparedSlots(source, known, day)
      : pooledSlots(c, source, known, day)}</div>` : ""}
    ${source.castingLocked ? "" : knownSpellList(c, source, known, focus) + removedSpellList(c, source, known)}
    ${castingSettings(c, source)}`, source.castingLocked || id === "special:first-world-magic" ? "" : spellAction("browse", "Add spell", id));
}

function spellSlotChangeText(count, rank) {
  const amount = Math.abs(count);
  const unit = rank ? `rank ${rank} ${amount === 1 ? "slot" : "slots"}` : `cantrip ${amount === 1 ? "place" : "places"}`;
  return `${count > 0 ? "Gain" : "Lose"} ${amount} ${unit}`;
}

function spellLevelChecklistBody(changes) {
  return `<div class="spell-level-checklist">${changes.map(({ source, slots, choices, learned, boundedSwap }) => {
    const capacities = slots.flatMap((count, rank) => count ? [spellSlotChangeText(count, rank)] : []);
    const granted = learned.filter((row) => row.automatic && !row.planned || row.offList).map((row) => row.entry.name);
    const picked = learned.filter((row) => (!row.automatic || row.planned) && !row.offList).map((row) => row.entry.name);
    return `<section class="slot"><h3>${escapeHTML(source.label)}</h3>
      ${capacities.length ? `<p>${escapeHTML(capacities.join(" · "))}</p>` : ""}
      ${boundedSwap ? `<p class="spell-choice-open">${source.summoner
        ? "Add a spell at each newly available rank or lower, and remove the spells from the rank you lost."
        : "Review which spells to keep or replace as your available ranks change."}</p>` : ""}
      ${granted.length ? `<p>Granted automatically · ${escapeHTML([...new Set(granted)].join(", "))}</p>` : ""}
      ${picked.length ? `<p>Recorded this level · ${escapeHTML([...new Set(picked)].join(", "))}</p>` : ""}
      ${choices.some(({ gained, missing, history }) => gained || missing || history) ? `<ul>${choices.filter(({ gained, missing, history }) => gained || missing || history)
        .map(({ label, target, gained, missing, recorded, history, repertoire }) => `<li><strong>${escapeHTML(label)}</strong>${repertoire
          ? ` · ${repertoire.total} total (${target} to choose + 1 bloodline gift${repertoire.gifts.length ? ` · ${escapeHTML(repertoire.gifts.join(", "))}` : " pending"})`
          : gained ? ` · ${gained} new ${gained === 1 ? "choice" : "choices"}` : ""}
          · ${recorded} of ${target} ${repertoire ? "choices " : ""}recorded${choiceStatus(missing, history)}</li>`).join("")}</ul>` : ""}
      ${choices.some(({ key, missing }) => missing && !key.startsWith("signature"))
        ? `<div class="spell-tools">${spellAction("browse", "Add spell", source.id)}</div>` : ""}</section>`;
  }).join("")}</div>`;
}

function choiceStatus(missing, history) {
  if (!missing && !history) return " · Complete";
  return `${missing ? ` · <span class="spell-choice-open">${missing} open</span>` : ""}${history
    ? ` · <span class="choice-history">History to confirm (${history})</span>` : ""}`;
}

function spellHistoryLink(c) {
  const level = c.foundry.level;
  return `<p class="muted">Forge lists the spells you knew at level ${level}. Confirm their learning levels to place them on this roadmap.</p>
    <button type="button" data-plan="level" data-next-view="spells" data-level="${level}">Place imported spells</button>`;
}

function spellbook(c, stats) {
  const sources = stats.casting;
  const spells = effectiveSpellRecords(c, sources, stats.abilities);
  const focus = spellFocus(c, sources, spells);
  const changes = spellLevelChanges(spellLevelPlan(c, sources, spells), spellPlanAt(c, c.level - 1));
  const assigned = new Set([...spells.values()].flat().map((row) => row.id));
  const pending = stats.abilities.filter(({ entry }) => spellKind(entry) && !assigned.has(entry.id));
  return `${card(`Spellcasting at level ${c.level}`, `<p class="muted">Cantrips and focus spells heighten to rank ${spellHeightening(c.level)}. Preparations and spent slots are tracked for this level.</p>
    <div class="spell-tools">${spellAction("add-entry", "Add custom entry")}
      ${sources.some((source) => source.id === "focus") ? "" : spellAction("add-focus", "Track focus spells")}
      ${spellAction("daily", "Reset daily resources")}</div>`, '<button type="button" data-view="roadmap">Change level</button>')}
    ${changes.length ? card(`Level ${c.level} spellcasting checklist`, spellLevelChecklistBody(changes)
      + (changes.some(({ choices }) => choices.some(({ history }) => history)) ? spellHistoryLink(c) : "")) : ""}
    ${pending.length ? card("Unassigned spells", `<p class="muted">Add a casting entry to assign these roadmap spells.</p><p>${escapeHTML(pending.map(({ entry }) => entry.name).join(", "))}</p>`) : ""}
    ${sources.map((source) => spellSourceCard(c, stats, source, spells.get(source.id), focus)).join("")}`;
}

function updateSpellUI() {
  const open = new Set(Array.from(byId("screen").querySelectorAll("[data-casting-config][open]"),
    (details) => details.dataset.castingConfig));
  save();
  render();
  for (const details of byId("screen").querySelectorAll("[data-casting-config]")) details.open = open.has(details.dataset.castingConfig);
}

function handleSpellField(control, eventType) {
  const fieldName = control.dataset.spellField;
  if (!fieldName) return false;
  if (eventType !== "change") return true;
  const c = character();
  const { source, rank, index } = control.dataset;
  const state = ensureSpellcastingState(c, source);
  if (fieldName === "font") c.casting.font = control.value;
  else if (fieldName === "limit") {
    state.limits[c.level] ??= Array(11).fill(null);
    state.limits[c.level][rank] = control.value === "" ? null : integer(control.value, 0, 20);
  } else if (fieldName === "focus-max") {
    c.casting.focus[c.level] ??= { spent: 0, max: null, other: false };
    c.casting.focus[c.level].max = control.value === "" ? null : integer(control.value, 0, 3);
  } else if (fieldName === "prepare") {
    const day = ensureCastingDay(state, c.level);
    day.prepared[rank] ??= [];
    day.prepared[rank][index] = control.value;
  } else if (fieldName === "rank") {
    state.rank = control.value === "" ? null : integer(control.value, 0, 4);
  } else if (fieldName === "learned-level" && control.value) {
    const spell = state.spells.find(({ key }) => key === control.dataset.key);
    const spellEntry = spell && catalogById.get(spell.id);
    if (spell?.historyUnassigned && spellEntry) {
      const level = integer(control.value, 1, spell.gained);
      const earlier = spellcastingSources({ ...c, level }).find((entry) => entry.id === source);
      if (earlier && (spell.override || !spellEligibility(spellEntry, earlier, level, spell.rank).length)) {
        spell.gained = level;
        spell.historyUnassigned = false;
      }
    }
  } else if (["mode", "tradition", "key", "label", "exemplar", "eidolon"].includes(fieldName)) {
    state[fieldName] = control.value.trim().slice(0, 80);
  }
  updateSpellUI();
  return true;
}

function handleSpellSubmit(event) {
  if (event.target.dataset.spellForm !== "cast") return false;
  event.preventDefault();
  const c = character();
  const rank = Number(event.target.dataset.rank);
  const sources = spellcastingSources(c);
  const source = sources.find((entry) => entry.id === event.target.dataset.source);
  const day = ensureCastingDay(ensureSpellcastingState(c, source.id), c.level);
  const key = new FormData(event.target).get("spell");
  const row = effectiveSpellRecords(c, sources).get(source.id).find((item) => item.key === key);
  if (canCastRepertoire(source, row, rank, c.level) && (source.mode !== "flexible" || day.collection.includes(key))
    && (day.used[rank] ?? 0) < source.slots[rank]) {
    day.used[rank] = (day.used[rank] ?? 0) + 1;
    updateSpellUI();
  }
  return true;
}

function handleSpellClick(button) {
  const c = character();
  const { spellAction: action, source: id, rank: rankValue, index: indexValue, key } = button.dataset;
  const rank = Number(rankValue);
  const index = Number(indexValue);
  if (action === "add-entry") {
    const id = `manual:${makeId()}`;
    const state = ensureSpellcastingState(c, id);
    state.addedAt = c.level;
    state.mode = "prepared";
    updateSpellUI();
    return;
  }
  if (action === "add-focus") {
    ensureSpellcastingState(c, "focus");
    updateSpellUI();
    return;
  }
  if (action === "daily") {
    for (const state of Object.values(c.casting.entries)) {
      const day = state.days[c.level];
      if (day) { day.used = emptySpellSlots(); day.expended = []; }
    }
    if (c.casting.focus[c.level]) Object.assign(c.casting.focus[c.level], { spent: 0, other: false });
    updateSpellUI();
    return;
  }
  const sources = spellcastingSources(c);
  const source = sources.find((row) => row.id === id);
  if (!source || source.castingLocked) return;
  const spells = effectiveSpellRecords(c, sources);
  const known = spells.get(id);
  const item = known.find((row) => row.key === key);
  const stored = source.state.spells.find((row) => row.key === key);
  const editable = item && !item.automatic && !item.offList;
  if (action === "browse" || action === "replace") {
    if (action === "replace" && (!stored || !editable && stored.removed !== c.level)) return;
    libraryPick = { level: c.level, spellSource: id, replaceSpell: action === "replace" ? key : "" };
    resetLibraryFilters();
    view = "library";
    render();
    byId("screen").querySelector('[data-plan-field="query"]')?.focus();
    return;
  }
  if (action === "remove") {
    if (!stored || !editable) return;
    setSpellRemoval(stored, c.level, true);
    updateSpellUI();
    byId("screen").querySelector(`.spell-removals [data-spell-action="replace"][data-key="${CSS.escape(key)}"]`)?.focus();
    return;
  }
  if (action === "restore") {
    if (stored?.removed !== c.level) return;
    if (known.some((row) => sameKnownSpell(row, catalogById.get(stored.id), stored.rank))) {
      alert("This spell is already recorded at that rank.");
      return;
    }
    setSpellRemoval(stored, c.level, false);
    updateSpellUI();
    return;
  }
  const state = ensureSpellcastingState(c, id);
  const day = ensureCastingDay(state, c.level);
  if (action === "signature" && item && source.signatures && source.signatures !== "all") {
    const active = isSignature(source, item, c.level);
    const others = known.filter((row) => row.key !== key && isSignature(source, row, c.level));
    if (!active && (source.signatures === "rank" ? others.some((row) => row.rank === item.rank) : others.length >= source.signatures)) {
      alert("Remove an existing signature spell before selecting another for this entry.");
      return;
    }
    let signedSpell = stored;
    if (!signedSpell) {
      signedSpell = { id: item.id, key, gained: item.gained, rank: item.rank, removed: 0, override: "", signatures: [] };
      state.spells.push(signedSpell);
    }
    signedSpell.signatures = [...signedSpell.signatures.filter((record) => record.level !== c.level), { level: c.level, value: !active }]
      .sort((a, b) => a.level - b.level);
  } else if (action === "collection" && item) {
    const maximum = source.slots.slice(1).reduce((sum, value) => sum + value, 0);
    if (day.collection.includes(key)) day.collection = day.collection.filter((entry) => entry !== key);
    else if (known.filter((row) => day.collection.includes(row.key)).length < maximum) day.collection.push(key);
  } else if (action === "prepared-use" && rank > 0 && index < source.slots[rank]) {
    const prepared = known.find((row) => row.key === day.prepared[rank]?.[index]);
    day.expended[rank] ??= [];
    if (day.expended[rank][index] || canPrepareSpell(source, prepared, rank)) day.expended[rank][index] = !day.expended[rank][index];
  } else if (action === "restore-rank") day.used[rank] = Math.max(0, (day.used[rank] ?? 0) - 1);
  else if (["focus-cast", "amp", "refocus"].includes(action)) {
    const focus = spellFocus(c, sources, spells);
    const pool = c.casting.focus[c.level] ??= { spent: 0, max: null, other: false };
    if (action === "refocus") {
      pool.spent = Math.max(0, focus.max - focus.remaining - focus.recovery);
      pool.other = false;
    } else if (item && focus.remaining > 0) {
      pool.spent = focus.max - focus.remaining + 1;
      if (c.className === "Psychic" && action !== "amp" && !item.entry.traits.includes("psychic")) pool.other = true;
    }
  }
  updateSpellUI();
}

function castingLibrarySource(c) {
  return libraryPick?.spellSource ? spellcastingSources({ ...c, level: libraryPick.level }).find((source) => source.id === libraryPick.spellSource) : null;
}

function spellBeingReplaced(source) {
  const { replaceSpell, level } = libraryPick ?? {};
  return replaceSpell && source.state.spells.find((row) => row.key === replaceSpell
    && row.gained <= level && (!row.removed || row.removed >= level));
}

function sameKnownSpell(row, entry, rank) {
  const known = row.entry ?? catalogById.get(row.id);
  return row.rank === rank && known && entry && spellNameKey(known.name) === spellNameKey(entry.name);
}

function spellPickerRanks(entry, source, level, gm, replacement, known) {
  const expected = ["focus", "ritual"].includes(source.kind) ? source.kind : "normal";
  if (spellKind(entry) !== expected) return [];
  const min = minimumSpellRank(entry);
  const highest = gm ? 10 : highestSpellSlot(source.slots);
  const candidates = source.mode === "spontaneous" && replacement ? [replacement.rank]
    : source.mode === "spontaneous" && min ? spellRanks.slice(min, Math.max(min, highest) + 1) : [min];
  return candidates.filter((rank) => rank >= min && Boolean(rank) === Boolean(min)
    && (!replacement || !sameKnownSpell(replacement, entry, rank))
    && !known.some((row) => sameKnownSpell(row, entry, rank))
    && (gm || !spellEligibility(entry, source, level, rank).length));
}

function spellLibraryCard(entry, source, level, ranks, replacing) {
  const reasons = new Map(ranks.map((rank) => [rank, spellEligibility(entry, source, level, rank)]));
  const blocked = ranks.every((rank) => reasons.get(rank).length);
  const findings = blocked ? reasons.get(ranks[0]).map((message) => ({ type: "error", message }))
    : ["rare", "uncommon", "unique"].includes(entry.rarity)
      ? [{ type: "review", message: `Confirm access to this ${entry.rarity} spell.` }] : [];
  const selectRank = ranks.length > 1 ? `<label class="field"><span>Learn at rank</span><select data-learn-spell-rank>
    ${ranks.map((rank) => `<option value="${rank}">${rank}${reasons.get(rank).length ? " · GM exception" : ""}</option>`).join("")}</select></label>` : "";
  const label = blocked ? "Choose with GM exception" : replacing ? "Replace spell" : "Add spell";
  return catalogCard(entry, `${eligibilityReasons(findings)}${selectRank}
    <button type="button" data-plan="pick" data-id="${escapeHTML(entry.id)}" data-spell-rank="${ranks[0]}">${label}</button>`, eligibilityBadge(findings));
}

function learnLibrarySpell(c, source, entry, button, gm) {
  const level = libraryPick.level;
  const rank = Number(button.parentElement.querySelector("[data-learn-spell-rank]")?.value ?? button.dataset.spellRank);
  const replacement = spellBeingReplaced(source);
  if (libraryPick.replaceSpell && !replacement) return;
  const preview = { ...c, level };
  const active = effectiveSpellRecords(preview, spellcastingSources(preview)).get(source.id);
  if (!spellPickerRanks(entry, source, level, gm, replacement, active).includes(rank)) return;
  const state = ensureSpellcastingState(c, source.id);
  if (state.spells.length >= 250) {
    alert("This casting entry has reached its spell record limit.");
    return;
  }
  const nextRemoval = replacement?.removed > level ? replacement.removed : replacement?.laterRemovals?.[0];
  const nextLearning = state.spells.filter((row) => row.gained > level && (!row.removed || row.removed > row.gained)
    && sameKnownSpell(row, entry, rank)).map((row) => row.gained);
  const removed = Math.min(nextRemoval ?? Infinity, ...nextLearning);
  if (replacement) setSpellRemoval(replacement, level, true);
  state.spells.push({ id: entry.id, key: makeId(), gained: level, rank, removed: Number.isFinite(removed) ? removed : 0,
    replaces: replacement?.key ?? "", override: gm ? spellEligibility(entry, source, level, rank).join(" ") : "", signatures: [] });
  libraryPick = null;
  view = "spells";
  updateSpellUI();
}
