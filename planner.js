"use strict";

const catalogLabels = {
  action: "Actions", ancestry: "Ancestries", background: "Backgrounds", class: "Classes",
  condition: "Conditions", deity: "Deities", effect: "Effects", equipment: "Equipment",
  familiar: "Familiar abilities", feat: "Feats", feature: "Features", heritage: "Heritages",
  spell: "Spells and rituals",
};
const catalogSearch = new Map(catalog.items.map((entry) => [
  entry.id, [entry.name, entry.source, entry.category, ...(entry.traits ?? []), ...(entry.tags ?? []),
    ...(entry.traditions ?? [])].filter(Boolean).join(" ").toLowerCase(),
]));
const identityFields = { ancestry: "ancestry", background: "background", class: "className", heritage: "heritageId" };
const libraryFilter = { query: "", kind: "", edition: "", gm: false, limit: 30 };
const dedicationLockHelp = "Normally, you need two additional feats from your current archetype before taking a different dedication. Turn this on if your GM waives that requirement for this campaign. Each feat’s other prerequisites still apply.";
let libraryPick = null;
let auditAllLevels = false;
const foundationLabels = { ancestry: "Ancestry", heritage: "Heritage", background: "Background", class: "Class" };
const startingLabels = { ...foundationLabels, finish: "Finish" };
let classFirst = false;
let stackedFoundation = false;
try {
  classFirst = localStorage.getItem("wayfinder.foundation-order") === "class-first";
  stackedFoundation = localStorage.getItem("wayfinder.foundation-layout") === "stacked";
} catch {}
const foundationOrder = () => classFirst ? Object.keys(foundationLabels).reverse() : Object.keys(foundationLabels);
let foundationTab = foundationOrder()[0];

function foundationEditor(c, sections) {
  const order = [...foundationOrder(), "finish"];
  const values = {
    ancestry: displayChoice(c.ancestry, c.customAncestry), heritage: heritageEntry(c)?.name || c.heritage,
    background: displayChoice(c.background, c.customBackground), class: displayChoice(c.className, c.customClass),
  };
  const controls = `<div class="fields foundation-controls">
    ${field("Character name", textField("name", c.name, "Name your character"))}
    ${field("Starting order", select("preferences.foundationOrder", classFirst ? "class-first" : "ancestry-first",
      [["ancestry-first", "Ancestry first"], ["class-first", "Class first"]]))}
    ${field("Starting layout", select("preferences.foundationLayout", stackedFoundation ? "stacked" : "tabs",
      [["tabs", "Tabs"], ["stacked", "Stacked"]]))}</div>`;
  if (stackedFoundation) return controls + `<div class="foundation-stack">${order.map((kind) =>
    `<section class="foundation-panel" id="foundation-${kind}" aria-labelledby="foundation-tab-${kind}">
      <h3 id="foundation-tab-${kind}" tabindex="-1">${startingLabels[kind]}</h3>${sections[kind]}</section>`).join("")}</div>`;

  const index = order.indexOf(foundationTab);
  const stepButton = (kind, direction) => kind
    ? `<button type="button" data-plan="foundation-tab" data-tab="${kind}">${direction} · ${startingLabels[kind]}</button>` : "";
  const paging = `<div class="plan-actions foundation-paging">
    ${stepButton(order[index - 1], "Previous")}${stepButton(order[index + 1], "Next")}</div>`;
  return controls + `<div class="foundation-tabs" role="tablist" aria-label="Starting choices">${order.map((kind) =>
    `<button type="button" id="foundation-tab-${kind}" data-plan="foundation-tab" data-tab="${kind}"
      role="tab" aria-selected="${kind === foundationTab}" tabindex="${kind === foundationTab ? "0" : "-1"}" aria-controls="foundation-${kind}">
      <strong>${startingLabels[kind]}</strong>${values[kind] ? `<small>${escapeHTML(values[kind])}</small>` : ""}</button>`).join("")}</div>
    ${order.map((kind) => `<div class="foundation-panel" id="foundation-${kind}" role="tabpanel" aria-labelledby="foundation-tab-${kind}"${kind === foundationTab ? "" : " hidden"}>
      ${kind === foundationTab ? sections[kind] + paging : ""}</div>`).join("")}`;
}

function ancestrySlug(c) {
  return ancestryEntry(c)?.path.split("/").at(-1).replace(/\.json$/, "");
}

