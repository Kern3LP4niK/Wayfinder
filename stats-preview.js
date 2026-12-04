"use strict";

const defaultStatsGroups = ["core", "attributes", "skills"];

function previewStatLines(rows) {
  return `<dl class="stats-lines">${rows.map(([label, value, detail]) =>
    `<div><dt>${escapeHTML(label)}${detail ? `<small>${escapeHTML(detail)}</small>` : ""}</dt><dd>${escapeHTML(value)}</dd></div>`).join("")}</dl>`;
}

function previewStatsContent(c, stats, expanded) {
  const group = (id, label, body) => `<details class="stats-block" data-stats-group="${id}"${expanded.has(id) ? " open" : ""}>
    <summary>${label}</summary>${body}</details>`;
  const list = (items) => `<ul class="stats-list">${items.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`;
  const rank = (key) => RANKS[c.rankOverrides[key] ?? stats.defaultRanks[key]];
  const base = [
    ["Maximum HP", stats.maxHP], ["Armor Class", stats.ac], ["Speed", `${stats.speed} ft`],
    ...["perception", "fort", "ref", "will"].map((key) => [STAT_NAMES[key], signed(stats[key]), rank(key)]),
    ["Class DC", stats.classDC ?? "—"],
    ...(stats.spellDC == null ? [] : [["Spell attack", signed(stats.spellAttack)], ["Spell DC", stats.spellDC]]),
  ];
  const attributes = attributeKeys.map((key) => [ATTRIBUTES[key], signed(stats.values[key]), stats.partials.has(key) ? "Partial boost" : ""]);
  const trained = skillGrants(c);
  const multiclass = multiclassSkillPlan(c, stats.abilities);
  const skill = (key, label, attribute, adjustment) => {
    const skillRank = c.skillEntries[key]?.rank ?? activeSkillIncreases(c, skillBaseRank(c, key, trained), key, stats.abilities, multiclass);
    return [label, signed(skillModifier(c, stats, { attribute, rank: skillRank, adjustment })), RANKS[skillRank]];
  };
  const lore = new Map(grantedLore(c, stats.abilities).map(({ name }) => [name, 0]));
  for (const { name, adjustment } of c.lore) if (name.trim()) lore.set(name, adjustment);
  const skills = [...Object.entries(SKILLS).map(([name, attribute]) => skill(name, name, attribute, c.skillEntries[name]?.adjustment ?? 0)),
    ...[...lore].map(([name, adjustment]) => skill(`Lore: ${name}`, name, "int", adjustment))];

  const spells = effectiveSpellRecords(c, stats.casting, stats.abilities);
  const focus = spellFocus(c, stats.casting, spells);
  const cast = stats.casting.flatMap((source) => {
    const rows = spells.get(source.id);
    const slots = source.slots.flatMap((count, rank) => count ? [[spellRankLabel(rank), count]] : []);
    if (source.castingLocked || !rows.length && !slots.length) return [];
    return [`<h4>${escapeHTML(source.label)}</h4>${slots.length ? previewStatLines(slots) : ""}
      ${rows.length ? list(rows.map(({ entry, rank }) => `${entry.name}${rank ? ` · Rank ${rank}` : ""}`)) : ""}`];
  }).join("");
  const armor = ARMOR.map((key) => [STAT_NAMES[key], rank(key)]);
  const strikes = c.strikes.filter(({ name }) => name.trim()).map((strike) =>
    [strike.name, strikeModifiers(c, stats, strike).map(signed).join(" / "), strike.damage]);
  const languages = languagesAt(c).map(languageLabel);
  const abilities = stats.abilities.map(({ entry, gained }) => `${entry.name} · Level ${gained}`);

  return group("core", "Defenses and checks", previewStatLines(base))
    + group("attributes", "Attributes", previewStatLines(attributes))
    + group("skills", "Skills and Lore", previewStatLines(skills))
    + group("armor", "Armor and strikes", previewStatLines([...armor, ...strikes]))
    + group("languages", "Languages", languages.length ? list(languages) : '<p class="muted">No languages recorded.</p>')
    + (cast || focus.max ? group("spells", "Spellcasting", (focus.max ? previewStatLines([["Maximum Focus Points", focus.max]]) : "") + cast) : "")
    + (abilities.length ? group("abilities", "Feats, features, and equipment", list(abilities)) : "");
}
