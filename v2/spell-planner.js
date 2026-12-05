"use strict";

function canChooseSignature(source, spell) {
  return Boolean(spell?.rank && source.mode === "spontaneous" && source.signatures && source.signatures !== "all");
}

function plannerSignatureStar(c, source, spell) {
  const active = isSignature(source, spell, c.level);
  if (canChooseSignature(source, spell)) {
    const label = `Signature spell for ${spell.entry.name} at rank ${spell.rank}`;
    return spellAction("signature", active ? "★" : "☆", source.id,
      `class="signature-star" data-key="${escapeHTML(spell.key)}" aria-label="${escapeHTML(label)}" aria-pressed="${active}"
      title="${active ? "Clear signature spell" : "Mark as signature spell"}"`);
  }
  return active ? '<span class="signature-star automatic" role="img" aria-label="Automatic signature spell" title="Automatic signature spell">★</span>' : "";
}

function plannerSpellList(c, source, rows) {
  const byRank = new Map();
  for (const spell of rows) {
    if (!byRank.has(spell.rank)) byRank.set(spell.rank, []);
    byRank.get(spell.rank).push(spell);
  }
  const title = source.mode === "spontaneous" ? "Repertoire"
    : ["focus", "ritual", "innate"].includes(source.kind) ? "Known spells" : "Available spells";
  return `<section class="spell-known"><h3>${title}</h3>${rows.length ? [...byRank].sort(([a], [b]) => a - b).map(([rank, spells]) =>
    `<section class="spell-group"><h4>${spellRankLabel(rank)}</h4>
    <ul class="planner-spells">${spells.map((row) => {
      const key = escapeHTML(row.key);
      const edits = row.automatic || row.offList ? "" :
        spellAction("replace", "Replace spell", source.id, `data-key="${key}"`)
        + spellAction("remove", `Remove from level ${c.level}`, source.id, `data-key="${key}" class="ghost"`);
      const history = row.historyUnassigned && source.kind !== "manual" && source.kind !== "innate" ? field("Level learned",
        spellControl(source.id, "learned-level", "", Array.from({ length: row.gained }, (_, i) => i + 1)
          .filter((level) => level >= Math.max(1, row.rank * 2 - 1, source.gained ?? 1)).map((level) => [level, `Level ${level}`]), "Unassigned")
          .replace('data-spell-field="learned-level"', `data-spell-field="learned-level" data-key="${key}"`)) : "";
      const label = [source.id === "class:sorcerer" && row.offList ? "Bloodline gift" : "",
        row.override ? "GM exception" : "", row.historyUnassigned ? "Imported · level unassigned" : `Level ${row.gained}`].filter(Boolean).join(" · ");
      return `<li class="planner-spell-row">${catalogCard(row.entry, history + edits, `<span class="rule-level">${label}</span>`)}
        ${plannerSignatureStar(c, source, row)}</li>`;
    }).join("")}</ul></section>`).join("") : '<p class="muted">No spells recorded for this entry.</p>'}</section>`;
}

function plannerSpellSource(c, source, known) {
  const { id, castingLocked } = source;
  const mode = ["focus", "ritual", "innate"].includes(source.kind) ? "" : spellModeLabels[source.mode];
  const details = [source.draconic ? source.state.exemplar : source.eidolon?.name,
    source.summoner ? editionLabel(!source.legacySummoner) : "",
    castingLocked ? "Summoner Dedication" : mode, source.tradition].filter(Boolean);
  const font = id === "special:font" ? field("Divine font", spellControl(id, "font", c.casting.font,
    [["heal", "Healing font"], ["harm", "Harmful font"]], "Choose font")) : "";
  const capacities = !castingLocked && !["focus", "ritual", "innate"].includes(source.kind)
    ? source.slots.flatMap((count, rank) => count
      ? [rank ? `Rank ${rank} · ${count} ${count === 1 ? "slot" : "slots"}` : `Cantrips · ${count}`]
      : [])
    : [];
  return card(escapeHTML(source.label), `
    ${details.length ? `<p class="muted">${escapeHTML(details.join(" · "))}</p>` : ""}
    ${source.requirement ? `<p class="muted">${escapeHTML(source.requirement)}</p>` : ""}
    ${source.draconic ? '<button type="button" data-plan="level" data-level="1" data-focus-target="dragon-exemplar">Edit dragon exemplar in Progression</button>' : ""}
    ${source.summoner ? `<button type="button" data-plan="level" data-level="${source.gained}" data-focus-target="eidolon-choices">Edit eidolon in Progression</button>` : ""}
    ${font}
    ${capacities.length ? `<ul class="spell-capacity" aria-label="Spell capacity at this level">${capacities.map((capacity) => `<li>${capacity}</li>`).join("")}</ul>` : ""}
    ${castingLocked ? "" : plannerSpellList(c, source, known) + removedSpellList(c, source, known)}
    ${castingSettings(c, source)}`, castingLocked || id === "special:first-world-magic" ? "" : spellAction("browse", "Add spell", id));
}

function spellPlanner(c, stats) {
  const sources = stats.casting;
  const spells = effectiveSpellRecords(c, sources, stats.abilities);
  const changes = spellLevelChanges(spellLevelPlan(c, sources, spells), spellPlanAt(c, c.level - 1));
  const assigned = new Set([...spells.values()].flat().map((row) => row.id));
  const pending = stats.abilities.filter(({ entry }) => spellKind(entry) && !assigned.has(entry.id));
  return `
    ${changes.length ? card(`Level ${c.level} spell choices`, spellLevelChecklistBody(changes)
      + (changes.some(({ choices }) => choices.some(({ history }) => history)) ? spellHistoryLink(c) : "")) : ""}
    ${pending.length ? card("Unassigned spells", `<p class="muted">Add a spell entry to assign these roadmap spells.</p><p>${escapeHTML(pending.map(({ entry }) => entry.name).join(", "))}</p>`) : ""}
    ${sources.map((source) => plannerSpellSource(c, source, spells.get(source.id))).join("")}
    <div class="spell-tools spell-entry-tools">${spellAction("add-entry", "Add custom spell entry")}
      ${sources.some((source) => source.id === "focus") ? "" : spellAction("add-focus", "Add focus spell entry")}</div>`;
}

function togglePlannerSignature(c, source, known, spell, stored, button) {
  if (!canChooseSignature(source, spell)) return;
  const active = isSignature(source, spell, c.level);
  const otherSignatures = known.filter((row) => row.key !== spell.key && isSignature(source, row, c.level));
  if (!active && (source.signatures === "rank"
    ? otherSignatures.some((row) => row.rank === spell.rank)
    : otherSignatures.length >= source.signatures)) {
    alert(source.signatures === "rank" ? `Clear the current rank ${spell.rank} signature star first.`
      : "Clear an existing signature star before selecting another for this entry.");
    return;
  }
  const state = ensureSpellcastingState(c, source.id);
  const selection = stored ?? { id: spell.id, key: spell.key, gained: spell.gained, rank: spell.rank, removed: 0, override: "", signatures: [] };
  selection.signatures = selection.signatures.filter(({ level }) => level !== c.level);
  selection.signatures.push({ level: c.level, value: !active });
  selection.signatures.sort((a, b) => a.level - b.level);
  if (!stored) state.spells.push(selection);
  const sourceId = CSS.escape(button.dataset.source);
  const key = CSS.escape(button.dataset.key);
  updateSpellUI();
  byId("screen").querySelector(`[data-spell-action="signature"][data-source="${sourceId}"][data-key="${key}"]`)?.focus({ preventScroll: true });
}