function slug(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function availableHeritages(c) {
  const ancestry = ancestrySlug(c);
  const approved = c.roadmap[1]?.waivers["identity:heritageId"]?.entry;
  return (catalogTypes.get("heritage") ?? []).filter((entry) => !entry.ancestry || entry.ancestry === ancestry || entry.id === approved);
}

function fitsBuild(entry, c, slot) {
  const ancestry = ancestrySlug(c);
  const heritage = heritageEntry(c);
  const traits = entry.traits ?? [];
  if (slot === "ancestry" && ancestry) {
    const eligible = [ancestry, ...(heritage?.traits ?? []), ...(heritage ? [slug(heritage.name)] : [])];
    return eligible.some((trait) => traits.includes(trait)) || traits.includes("ancestry");
  }
  if (slot === "class" && classEntry(c)) {
    return traits.includes(slug(c.className)) || traits.includes("archetype")
      || ["archetype", "class-archetype"].includes(entry.category);
  }
  return true;
}

function entryKind(entry) {
  if (entry.kind === "feat" && entry.category) return `${entry.category.replaceAll("-", " ")} feat`;
  if (entry.kind === "spell") {
    if (entry.category === "ritual") return "Ritual";
    if (entry.traits.includes("cantrip")) return "Cantrip";
    if (entry.traits.includes("focus")) return "Focus spell";
  }
  return {
    feature: "Feature", equipment: "Equipment", familiar: "Familiar ability", deity: "Deity",
    ancestry: "Ancestry", background: "Background", class: "Class", heritage: "Heritage",
    spell: "Spell", action: "Action", condition: "Condition", effect: "Effect", unknown: "Reference",
  }[entry.kind] ?? "Feat";
}

const editionLabel = (remaster) => remaster ? "Current" : "Legacy";

function entryMetadata(entry) {
  let level;
  if (entry.kind === "spell" && entry.level > 0 && !entry.traits.includes("cantrip")) level = `Rank ${entry.level}`;
  else if (entry.kind !== "spell" && entry.level >= 0) level = `Level ${entry.level}`;
  return [entryKind(entry), level, entry.action, entry.rarity && entry.rarity !== "common" ? entry.rarity : "",
    entry.source, entry.source ? editionLabel(entry.remaster) : ""].filter(Boolean).join(" · ");
}

function catalogSource(entry) {
  const revision = entry.sourceRevision ?? catalog.revision;
  const sourcePath = entry.sourceRevision ? entry.path.replace(/^packs\//, "packs/pf2e/") : entry.path;
  const path = sourcePath?.split("/").map(encodeURIComponent).join("/");
  return path && /^[0-9a-f]{40}$/.test(revision)
    ? `<a href="https://github.com/foundryvtt/pf2e/blob/${revision}/${path}">Source entry</a>` : "";
}

function foundryReference(entry) {
  const uuid = compendiumUuid(entry);
  return uuid
    ? `@UUID[${uuid}]{${entry.name.replace(/[{}]/g, "")}}`
    : entry?.name ?? "";
}

function entryDetails(entry, trailing = "") {
  const mechanics = Object.entries(entry.details ?? {}).filter(([, value]) => value || value === 0);
  const traits = [...(entry.traits ?? []), ...(entry.traditions ?? [])];
  return `<div class="rule-body">
    ${traits.length ? `<div class="rule-traits">${traits.map((trait) => `<span>${escapeHTML(trait)}</span>`).join("")}</div>` : ""}
    ${entry.prerequisites?.length ? `<p><strong>Prerequisites</strong> ${escapeHTML(entry.prerequisites.join(", "))}</p>` : ""}
    ${mechanics.length ? `<dl class="rule-mechanics">${mechanics.map(([label, value]) =>
      `<div><dt>${escapeHTML(label)}</dt><dd>${escapeHTML(value)}</dd></div>`).join("")}</dl>` : ""}
    ${entry.description ? `<div class="rule-text">${escapeHTML(entry.description)}</div>` : ""}
    <div class="rule-footer">${catalogSource(entry)}${foundryReference(entry).startsWith("@UUID[")
      ? `<button type="button" class="ghost" data-plan="copy-link" data-id="${escapeHTML(entry.id)}">Copy Foundry link</button>` : ""}${trailing}</div>
  </div>`;
}

function catalogCard(entry, trailing = "", caption = "") {
  return `<details class="rule-card"><summary><span><strong>${escapeHTML(entry.name)}</strong>
    <small>${escapeHTML(entryMetadata(entry))}</small></span>${caption}</summary>${entryDetails(entry, trailing)}</details>`;
}

function learnedAbilities(active) {
  if (!active.length) return "";
  return card("Abilities and equipment", `<div class="rule-list">${active.map(({ entry, gained }) =>
    catalogCard(entry, "", `<span class="rule-level">Gained at ${gained}</span>`)).join("")}</div>`, "", "learned");
}

function plannedSkills(c, level, step) {
  const count = skillIncreaseCount(c, level);
  if (!count) return "";
  const loreKeys = [...new Set([...c.lore, ...grantedLore(c)].map((lore) => lore.name.trim()).filter(Boolean).map((name) => `Lore: ${name}`))];
  const previous = { ...c, level: level - 1 };
  const trained = skillGrants(c);
  const previousAbilities = activeAbilities(previous);
  const grantedThisLevel = [...automaticEntriesAt(c, level), ...planEntriesAt(c, level)];
  return `<fieldset><legend>Skill increases</legend><div class="fields">${Array.from({ length: count }, (_, i) => {
    const current = step.skills[i] ?? "";
    const options = [...skillKeys, ...loreKeys].map((name) => {
      const already = step.skills.slice(0, i).filter((selected) => selected === name).length;
      const initial = c.skillEntries[name]?.rank;
      const base = activeSkillIncreases(previous, skillBaseRank(c, name, trained), name, previousAbilities);
      const newGrant = Math.max(0, ...grantedThisLevel.map((entry) => entry.facts?.skills?.[name.toLowerCase()] ?? 0));
      const rank = Math.max(base, newGrant, step.bonusSkills.slice(0, bonusTrainingCount(c, level)).includes(name) ? 1 : 0) + already;
      const atCap = rank >= maximumSkillRank(level);
      const disabled = initial != null || atCap;
      const label = name.startsWith("Lore: ") ? name.slice(6) : name;
      return [name, `${label} · ${initial != null ? "manual rank" : RANKS[Math.min(4, rank)]}`, disabled && name !== current];
    });
    if (current && !options.some(([value]) => value === current)) options.push([current, `${current} · unavailable`]);
    const target = select(`roadmap.${level}.skills.${i}`, current, options, "Choose skill");
    return field(count > 1 ? `Skill increase ${i + 1}` : "Skill increase", target);
  }).join("")}</div></fieldset>`;
}

function plannedTraining(c, level, step) {
  const count = bonusTrainingCount(c, level);
  if (!count && !step.bonusSkills.some(Boolean)) return "";
  if (!count) return '<p class="muted">Stored Intelligence training becomes active if your modifier increases at this level.</p>';
  const previous = { ...c, level: level - 1 };
  const abilities = activeAbilities(previous);
  const trained = skillGrants(c);
  return `<fieldset><legend>Skill training from Intelligence</legend>
    <div class="fields">${Array.from({ length: count }, (_, i) => {
      const current = step.bonusSkills[i] ?? "";
      const options = skillKeys.map((name) => {
        const rank = c.skillEntries[name]?.rank ?? activeSkillIncreases(previous, skillBaseRank(c, name, trained), name, abilities);
        const alreadySelected = step.bonusSkills.some((skill, index) => skill === name && index !== i);
        return [name, name, (rank > 0 || alreadySelected) && current !== name];
      });
      return field("New trained skill", select(`roadmap.${level}.bonusSkills.${i}`, current, options, "Choose skill"));
    }).join("")}</div></fieldset>`;
}

function eligibilityKind(findings) {
  return findings.some(({ type }) => type === "error") ? "blocked" : findings.length ? "check" : "eligible";
}

function eligibilityBadge(findings) {
  const kind = eligibilityKind(findings);
  const label = { blocked: "GM exception needed", check: "Check with GM", eligible: "Eligible" }[kind];
  return `<span class="eligibility-status ${kind}"${findings.length ? ` title="${escapeHTML(findings.map(({ message }) => message).join(" "))}"` : ""}>${label}</span>`;
}

function eligibilityReasons(findings) {
  return findings.length ? `<ul class="eligibility-reasons">${findings.map(({ message }) => `<li>${escapeHTML(message)}</li>`).join("")}</ul>` : "";
}

function waiverControls(step, level, key, id, findings = []) {
  if (!id) return "";
  const approved = step.waivers[key]?.entry === id;
  if (!approved && !findings.length) return "";
  const button = `<button type="button" class="ghost" data-plan="waive" data-slot="${escapeHTML(key)}" data-id="${escapeHTML(id)}"
    aria-pressed="${approved}">${approved ? "Remove GM exception" : "Record GM exception"}</button>`;
  return `<div class="choice-eligibility">${approved ? '<span class="eligibility-status check">GM exception recorded</span>' : eligibilityBadge(findings)}
    ${eligibilityReasons(findings)}<div class="choice-waiver">${button}${approved ?
    field("GM note", textField(`roadmap.${level}.waivers.${key}.note`, step.waivers[key].note, "Optional reason", 500)) : ""}</div></div>`;
}

function featureChoiceFields(c, entries, step, level, featFindings, title = "Feature choices") {
  const present = new Set();
  const fields = entries.flatMap((entry) => catalogChoiceSpecs(entry).flatMap((choice) => {
    const key = featureChoiceKey(entry, choice);
    if (present.has(key)) return [];
    present.add(key);
    const selected = step.features[key] ?? "";
    const path = `roadmap.${level}.features.${key}`;
    if (choice.lore) return [field(`${entry.name} · Lore specialty`, textField(path, selected, "e.g. Sailing"))];
    if (choice.skillRank || choice.trainedSkill) {
      const options = skillKeys.filter((name) => !choice.skills || choice.skills.includes(name.toLowerCase()));
      const reason = (choice.newSkill || choice.trainedSkill) && skillChoiceFinding(c, entry, choice, level);
      return [`<div class="choice-field">${field(`${entry.name} · Skill`, select(path, selected, valuesOf(options), "Choose skill"))}
        ${waiverControls(step, level, key, selected, reason ? [{ type: "error", message: reason }] : [])}</div>`];
    }
    if (choice.featCategory) {
      const chosen = catalogById.get(selected);
      return [`<div class="slot"><div class="slot-header"><strong>${escapeHTML(entry.name)} · Granted feat</strong>
        <div><button type="button" data-plan="choose-grant" data-slot="${escapeHTML(key)}" data-id="${escapeHTML(entry.id)}">${chosen ? "Change" : "Choose"}</button>
        ${chosen ? `<button type="button" class="ghost" data-plan="clear-grant" data-slot="${escapeHTML(key)}">Clear</button>` : ""}</div></div>
        ${chosen ? catalogCard(chosen) : '<p class="muted">Choose the additional feat granted by this feature.</p>'}
        ${waiverControls(step, level, key, selected, featFindings.get(key))}</div>`];
    }
    const options = featureOptions(choice);
    const label = choice.label ?? ((entry.choices?.length ?? 0) > 1 ? choice.flag.replace(/([A-Z])/g, " $1").toLowerCase() : "");
    return options.length ? [field(label ? `${entry.name} · ${label}` : entry.name,
      select(path, selected, options.map((option) => [option.id, option.name]), "Choose option"))] : [];
  }));
  return fields.length ? `<fieldset><legend>${escapeHTML(title)}</legend><div class="fields">${fields.join("")}</div></fieldset>` : "";
}

function dedicationTrainingFields(level, training) {
  return [...training.values()].filter((row) => row.gained === level && (row.choices.length || row.granted.length)).map(({ entry, choices, granted }) =>
    `<fieldset><legend>${escapeHTML(entry.name)} skill training</legend>
    ${granted.length ? `<p class="muted">Training granted · ${escapeHTML(granted.join(", "))}</p>` : ""}
    <div class="fields">${choices.map(({ key, label, options, chosen, stored }) => field(label,
      select(`roadmap.${level}.features.${key}`, stored, [...valuesOf(options), ...(stored && !chosen ? [[stored, `${stored} · already trained or unavailable`]] : [])], "Choose skill"))).join("")}</div></fieldset>`).join("");
}

function additionalGrantFields(c, entries, step, featFindings) {
  const sources = [...new Set(entries)].filter((entry) => entry.id && ["feat", "feature", "action"].includes(entry.kind));
  const choices = sources.map(({id, name}) => [id, name]);
  const rows = step.extraGrants.map((grant, i) => {
    const base = `roadmap.${c.level}.extraGrants.${i}`;
    const chosen = catalogById.get(grant.value);
    return `<div class="slot"><div class="fields">
      ${field("Granting feat or feature", select(`${base}.source`, grant.source, choices, "Choose source"))}
      ${field("Grant", select(`${base}.kind`, grant.kind, [["training", "Skill training"], ["increase", "Skill increase"], ["feat", "Additional feat"]]))}
      ${grant.kind === "feat" ? `<div class="grant-picker"><button type="button" data-plan="choose-supplement" data-id="${grant.id}"${grant.source ? "" : " disabled"}>${chosen ? "Change feat" : "Choose feat"}</button>
        ${chosen ? ` <span>${escapeHTML(chosen.name)}</span>` : ""}</div>`
        : field("Skill", select(`${base}.value`, grant.value, valuesOf(skillKeys), "Choose skill"))}
    </div>${grant.kind === "feat" ? waiverControls(step, c.level, `grant:${grant.id}`, grant.value, featFindings.get(`grant:${grant.id}`)) : ""}
    <button type="button" class="ghost" data-plan="remove-grant" data-id="${grant.id}">Remove granted choice</button></div>`;
  }).join("");
  if (!sources.length && !rows) return "";
  return `<details class="rule-card manual-grants"${rows ? " open" : ""}><summary><strong>Other granted choices</strong></summary>
    <div class="rule-body"><p class="muted">Record a choice granted by a feat or feature that Wayfinder does not offer automatically.</p>
    ${rows}<div><button type="button" data-plan="add-grant"${sources.length ? "" : " disabled"}>Add granted choice</button></div></div></details>`;
}

function review(c) {
  const level = auditAllLevels ? 20 : c.level;
  const { issues, approved } = validateBuild({ ...c, level });
  issues.sort((a, b) => a.level - b.level);
  approved.sort((a, b) => a.level - b.level);
  const counts = ["error", "incomplete", "review", "history"].map((type) => issues.filter((issue) => issue.type === type).length);
  const label = { error: "Fix", incomplete: "Finish", review: "Verify", history: "History to confirm" };
  const levelLink = (level, focus) => `<button type="button" data-plan="level" data-level="${level}"${focus ? ` data-focus-target="${escapeHTML(focus)}"` : ""}>Level ${level}</button>`;
  return `${card(`Build review through level ${level}`, `
    <p class="review-summary">${counts.some(Boolean) ? `${counts[0]} rules issues · ${counts[1]} incomplete · ${counts[2]} need manual review${counts[3] ? ` · ${counts[3]} history ${counts[3] === 1 ? "note" : "notes"}` : ""}` : "All supported checks pass."}</p>
    ${issues.length ? `<ul class="review-list">${issues.map((issue) => `<li>${issue.spells
      ? `<button type="button" data-plan="level" data-level="${issue.level}" data-next-view="spells">Level ${issue.level} spells</button>`
      : levelLink(issue.level, issue.focusTarget)}
      <span class="review-label ${issue.type}">${label[issue.type]}</span><span>${escapeHTML(issue.message)}</span></li>`).join("")}</ul>` : ""}`,
    `<div class="plan-actions"><button type="button" data-plan="audit-range">${auditAllLevels ? `Audit through level ${c.level}` : "Audit all 20 levels"}</button>
      ${c.foundry ? '<button type="button" data-view="import-review">Review Foundry import</button>' : ""}
      <button type="button" data-view="roadmap">Open progression</button></div>`)}
    ${approved.length ? card("GM exceptions", `<ul class="review-list">${approved.map((row) => `<li>${levelLink(row.level)}
      <span><strong>${escapeHTML(row.subject)}</strong>${row.reason ? ` · ${escapeHTML(row.reason)}` : ""}
      ${row.findings.length ? `<small>${escapeHTML(row.findings.map((issue) => issue.message).join(" "))}</small>` : ""}</span></li>`).join("")}</ul>`) : ""}`;
}

function levelChoicesText(c, level, dedicationTraining) {
  const step = c.roadmap[level];
  const starting = level === 1 ? [
    displayChoice(c.className, c.customClass), displayChoice(c.ancestry, c.customAncestry),
    heritageEntry(c)?.name || c.heritage.trim(), displayChoice(c.background, c.customBackground),
    ...startingSkillChoices(c).chosen,
  ].filter(Boolean) : [];
  const names = [...starting, ...(step?.skills ?? []).filter(Boolean).map((name) => name.replace(/^Lore: /, "")),
    ...(step?.bonusSkills ?? []).filter(Boolean),
    ...(step?.languages ?? []).filter(Boolean).map(languageLabel),
    ...[...dedicationTraining.values()].filter(({ gained }) => gained === level)
      .flatMap(({ granted, improved }) => [...granted, ...Object.keys(improved)]),
    ...[...Object.values(step?.slots ?? {}), ...Object.values(step?.features ?? {}), ...step?.extras ?? []]
      .flatMap((id) => catalogById.get(id)?.name ?? []),
    ...(c.milestoneBoosts[level] ?? []).filter(Boolean).map((key) => ATTRIBUTES[key]),
    ...Object.values(c.casting.entries).flatMap((source) => source.spells.filter((spell) => !spell.historyUnassigned && spell.gained === level && spell.removed !== level)
      .flatMap((spell) => catalogById.get(spell.id)?.name ?? []))];
  return [...new Set(names)];
}

function levelAdvancementChoices(c, level, entries, summoner, skillHistory, dedicationTraining, languages) {
  const step = c.roadmap[level] ?? blankPlanStep();
  const rows = [];
  const hasSnapshot = level <= (c.foundry?.level ?? 0);
  const add = (label, values, total = 1, candidates = 0, key = "") => {
    if (!total) return;
    const chosen = values.filter(Boolean);
    const remaining = Math.max(0, total - chosen.length);
    const history = hasSnapshot ? Math.min(remaining, candidates) : 0;
    rows.push({ label, chosen, missing: remaining - history, history, key });
  };
  if (level === 1) {
    const attributes = getAttributes({ ...c, level });
    for (const pending of attributes.pending) add(pending[0].toUpperCase() + pending.slice(1), []);
    add("Heritage", [heritageEntry(c)?.name || c.heritage]);
    const profile = characterClass(c);
    if (profile.skillChoices?.length > 1) add("Class skill", [profile.skillChoices.includes(c.classSkill) && c.classSkill]);
    const { chosen, required } = startingSkillChoices(c);
    add("Starting skill training", chosen, required, skillHistory.training.length);
    if (sorcererBloodline(c)?.name === "Bloodline: Draconic") {
      add("Dragon exemplar tradition", [draconicTradition(c)]);
    }
    if (c.className === "Cleric") add("Divine font", [{ heal: "Healing font", harm: "Harmful font" }[c.casting.font]]);
  }
  for (const slot of featSlots(c, level)) add(slot.label, [catalogById.get(step.slots[slot.id])?.name], 1, 0, slot.id);
  const distinct = (values) => [...new Set(values.filter(Boolean))];
  if (MILESTONES.includes(level)) add("Attribute boosts", distinct(c.milestoneBoosts[level]).map((key) => ATTRIBUTES[key]), 4);
  const increases = skillIncreaseCount(c, level);
  add("Skill increases", step.skills.slice(0, increases), increases, skillHistory.ranks);
  const training = bonusTrainingCount(c, level);
  add("Training from Intelligence", step.bonusSkills.slice(0, training), training, skillHistory.training.length);
  const language = languages.rows.get(level);
  add("Languages", language.chosen.map(languageLabel), language.count, language.history);
  for (const entry of new Set(entries)) for (const spec of catalogChoiceSpecs(entry)) {
    if (!spec.featCategory && !spec.skillRank && !spec.trainedSkill && !spec.lore && !featureOptions(spec).length) continue;
    const key = featureChoiceKey(entry, spec);
    const value = step.features[key];
    add(`${entry.name} choice`, [catalogById.get(value)?.name ?? value], 1, 0, key);
  }
  for (const grant of step.extraGrants) {
    const entry = entries.find(({ id }) => id === grant.source);
    if (grant.kind === "training" && dedicationTraining.has(`${grant.source}@${level}`)
        || grant.kind === "increase" && isMulticlassSkillMastery(entry)) continue;
    add(entry ? `${entry.name} additional choice` : "Additional granted choice",
      [entry && (grant.kind === "feat" ? catalogById.get(grant.value)?.name : grant.value)], 1, 0, `grant:${grant.id}`);
  }
  if (summoner?.gained === level) {
    add("Eidolon", [summoner.eidolon?.name], 1, 0, "eidolon-choices");
    if (summoner.eidolon && !summoner.traditionFixed) {
      add("Dragon eidolon tradition", [summoner.tradition], 1, 0, "eidolon-choices");
    }
  }
  for (const { entry, gained, choices } of dedicationTraining.values()) {
    if (gained === level) add(`${entry.name} skill choices`, choices.map(({ chosen }) => chosen), choices.length);
  }
  if (summoner && MILESTONES.includes(level)) add("Eidolon boosts", distinct(c.eidolonBoosts[level]).map((key) => ATTRIBUTES[key]), 4);
  return rows;
}

function advancementChecklist(c, stats, automatic, tasks, spellChanges, auditedFeats) {
  const level = c.level;
  const before = level > 1 ? sheetStats({ ...c, level: level - 1 }) : null;
  const gains = [`Maximum HP ${before ? `${signed(stats.maxHP - before.maxHP)} · ` : ""}${stats.maxHP} total`];
  for (const [key, label] of Object.entries(STAT_NAMES)) {
    const rank = stats.defaultRanks[key];
    if (rank > (before?.defaultRanks[key] ?? 0)) gains.push(`${label} becomes ${RANKS[rank]}`);
  }
  if (automatic.length) gains.push(...new Set(automatic.map(({name}) => name)));
  const imported = c.foundry?.level === level;
  const spellHistory = spellChanges.some(({ choices }) => choices.some(({ history }) => history));
  const featStatus = new Map(auditedFeats.flatMap(({ record, findings }) => {
    if (isWaived(c, record)) return [[record.key, '<span class="eligibility-status check">GM exception recorded</span>']];
    return findings.length ? [[record.key, eligibilityBadge(findings)]] : [];
  }));
  return card(`Level ${level} checklist`, `<div class="level-checklist">
    <section><h3>Automatic gains</h3><ul>${gains.map((gain) => `<li>${escapeHTML(gain)}</li>`).join("")}</ul></section>
    ${tasks.length ? `<section><h3>Build choices</h3><ul>${tasks.map(({ label, chosen, missing, history, key }) => `<li><strong>${escapeHTML(label)}</strong>
      ${chosen.length ? ` · ${escapeHTML(chosen.join(", "))}` : ""}${featStatus.has(key) ? ` · ${featStatus.get(key)}` : choiceStatus(missing, history)}</li>`).join("")}</ul>
      ${tasks.some(({ history }) => history) ? `<p class="muted">Forge records these choices at level ${c.foundry.level}. Confirm when you gained them to complete the history.</p>
      ${tasks.some(({ label, history }) => label === "Starting skill training" && history) ? '<button type="button" data-view="skills">Review starting skills</button>' : ""}` : ""}</section>` : ""}
    ${spellChanges.length ? `<section><div class="slot-header"><h3>Spellcasting</h3><button type="button" data-view="spells">Plan spells</button></div>
      ${spellLevelChecklistBody(spellChanges)}${spellHistory ? spellHistoryLink(c) : ""}</section>` : ""}
    ${imported ? `<section><div class="slot-header"><h3>Forge snapshot</h3><button type="button" data-view="import-review">Review import</button></div>
      <p>Current Forge skill ranks apply from level ${level}. Record earlier skill increases and learning levels as you confirm them.</p></section>` : ""}
    </div>`);
}

function progressionLevels(c, skillHistory, dedicationTraining, languages) {
  let previous = new Map();
  return Array.from({ length: 20 }, (_, index) => {
    const level = index + 1;
    const automatic = automaticEntriesAt(c, level);
    const entries = [...automatic, ...planEntriesAt(c, level)];
    const plan = spellPlanAt(c, level);
    const summoner = plan.get("archetype:summoner")?.source;
    const tasks = levelAdvancementChoices(c, level, entries, summoner, skillHistory, dedicationTraining, languages);
    const spellChanges = spellLevelChanges(plan, previous);
    previous = plan;
    const requirements = [...tasks, ...spellChanges.flatMap(({ source, choices }) =>
      choices.filter(spellChoiceChanged).map((choice) => ({ ...choice, label: `${source.label} · ${choice.label}` })))];
    const outstanding = requirements.filter(({ missing, history }) => missing || history);
    const open = outstanding.reduce((total, choice) => total + choice.missing, 0);
    const history = outstanding.reduce((total, choice) => total + choice.history, 0);
    const slotChanges = spellChanges.flatMap(({ slots }) => slots.flatMap((count, rank) => count ? [spellSlotChangeText(count, rank)] : []));
    const picks = levelChoicesText(c, level, dedicationTraining);
    const highlights = [...new Set([...automatic.map(({ name }) => name), ...slotChanges])];
    const openLabels = [...new Set(outstanding.filter(({ missing }) => missing).map(({ label }) => label))];
    return { level, automatic, entries, summoner, tasks, spellChanges, open, history, highlights, picks, openLabels, outstanding };
  });
}

function levelChoiceSummary({ level, outstanding, open, history }) {
  if (!outstanding.length) return '<p class="muted">All tracked choices for this level are recorded.</p>';
  const labels = [open ? `${open} ${open === 1 ? "choice" : "choices"} open` : "", history ? `History to confirm (${history})` : ""];
  return `<details class="rule-card level-choice-summary">
    <summary><strong>${labels.filter(Boolean).join(" · ")}</strong></summary>
    <div class="rule-body"><ul>${outstanding.map(({ label, missing, history, key }) =>
      `<li>${escapeHTML(label)}${choiceStatus(missing, history)}
        ${key === "eidolon-choices" ? `<button type="button" data-plan="level" data-level="${level}" data-focus-target="eidolon-choices">Edit eidolon</button>` : ""}</li>`).join("")}</ul></div></details>`;
}

function eidolonChoiceFields(source) {
  const { id, state, eidolon, legacySummoner, tradition, traditionFixed } = source;
  const options = eidolonTypes.filter((type) => legacySummoner ? type.legacy : type.current)
    .map(({ name }) => [name, name]);
  const rulesUrl = eidolon?.url ?? (legacySummoner ? `${eidolonRulesUrl}?Remaster=0` : eidolonRulesUrl);
  const traditions = magicTraditions.map((key) => [key, key[0].toUpperCase() + key.slice(1)]);
  return `<fieldset id="eidolon-choices" tabindex="-1"><legend>Eidolon</legend>
    <div class="fields">
      ${field("Eidolon type", spellControl(id, "eidolon", eidolon?.name ?? "", options, "Choose an eidolon"))}
      ${eidolon && !traditionFixed ? field("Eidolon tradition", spellControl(id, "tradition", tradition, traditions, "Choose tradition")) : ""}
    </div>
    ${!eidolon && state.eidolon ? `<p class="muted">Previously recorded as ${escapeHTML(state.eidolon)}. Choose an eidolon for this edition.</p>` : ""}
    ${traditionFixed ? `<p class="muted">Tradition · ${traditions.find(([key]) => key === tradition)[1]}</p>` : ""}
    <p><a href="${rulesUrl}" target="_blank" rel="noopener noreferrer">${eidolon ? "Eidolon rules" : "Browse eidolons"} on Archives of Nethys</a></p>
    </fieldset>`;
}

function progressionLadder(c, levels) {
  const status = ({ level, open, history }) => !c.className && level > 1 ? ""
    : [open ? `${open} ${open === 1 ? "choice" : "choices"} open` : !history ? "Choices recorded" : "",
      history ? "History to confirm" : ""].filter(Boolean).join(" · ");
  return `<aside class="card progression-ladder" aria-label="Level progression">
    <div class="card-heading"><h2>Levels 1–20</h2></div>
    <ol class="progression-levels">${levels.map((row) => {
      const gains = row.highlights.join(" · ");
      const recorded = row.picks.join(", ");
      const pending = c.className || row.level === 1 ? row.openLabels.join(", ") : "";
      return `<li><button type="button" data-plan="level" data-level="${row.level}"${row.level === c.level ? ' aria-current="step"' : ""}>
        <strong class="progression-number">Level ${row.level}</strong><span class="progression-level-text">
        ${gains ? `<span title="${escapeHTML(gains)}">${escapeHTML(gains)}</span>` : ""}
        ${recorded ? `<span class="progression-recorded" title="${escapeHTML(recorded)}">${escapeHTML(recorded)}</span>` : ""}
        ${pending && !recorded ? `<span class="progression-pending" title="${escapeHTML(pending)}">${escapeHTML(pending)}</span>` : ""}
        ${status(row) ? `<small class="${row.open ? "spell-choice-open" : "muted"}">${status(row)}</small>` : ""}
      </span></button></li>`;
    }).join("")}</ol>
  </aside>`;
}

function draconicExemplarFields(c) {
  const bloodline = sorcererBloodline(c);
  if (bloodline?.name !== "Bloodline: Draconic") return "";
  const id = "class:sorcerer";
  const state = spellcastingState(c, id);
  const tradition = draconicTradition(c);
  const giftName = draconicGiftLine(bloodline, tradition)?.match(/2nd:\s*([^;]+)/i)?.[1];
  return `<fieldset id="dragon-exemplar" tabindex="-1"><legend>Draconic bloodline · Dragon exemplar</legend><div class="fields">
    ${field("Exemplar tradition", spellControl(id, "tradition", tradition, magicTraditions.map((key) => [key, key[0].toUpperCase() + key.slice(1)]), "Choose tradition"))}
    ${field("Specific dragon (optional)", spellText(id, "exemplar", state.exemplar))}
    </div>${tradition ? `<p class="muted">Trained in ${escapeHTML(traditionSkill[tradition])} and Intimidation${giftName ? ` · Rank 2 gift ${escapeHTML(giftName)}` : ""}</p>` : ""}</fieldset>`;
}

function startingChoices(c, { entries, step, featRows, attachedChoices, featFindings, languages, spellChanges, manualGrants }) {
  const { chosen, granted, required } = startingSkillChoices(c);
  const options = required == null ? "" : `<fieldset><legend>Starting skill training</legend>
    <p class="muted">${chosen.length} of ${required} chosen${granted.size ? ` · Granted ${escapeHTML([...granted].join(", "))}` : ""}</p>
    <div class="starting-skills">${skillKeys.filter((name) => !granted.has(name)).map((name) =>
      `<label class="checkline">${checkbox(`skillTraining.${name}`, chosen.includes(name))} ${name}</label>`).join("")}</div></fieldset>`;
  const identity = { ancestry: ancestryEntry(c), heritage: heritageEntry(c), background: backgroundEntry(c), class: classEntry(c) };
  const checks = buildIdentityChoices(c);
  const grouped = new Set(attachedChoices);
  const featsOf = (kind) => featRows.filter((slot) => slot.kind === kind).map(({ markup }) => markup).join("");
  const sections = {};
  const sourceChoices = {};
  for (const [kind, entry] of Object.entries(identity)) {
    const grantedEntries = expandGrants(c, grantEntries(entry, 1, kind === "class"), 1).filter(({ id }) => id && !grouped.has(id));
    grantedEntries.forEach(({ id }) => grouped.add(id));
    const check = checks.find((row) => row.key === `identity:${identityFields[kind]}`);
    const waiver = check && (check.issue || step.waivers[check.key]?.entry === entry.id)
      ? waiverControls(step, 1, check.key, entry.id, check.issue ? [{ type: check.type, message: check.issue }] : []) : "";
    sections[kind] = `<div class="fields foundation-identity">${foundationIdentityFields(c, kind)}</div>${waiver}`;
    sourceChoices[kind] = featureChoiceFields(c, grantedEntries, step, 1, featFindings);
  }
  sections.ancestry += `<fieldset><legend>Ancestry boosts</legend>${ancestryBoostFields(c)}</fieldset>
    ${languageFields(c, languages)}${sourceChoices.ancestry}${featsOf("ancestry")}`;
  if (identity.heritage) sections.heritage += catalogCard(identity.heritage);
  sections.heritage += sourceChoices.heritage;
  if (c.background) sections.background += `<fieldset><legend>Background boosts</legend>${backgroundBoostFields(c)}</fieldset>`;
  sections.background += sourceChoices.background;
  if (c.className) sections.class += `<fieldset><legend>Class choices</legend>${classSetupFields(c)}</fieldset>
    ${sourceChoices.class}${draconicExemplarFields(c)}${featsOf("class")}`;
  if (spellChanges.length) sections.class += `<div class="slot"><div class="slot-header"><strong>Starting spells</strong>
    <button type="button" data-view="spells">Choose spells</button></div>${spellLevelChecklistBody(spellChanges)}
    ${spellChanges.some(({ choices }) => choices.some(({ history }) => history)) ? spellHistoryLink(c) : ""}</div>`;
  sections.finish = `<fieldset><legend>Free attribute boosts</legend><div class="fields">${boosts("freeBoosts", c.freeBoosts, Array(4).fill(attributeKeys))}</div></fieldset>
    ${languages.rows.get(1).missing || languages.rows.get(1).history ? '<div><button type="button" data-plan="foundation-tab" data-tab="ancestry">Review starting languages</button></div>' : ""}
    ${options}${featRows.filter(({ kind }) => kind !== "ancestry" && kind !== "class").map(({ markup }) => markup).join("")}
    ${featureChoiceFields(c, entries.filter(({ id }) => !grouped.has(id)), step, 1, featFindings)}${manualGrants}`;
  return foundationEditor(c, sections);
}

function foundryRoadmapText(c) {
  const identity = [ancestryEntry(c), heritageEntry(c), backgroundEntry(c), classEntry(c)].filter(Boolean);
  const lines = [labelName(c), identity.map(foundryReference).join(" · ")];
  for (let level = 1; level <= 20; level++) {
    const step = c.roadmap[level];
    const learned = Object.values(c.casting.entries).flatMap((source) => source.spells
      .filter((row) => !row.historyUnassigned && row.gained === level && row.removed !== level).map((row) => catalogById.get(row.id)).filter(Boolean));
    const entries = [...automaticEntriesAt(c, level), ...planEntriesAt(c, level), ...learned];
    const skills = [...step?.skills ?? [], ...step?.bonusSkills ?? []].filter(Boolean);
    const attributes = (c.milestoneBoosts[level] ?? []).filter(Boolean).map((key) => ATTRIBUTES[key]);
    if (!entries.length && !skills.length && !attributes.length && !step?.note.trim()) continue;
    lines.push("", `Level ${level}`, ...new Set(entries.map(foundryReference)));
    if (skills.length) lines.push(`Skills — ${skills.join(", ")}`);
    if (attributes.length) lines.push(`Boosts — ${attributes.join(", ")}`);
    if (step?.note.trim()) lines.push(step.note.trim());
  }
  return lines.join("\n");
}

async function copyFoundryText(button, value) {
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = "Copied";
  } catch {
    const text = document.createElement("textarea");
    text.readOnly = true;
    text.rows = 3;
    text.value = value;
    text.setAttribute("aria-label", "Foundry text to copy");
    button.nextElementSibling?.matches('textarea[aria-label="Foundry text to copy"]') && button.nextElementSibling.remove();
    button.insertAdjacentElement("afterend", text);
    text.select();
  }
}

function roadmap(c, stats) {
  const level = c.level;
  const step = c.roadmap[level] ?? blankPlanStep();
  const preview = { ...c, level: 20 };
  const dedicationTraining = multiclassSkillPlan(preview, activeAbilities(preview));
  const skillHistory = foundrySkillHistory(c);
  const languages = languagePlan(c);
  const progression = progressionLevels(c, skillHistory, dedicationTraining, languages);
  const current = progression[level - 1];
  const { automatic, entries, tasks, spellChanges, summoner } = current;
  const auditedFeats = auditFeatTimeline(c).levels.get(level);
  const featFindings = new Map(auditedFeats.map(({ record, findings }) => [record.key, findings]));
  const slots = featSlots(c, level);
  const slotted = new Set(slots.map(({ id }) => step.slots[id]).filter(Boolean));
  const displayedFeatChoices = new Set();
  const eidolonFields = summoner?.gained === level ? eidolonChoiceFields(summoner) : "";
  let eidolonAttached = false;
  const featRows = slots.map((slot) => {
    const id = step.slots[slot.id];
    const entry = catalogById.get(id);
    const rule = entry ? catalogCard(entry) : `<p class="muted">${id ? "This entry is unavailable in the current catalog." : "Choose a feat to fill this slot."}</p>`;
    const related = entry ? expandGrants(c, [entry], level).filter((row) =>
      !displayedFeatChoices.has(row.id) && (row.id === id || !slotted.has(row.id))) : [];
    const attached = related.length ? featureChoiceFields(c, related, step, level, featFindings, `Choices from ${entry.name}`) : "";
    related.forEach((row) => displayedFeatChoices.add(row.id));
    const eidolon = !eidolonAttached && eidolonFields && related.some(isSummonerDedication) ? eidolonFields : "";
    if (eidolon) eidolonAttached = true;
    const markup = `<div class="slot"><div class="slot-header"><strong>${slot.label}</strong>
      <div><button type="button" data-plan="choose" data-slot="${slot.id}" data-kind="${slot.kind}" aria-label="${entry ? "Change" : "Choose"} ${slot.label.toLowerCase()}">${entry ? "Change" : "Choose"}</button>
      ${isSummonerDedication(entry) ? `<button type="button" class="ghost" data-plan="switch-summoner" data-slot="${slot.id}">Switch to ${editionLabel(!entry.remaster)}</button>` : ""}
      ${id ? `<button type="button" class="ghost" data-plan="clear-slot" data-slot="${slot.id}" aria-label="Clear ${slot.label.toLowerCase()}">Clear</button>` : ""}</div></div>
      ${rule}${attached || eidolon ? `<div class="attached-feat-choices">${attached}${eidolon}</div>` : ""}${waiverControls(step, level, slot.id, id, featFindings.get(slot.id))}</div>`;
    return { kind: slot.kind, markup };
  });
  const featureChoices = level === 1 ? "" : featureChoiceFields(c,
    entries.filter(({ id }) => !displayedFeatChoices.has(id)), step, level, featFindings);
  const historical = Object.keys(step.slots).filter((key) => !slots.some((slot) => slot.id === key));
  const skillCount = skillIncreaseCount(c, level);
  const hasBoosts = MILESTONES.includes(level);
  const hasEidolonBoosts = summoner && MILESTONES.includes(level);
  const hasChoices = featRows.length || skillCount || hasBoosts || featureChoices || level === 1;
  const manualGrants = additionalGrantFields(c, entries, step, featFindings);
  const levelButtons = `<div class="plan-actions">
    ${level > 1 ? `<button type="button" data-plan="level" data-level="${level - 1}">Previous level</button>` : ""}
    ${level < 20 ? `<button type="button" data-plan="level" data-level="${level + 1}">Next level</button>` : ""}
    ${level > 1 && spellChanges.some(({ choices }) => choices.some(({ missing }) => missing)) ? '<button type="button" data-view="spells">Plan spells</button>' : ""}
  </div>`;
  return `<div class="plan-actions progression-tools"><details class="rule-card campaign-settings">
    <summary><strong>Campaign rules</strong></summary><div class="rule-body">
    <div class="campaign-options">
      <label class="checkline">${checkbox("campaign.freeArchetype", c.campaign.freeArchetype)} Free Archetype</label>
      ${c.campaign.freeArchetype ? `<div class="campaign-rule">
        <label class="checkline">${checkbox("campaign.waiveDedication", c.campaign.waiveDedication)} Waive dedication lock for this campaign</label>
        <details class="rule-help"><summary aria-label="What the dedication lock does" title="${escapeHTML(dedicationLockHelp)}">?</summary>
          <p>${escapeHTML(dedicationLockHelp)}</p>
        </details></div>` : ""}
    </div></div></details><button type="button" data-view="review">Review build</button></div>
    <div class="progression-workspace">${progressionLadder(c, progression)}<div class="progression-editor">
    ${card(level === 1 ? "Level 1 starting choices" : `Level ${level} choices`, `
      ${c.className || level === 1 ? levelChoiceSummary(current) : ""}
      ${level === 1 ? startingChoices(c, { entries, step, featRows, attachedChoices: displayedFeatChoices, featFindings, languages, spellChanges, manualGrants }) : ""}
      ${level > 1 && !spellChanges.length && stats.casting.some((source) => source.kind !== "ritual") ? '<div class="slot"><div class="slot-header"><strong>Spell choices</strong><button type="button" data-view="spells">Plan spells</button></div></div>' : ""}
      ${hasBoosts ? `<fieldset><legend>Attribute boosts</legend><div class="fields">
        ${boosts(`milestoneBoosts.${level}`, c.milestoneBoosts[level], Array(4).fill(attributeKeys))}</div></fieldset>` : ""}
      ${hasEidolonBoosts ? `<fieldset><legend>Eidolon boosts</legend>
        ${level === 5 ? `<p class="muted">${summoner.eidolon?.attribute
          ? `${escapeHTML(summoner.eidolon.name)} restores ${ATTRIBUTES[summoner.eidolon.attribute]} from +3 to +4 before applying these boosts.`
          : "Restore the ability reduced by Summoner Dedication before applying these boosts."}</p>` : ""}
        <div class="fields">${boosts(`eidolonBoosts.${level}`, c.eidolonBoosts[level], Array(4).fill(attributeKeys))}</div></fieldset>` : ""}
      ${level === 1 ? "" : featureChoices + plannedTraining(c, level, step) + languageFields(c, languages)
        + plannedSkills(c, level, step) + featRows.map(({ markup }) => markup).join("") + manualGrants}
      ${eidolonAttached ? "" : eidolonFields}${dedicationTrainingFields(level, dedicationTraining)}
      ${historical.map((key) => `<div class="slot"><div class="slot-header"><strong>Previous slot</strong>
        <button type="button" class="ghost" data-plan="clear-slot" data-slot="${key}">Clear</button></div>
        <p class="muted">${escapeHTML(catalogById.get(step.slots[key])?.name ?? "Unavailable entry")}</p></div>`).join("")}
      ${hasChoices ? "" : '<p class="muted">This level has no standard feat, skill increase, or boost choices.</p>'}`, levelButtons)}
    ${advancementChecklist(c, stats, automatic, tasks, level === 1 ? [] : spellChanges, auditedFeats)}
    ${automatic.length ? card("Granted automatically", `<div class="rule-list">${automatic.map((entry) => catalogCard(entry)).join("")}</div>`) : ""}
    ${card("Other planned additions", `<div class="rule-list">${step.extras.map((id) => {
      const remove = `<button type="button" class="ghost" data-plan="remove-extra" data-id="${escapeHTML(id)}">Remove</button>`;
      const entry = catalogById.get(id);
      return entry ? catalogCard(entry, remove + (entry.kind === "feat" ? waiverControls(step, level, `extra:${id}`, id, featFindings.get(`extra:${id}`)) : "")) : `<div class="slot">Unavailable catalog entry ${remove}</div>`;
    }).join("")}</div>
      ${step.extras.length ? "" : '<p class="muted">Add spells, equipment, subclass choices, or extra feats from the library.</p>'}
      <label class="field level-notes"><span>Level notes</span><textarea data-plan-field="note" rows="3" maxlength="5000">\n${escapeHTML(step.note)}</textarea></label>`,
    '<button type="button" data-plan="browse">Add from library</button>')}
    </div></div>
    ${card("Sheet and transfer", '<div class="plan-actions"><button type="button" data-view="sheet">View sheet</button><button type="button" data-plan="copy-plan">Copy Foundry notes</button><button type="button" data-plan="forge">Transfer to Forge</button></div>')}`;
}

function library(c) {
  if (!catalog.items.length) return card("Rules library", '<p class="muted">The offline catalog file could not be loaded.</p>');
  const filter = libraryFilter;
  const spellSource = castingLibrarySource(c);
  const replacement = spellSource && spellBeingReplaced(spellSource);
  const spellName = replacement && catalogById.get(replacement.id)?.name;
  const scoped = Boolean(libraryPick?.slot || libraryPick?.grantKey || libraryPick?.supplement || spellSource);
  const intro = spellSource ? `<p class="muted">${spellName ? `Replace ${escapeHTML(spellName)} at level ${libraryPick.level}.${
    spellSource.mode === "spontaneous" ? ` Choose a replacement for ${replacement.rank ? `rank ${replacement.rank}` : "the cantrip"}.` : ""}`
    : `Add a spell to ${escapeHTML(spellSource.label)} at level ${libraryPick.level}.`}</p>` : libraryPick?.slot
    ? `<p class="muted">Choose ${slotLabels[libraryPick.kind].toLowerCase()} for level ${libraryPick.level}. Eligibility uses your recorded choices through this level.</p>`
    : scoped ? `<p class="muted">Choose a granted feat for level ${libraryPick.level}.</p>`
    : `<p class="muted">Browse Pathfinder options and add them to the level ${libraryPick?.level ?? c.level} plan.</p>`;
  return card("Rules library", `${intro}<div class="fields library-filters">
    <label class="field"><span>Search name, trait, or source</span><input type="search" data-plan-field="query" value="${escapeHTML(filter.query)}"></label>
    ${scoped ? "" : field("Category", select("library.kind", filter.kind, Object.entries(catalogLabels), "All categories"))}
    ${field("Edition", select("library.edition", filter.edition, [["remaster", "Current"], ["legacy", "Legacy"]], "All editions"))}
    ${scoped ? `<label class="checkline"><input type="checkbox" data-plan-field="gm"${filter.gm ? " checked" : ""}>
      ${spellSource ? "Show spells that need a GM exception" : "Show feats outside this slot"}</label>` : ""}
  </div><div id="library-results">${libraryResults(c)}</div>`,
  libraryPick ? `<button type="button" data-plan="back">Return to ${spellSource ? "Spells" : "progression"}</button>` : "");
}

function libraryResults(c) {
  const { query, kind, edition, gm, limit } = libraryFilter;
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const step = c.roadmap[libraryPick?.level ?? c.level];
  const spellSource = castingLibrarySource(c);
  const replacement = spellSource && spellBeingReplaced(spellSource);
  const preview = { ...c, level: libraryPick?.level ?? c.level };
  const known = spellSource && effectiveSpellRecords(preview, spellcastingSources(preview)).get(spellSource.id);
  const spellOptions = new Map();
  const scoped = Boolean(libraryPick?.slot || libraryPick?.grantKey || libraryPick?.supplement);
  const assess = scoped ? assessFeatPicker(c, libraryPick) : null;
  const featFindings = new Map();
  const source = spellSource ? catalogTypes.get("spell") : scoped ? catalogTypes.get("feat") : kind ? catalogTypes.get(kind) : catalog.items;
  const results = (source ?? []).filter((entry) => {
    if (edition === "remaster" && !entry.remaster || edition === "legacy" && (entry.remaster || !entry.source)) return false;
    if (!tokens.every((token) => catalogSearch.get(entry.id).includes(token))) return false;
    if (scoped) {
      if (!gm && !matchesLibrarySlot(c, entry, libraryPick)) return false;
      featFindings.set(entry.id, assess(entry));
      return true;
    }
    if (!spellSource) return true;
    const ranks = spellPickerRanks(entry, spellSource, preview.level, gm, replacement, known);
    if (!ranks.length) return false;
    spellOptions.set(entry.id, ranks);
    return true;
  });
  if (scoped || tokens.length) {
    const prefix = tokens.join(" ");
    const order = { eligible: 0, check: 1, blocked: 2 };
    const currentSummoner = libraryPick?.spec?.classTrait !== "summoner" || libraryPick.source?.remaster !== false;
    const preferredSummoner = (entry) => Number(summonerFeatVersion(entry, currentSummoner) === entry);
    results.sort((a, b) => Number(b.name.toLowerCase().startsWith(prefix)) - Number(a.name.toLowerCase().startsWith(prefix))
      || preferredSummoner(b) - preferredSummoner(a)
      || (scoped ? order[eligibilityKind(featFindings.get(a.id))] - order[eligibilityKind(featFindings.get(b.id))] : 0));
  }
  return `<p class="library-count" role="status">${results.length.toLocaleString()} results</p>
    <div class="rule-list">${results.slice(0, limit).map((entry) => {
      if (spellSource) return spellLibraryCard(entry, spellSource, preview.level, spellOptions.get(entry.id), Boolean(replacement));
      const identity = identityFields[entry.kind];
      const chosen = libraryPick?.slot ? step?.slots[libraryPick.slot] === entry.id
        : libraryPick?.grantKey ? step?.features[libraryPick.grantKey] === entry.id
        : libraryPick?.supplement ? step?.extraGrants.find((grant) => grant.id === libraryPick.supplement)?.value === entry.id
        : step?.extras.includes(entry.id);
      const unscopedFinding = !scoped ? libraryEntryFinding(c, entry, !libraryPick) : null;
      const findings = scoped ? featFindings.get(entry.id) : unscopedFinding ? [unscopedFinding] : [];
      const exception = eligibilityKind(findings) === "blocked";
      const label = exception ? "Choose with GM exception" : scoped ? "Choose feat"
        : !libraryPick && identity ? `Use ${entryKind(entry).toLowerCase()}` : "Add to level plan";
      return catalogCard(entry, `${eligibilityReasons(findings)}
        <button type="button" data-plan="pick" data-id="${escapeHTML(entry.id)}"${exception ? ' data-exception="true"' : ""}${chosen ? " disabled" : ""}>${escapeHTML(chosen ? "Selected" : label)}</button>`,
        scoped || findings.length ? eligibilityBadge(findings) : "");
    }).join("")}</div>
    ${results.length > limit ? '<button class="show-more" type="button" data-plan="more">Show more</button>' : ""}`;
}

function matchesLibrarySlot(c, entry, pick) {
  if (entry.kind !== "feat") return false;
  if (pick.slot) return featSlotMatch(entry, pick.kind) && fitsBuild(entry, c, pick.kind);
  if (pick.spec) return matchesGrantedFeat(c, entry, pick.spec, 20);
  return Boolean(pick.supplement);
}

function libraryEntryFinding(c, entry, useIdentity) {
  if (useIdentity && identityFields[entry.kind]) return identityFinding(c, entry);
  if (entry.kind === "feat") return { type: "error", message: "Choose this feat in a Progression slot or record an exception for an extra feat." };
  return null;
}

function refreshLibraryResults(c) {
  byId("library-results").innerHTML = libraryResults(c);
}

function resetLibraryFilters() {
  Object.assign(libraryFilter, { query: "", kind: "", edition: "", gm: false, limit: 30 });
}

function handlePlannerField(target, eventType) {
  const key = target.dataset.planField ?? target.dataset.path?.replace(/^library\./, "");
  if (!target.dataset.planField && !target.dataset.path?.startsWith("library.")) return false;
  if (key === "note" && eventType === "input") {
    const note = target.value;
    planStep(character(), character().level).note = note;
    save();
    const current = byId("screen").querySelector('[aria-current="step"]');
    if (note.trim()) current?.classList.add("planned");
  } else if ((key === "query" && eventType === "input") || (key !== "query" && key !== "note" && eventType === "change")) {
    libraryFilter[key] = key === "gm" ? target.checked : target.value;
    libraryFilter.limit = 30;
    refreshLibraryResults(character());
  }
  return true;
}

function handlePlannerClick(button) {
  const c = character();
  const { plan, id, slot, kind } = button.dataset;
  switch (plan) {
    case "foundation-tab":
      if (!Object.hasOwn(startingLabels, button.dataset.tab)) return;
      foundationTab = button.dataset.tab;
      render();
      byId(`foundation-tab-${foundationTab}`)?.focus();
      return;
    case "audit-range":
      auditAllLevels = !auditAllLevels;
      render();
      byId("screen").querySelector('[data-plan="audit-range"]')?.focus();
      return;
    case "level": {
      c.level = integer(button.dataset.level, 1, 20);
      const next = button.dataset.nextView;
      view = ["skills", "spells"].includes(next) ? next : "roadmap";
      if (c.level === 1 && view === "roadmap") {
        if (button.dataset.focusTarget === "language-choices") foundationTab = "ancestry";
        if (button.dataset.focusTarget === "dragon-exemplar") foundationTab = "class";
      }
      save();
      render();
      const focus = button.dataset.focusTarget && byId(button.dataset.focusTarget);
      const defaultFocus = view === "roadmap" ? byId("screen").querySelector('[aria-current="step"]')
        : byId("navigation").querySelector(`[data-view="${view}"]`);
      (focus || defaultFocus)?.focus();
      return;
    }
    case "choose":
    case "browse":
    case "choose-grant":
    case "choose-supplement": {
      libraryPick = { level: c.level, slot, kind };
      if (plan === "choose-grant") {
        const entry = catalogById.get(id);
        if (!entry) return;
        const spec = catalogChoiceSpecs(entry).find((choice) => featureChoiceKey(entry, choice) === slot);
        if (!spec?.featCategory) return;
        libraryPick = { level: c.level, grantKey: slot, spec, source: entry };
      }
      if (plan === "choose-supplement") libraryPick = { level: c.level, supplement: id };
      resetLibraryFilters();
      if (libraryPick.spec?.classTrait === "summoner") libraryFilter.edition = libraryPick.source.remaster ? "remaster" : "legacy";
      else if ((slot || libraryPick.supplement) && classEntry(c)?.remaster) libraryFilter.edition = "remaster";
      if (kind === "class" || kind === "archetype") {
        const selected = catalogById.get(c.roadmap[c.level]?.slots[slot]);
        if (archetypeGroup(selected) === "summoner") libraryFilter.edition = selected.remaster ? "remaster" : "legacy";
        else if (activeAbilities(c).some(({ entry }) => isSummonerDedication(entry) && !entry.remaster)) libraryFilter.edition = "";
      }
      view = "library";
      render();
      byId("screen").querySelector('[data-plan-field="query"]')?.focus();
      return;
    }
    case "back":
      view = libraryPick?.spellSource ? "spells" : "roadmap";
      libraryPick = null;
      render();
      return;
    case "more":
      libraryFilter.limit += 30;
      refreshLibraryResults(c);
      return;
    case "copy-link":
      void copyFoundryText(button, foundryReference(catalogById.get(id)));
      return;
    case "copy-plan":
      void copyFoundryText(button, foundryRoadmapText(c));
      return;
    case "forge":
      view = "forge";
      render();
      return;
    case "copy-macro":
      void copyFoundryText(button, forgeMacro(c));
      return;
    case "waive": {
      const step = planStep(c, c.level);
      if (step.waivers[slot]?.entry === id) delete step.waivers[slot];
      else step.waivers[slot] = { entry: id, note: "" };
      break;
    }
    case "add-grant": {
      const step = planStep(c, c.level);
      if (step.extraGrants.length < 50) step.extraGrants.push({ id: makeId(), kind: "training", source: "", value: "" });
      break;
    }
    case "remove-grant": {
      const step = planStep(c, c.level);
      step.extraGrants = step.extraGrants.filter((grant) => grant.id !== id);
      delete step.waivers[`grant:${id}`];
      break;
    }
    case "clear-grant": {
      const step = planStep(c, c.level);
      delete step.features[slot];
      delete step.waivers[slot];
      break;
    }
    case "clear-slot":
      delete planStep(c, c.level).slots[slot];
      delete planStep(c, c.level).waivers[slot];
      break;
    case "switch-summoner": {
      const previous = catalogById.get(c.roadmap[c.level]?.slots[slot]);
      if (!isSummonerDedication(previous)) return;
      const selected = summonerFeatVersion(previous, !previous.remaster);
      if (!selected) return;
      changeSummonerEdition(c, c.level, previous, selected);
      break;
    }
    case "remove-extra": {
      const step = planStep(c, c.level);
      step.extras = step.extras.filter((value) => value !== id);
      delete step.waivers[`extra:${id}`];
      break;
    }
    case "pick": {
      const entry = catalogById.get(id);
      if (!entry) return;
      const spellSource = castingLibrarySource(c);
      if (spellSource) {
        learnLibrarySpell(c, spellSource, entry, button, libraryFilter.gm);
        return;
      }
      const field = identityFields[entry.kind];
      const exception = button.dataset.exception === "true";
      if (!libraryPick && field) {
        const finding = identityFinding(c, entry);
        if (finding?.type === "error" && !exception) return;
        if (finding?.type === "error" && exception) {
          const identity = planStep(c, 1);
          identity.waivers[`identity:${field}`] = { entry: id, note: "" };
        }
        setIdentityChoice(c, field, field === "heritageId" ? id : entry.name);
        libraryFilter.gm = false;
        view = "roadmap";
      } else {
        const level = libraryPick?.level ?? c.level;
        const step = planStep(c, level);
        const key = libraryPick?.slot ?? libraryPick?.grantKey ?? (libraryPick?.supplement && `grant:${libraryPick.supplement}`);
        if (key) {
          if (entry.kind !== "feat") return;
          const blocked = eligibilityKind(assessFeatPicker(c, libraryPick)(entry)) === "blocked";
          if (blocked && !exception) return;
          const previous = catalogById.get(step.slots[key] ?? step.features[key]);
          changeSummonerEdition(c, level, previous, entry);
          if (libraryPick.slot) step.slots[key] = id;
          if (libraryPick.grantKey) step.features[key] = id;
          if (libraryPick.supplement) {
            const grant = step.extraGrants.find((row) => row.id === libraryPick.supplement);
            if (!grant?.source || grant.kind !== "feat") return;
            grant.value = id;
          }
          if (blocked && exception) step.waivers[key] = { entry: id, note: "" };
          else delete step.waivers[key];
        } else if (!step.extras.includes(id) && step.extras.length < 100) {
          if (entry.kind === "feat" && !exception) return;
          step.extras.push(id);
          if (entry.kind === "feat") step.waivers[`extra:${id}`] = { entry: id, note: "" };
        }
        libraryPick = null;
        view = "roadmap";
      }
      break;
    }
    default: return;
  }
  save();
  render();
}
