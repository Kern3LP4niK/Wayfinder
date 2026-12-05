"use strict";

const labelName = (c) => c.name.trim() || "Untitled character";
const displayChoice = (value, custom) => value === "Custom" ? custom.trim() : value;
const escapeHTML = (value) => escapeText(value);
const valuesOf = (items) => items.map((item) => [item, item]);
const attributeOptions = Object.entries(ATTRIBUTES);
const rankOptions = RANKS.map((name, value) => [value, name]);
const character = () => draft.build;
const save = () => saveDraft();
let view = "roadmap";
let openImportReview = true;
try { openImportReview = localStorage.getItem("wayfinder2.import-review") !== "off"; } catch {}

function levelContext(c) {
  const allLevels = { ...c, level: 20 };
  const training = multiclassSkillPlan(allLevels, activeAbilities(allLevels));
  const languages = languagePlan(c);
  const levels = progressionLevels(c, foundrySkillHistory(c), training, languages);
  const row = levels[c.level - 1];
  const audited = auditFeatTimeline(c).levels.get(c.level);
  const findings = new Map(audited.map(({ record, findings }) => [record.key, findings]));
  const step = c.roadmap[c.level] ?? blankPlanStep();
  return { ...row, levels, training, languages, findings, step };
}

function featPanels(c, context) {
  const { level, step, findings, summoner } = context;
  const slots = featSlots(c, level);
  const slotted = new Set(slots.map(({ id }) => step.slots[id]).filter(Boolean));
  const displayed = new Map();
  let eidolonAttached = false;
  const panels = slots.map((slot) => {
    const id = step.slots[slot.id];
    const entry = catalogById.get(id);
    const related = entry ? expandGrants(c, [entry], level).filter((row) =>
      !displayed.has(row.id) && (row.id === id || !slotted.has(row.id))) : [];
    related.forEach((row) => displayed.set(row.id, slot.id));
    const choiceFields = featureChoiceFields(c, related, step, level, findings, entry && `Choices from ${entry.name}`);
    const eidolon = !eidolonAttached && summoner?.gained === level && related.some(isSummonerDedication)
      ? eidolonChoiceFields(summoner) : "";
    eidolonAttached ||= Boolean(eidolon);
    const dedicationButton = level === 2 && ["class", "archetype"].includes(slot.kind)
      ? `<button type="button" data-plan="choose" data-slot="${slot.id}" data-kind="${slot.kind}" data-dedications-only
        aria-label="Browse dedications for the ${slot.label.toLowerCase()} slot">Browse dedications</button>` : "";
    return `<section class="slot" id="feat-${slot.id}" tabindex="-1">
      <div class="slot-header"><h3>${slot.label}</h3><div class="plan-actions">
        <button type="button" data-plan="choose" data-slot="${slot.id}" data-kind="${slot.kind}" aria-label="${entry ? "Change" : "Choose"} ${slot.label.toLowerCase()}">${entry ? "Change" : "Choose"}</button>
        ${dedicationButton}
        ${isSummonerDedication(entry) ? `<button type="button" data-plan="switch-summoner" data-slot="${slot.id}">Switch to ${editionLabel(!entry.remaster)}</button>` : ""}
        ${id ? `<button type="button" data-plan="clear-slot" data-slot="${slot.id}">Clear</button>` : ""}
      </div></div>
      ${entry ? catalogCard(entry) : '<p class="muted">Choose a feat for this slot.</p>'}
      ${waiverControls(step, level, slot.id, id, findings.get(slot.id))}${choiceFields}${eidolon}
    </section>`;
  }).join("");
  const standalone = !eidolonAttached && summoner?.gained === level ? eidolonChoiceFields(summoner) : "";
  const historical = Object.keys(step.slots).filter((key) => !slots.some((slot) => slot.id === key)).map((key) =>
    `<section class="slot"><div class="slot-header"><div><h3>Stored feat</h3><p class="muted">${escapeHTML(catalogById.get(step.slots[key])?.name ?? "Unavailable entry")}</p></div>
      <button type="button" data-plan="clear-slot" data-slot="${escapeHTML(key)}">Clear</button></div></section>`).join("");
  return { panels: panels + standalone + historical, displayed, slots };
}

function attributePanel(c, summoner) {
  if (c.level === 1) {
    const keys = characterClass(c).keys;
    const keyField = keys.length === 1 && c.classKey === keys[0]
      ? `<p>${ATTRIBUTES[keys[0]]}</p>`
      : field("Key attribute", select("classKey", c.classKey, keys.map((key) => [key, ATTRIBUTES[key]]), "Choose attribute"));
    return `<fieldset><legend>Ancestry boosts</legend>${ancestryBoostFields(c)}</fieldset>
      <fieldset><legend>Background boosts</legend>${backgroundBoostFields(c)}</fieldset>
      <fieldset><legend>Class boost</legend>${keyField}</fieldset>
      <fieldset><legend>Four free boosts</legend><div class="fields">${boosts("freeBoosts", c.freeBoosts, Array(4).fill(attributeKeys))}</div></fieldset>`;
  }
  if (!MILESTONES.includes(c.level)) return "";
  return `<fieldset><legend>Four attribute boosts</legend><div class="fields">
    ${boosts(`milestoneBoosts.${c.level}`, c.milestoneBoosts[c.level], Array(4).fill(attributeKeys))}</div></fieldset>
    ${summoner ? `<fieldset><legend>Four eidolon boosts</legend>
    ${c.level === 5 && summoner.eidolon?.attribute ? `<p class="muted">Restore ${ATTRIBUTES[summoner.eidolon.attribute]} to +4 before applying the boosts.</p>` : ""}
    <div class="fields">${boosts(`eidolonBoosts.${c.level}`, c.eidolonBoosts[c.level], Array(4).fill(attributeKeys))}</div></fieldset>` : ""}`;
}

function availableLoreNames(c, abilities = activeAbilities(c)) {
  return [...new Set([...characterBackground(c).lore,
    ...[...c.lore, ...grantedLore(c, abilities)].map(({ name }) => name.trim())].filter(Boolean))];
}

function skillPickerOptions(allowed, selected) {
  const names = new Set([...skillKeys, ...allowed]);
  if (selected) names.add(selected);
  return [...names].map((name) => allowed.includes(name)
    ? [name, name] : [name, `${name} · Unavailable for this choice`, true]);
}

function startingTrainingFields(c) {
  const { chosen, granted, required } = startingSkillChoices(c);
  if (required == null) return "";
  const classSkills = characterClass(c).skillChoices ?? [];
  const limitReached = chosen.length >= required;
  return `<fieldset><legend>Starting skill training</legend>
    ${classSkills.length > 1 ? field("Class skill", select("classSkill", c.classSkill, skillPickerOptions(classSkills, c.classSkill), "Choose skill")) : ""}
    <p>${chosen.length} of ${required} chosen</p>
    ${chosen.length > required ? '<p class="spell-choice-open">Clear the extra training choices.</p>' : ""}
    <div class="starting-skills">${skillKeys.map((name) => {
      const checked = chosen.includes(name);
      const alreadyTrained = granted.has(name);
      const disabled = alreadyTrained || (!checked && limitReached);
      return `<label class="checkline"><input type="checkbox" data-path="skillTraining.${name}"${checked ? " checked" : ""}${disabled ? " disabled" : ""}>
        <span>${name}${alreadyTrained ? '<small class="skill-choice-note">Already trained</small>' : ""}</span></label>`;
    }).join("")}</div></fieldset>`;
}

function skillsPanel(c, context, abilities) {
  const { level, step, languages, training } = context;
  const start = level === 1 ? startingTrainingFields(c) : "";
  const choices = start + plannedSkills(c, level, step) + plannedTraining(c, level, step)
    + dedicationTrainingFields(level, training) + languageFields(c, languages);
  const trained = skillGrants(c);
  const multiclass = multiclassSkillPlan(c, abilities);
  const ranks = [...skillKeys, ...availableLoreNames(c, abilities).map((name) => `Lore: ${name}`)].map((name) =>
    [name, c.skillEntries[name]?.rank ?? activeSkillIncreases(c, skillBaseRank(c, name, trained), name, abilities, multiclass)]).filter(([, rank]) => rank > 0);
  const snapshot = c.foundry?.level === level && Object.keys(c.foundry.skills).length > 0;
  const summary = `<details class="rule-card"${snapshot ? " open" : ""}><summary>Skill ranks at level ${level}</summary>
    <div class="rule-body">${ranks.length ? `<dl class="facts">${ranks.map(([name, rank]) =>
      `<div><dt>${escapeHTML(name.replace(/^Lore: /, ""))}</dt><dd>${RANKS[rank]}</dd></div>`).join("")}</dl>`
    : '<p class="muted">No skills trained yet.</p>'}</div></details>`;
  return choices || snapshot ? choices + summary : "";
}

function stageForTask(task, context, feats) {
  const { key, label } = task;
  if (key === "eidolon-choices" || feats.slots.some(({ id }) => id === key)
      || [...feats.displayed.keys()].some((id) => key?.startsWith(id + ":")) || key?.startsWith("grant:")) return "feats";
  if (/boosts?$/i.test(label)) return "attributes";
  if (["Languages", "Class skill", "Skill increases", "Starting skill training", "Training from Intelligence"].includes(label)
      || /skill choices$/.test(label)) return "skills";
  if (context.spellChanges.some(({ source }) => label.startsWith(source.label + " · ")) || label === "Divine font") return "spells";
  return "features";
}

function campaignArchetypeControls(c) {
  return `<label class="checkline">${checkbox("campaign.freeArchetype", c.campaign.freeArchetype)} Free Archetype</label>
    ${c.campaign.freeArchetype ? `<label class="checkline">${checkbox("campaign.waiveDedication", c.campaign.waiveDedication)} Waive the dedication lock</label>
      <p class="muted">${escapeHTML(dedicationLockHelp)}</p>` : ""}`;
}

function levelTwoArchetypeOptions(c) {
  return `<fieldset class="archetype-options"><legend>Archetypes</legend>
    <p>Browse dedications in a class feat slot. Enable Free Archetype if your campaign grants a separate archetype feat at every even level.</p>
    ${campaignArchetypeControls(c)}</fieldset>`;
}

function overviewPanel(c, stats, context, feats, stages) {
  const { level, automatic, outstanding } = context;
  const step = c.roadmap[level];
  const previous = level > 1 ? sheetStats({ ...c, level: level - 1 }) : null;
  const gains = [previous ? `Maximum HP ${signed(stats.maxHP - previous.maxHP)} · ${stats.maxHP} total` : `Maximum HP ${stats.maxHP}`];
  for (const [key, name] of Object.entries(STAT_NAMES)) {
    if (stats.defaultRanks[key] > (previous?.defaultRanks[key] ?? 0)) gains.push(`${name} becomes ${RANKS[stats.defaultRanks[key]]}`);
  }
  gains.push(...new Set(automatic.map(({ name }) => name)));
  const slots = context.spellChanges.flatMap(({ source, slots }) => slots.flatMap((change, rank) =>
    change ? [`<li><button type="button" data-stage="spells">${escapeHTML(`${source.label} · ${spellSlotChangeText(change, rank)}`)}</button></li>`] : []));
  return `${level === 2 ? levelTwoArchetypeOptions(c) : ""}<div class="level-overview">
    <section class="slot"><h3>Choices to make</h3>${outstanding.length ? `<ul class="level-tasks">${outstanding.map((task) => {
      const stage = stageForTask(task, context, feats);
      const body = `${escapeHTML(task.label)}${choiceStatus(task.missing, task.history)}`;
      return `<li>${stages.some(({ id }) => id === stage) ? `<button type="button" data-stage="${stage}"${task.key === "eidolon-choices" ? ' data-focus-target="eidolon-choices"' : ""}>${body}</button>` : body}</li>`;
    }).join("")}</ul>` : '<p class="muted">All tracked choices for this level are recorded.</p>'}</section>
    <section class="slot"><h3>Automatic gains</h3><ul>${gains.map((gain) => `<li>${escapeHTML(gain)}</li>`).join("")}</ul>
      ${slots.length ? `<ul class="level-tasks">${slots.join("")}</ul>` : ""}</section>
  </div>
  ${level === 2 ? "" : `<details class="rule-card campaign-settings" data-campaign-rules>
    <summary>Campaign rules</summary><div class="rule-body fields">
      ${campaignArchetypeControls(c)}
    </div></details>`}
  <details class="rule-card"><summary>Level notes</summary><div class="rule-body">
    <textarea rows="3" data-plan-field="note" aria-label="Notes for level ${level}">${escapeHTML(step?.note)}</textarea></div></details>`;
}

function levelStages(c, stats, context) {
  const feats = featPanels(c, context);
  const basicFeatures = context.entries.filter(({ id }) => !feats.displayed.has(id));
  const features = featureChoiceFields(c, basicFeatures, context.step, c.level, context.findings)
    + (c.level === 1 ? draconicExemplarFields(c) : "");
  const attributes = attributePanel(c, context.summoner);
  const skills = skillsPanel(c, context, stats.abilities);
  const granted = additionalGrantFields(c, context.entries, context.step, context.findings);
  const spellcasting = stats.casting.some((source) => source.kind !== "ritual" && !source.castingLocked);
  const stages = [
    { id: "overview", label: "Level overview", tab: "Overview", description: "See what you gain automatically and what still needs a choice." },
    features && { id: "features", label: "Choose your features", tab: "Features", description: "Choose the options granted by your class and other features.", content: features },
    attributes && { id: "attributes", label: "Assign attribute boosts", tab: "Boosts", description: "Each group shows the attributes you can choose for those boosts.", content: attributes },
    skills && { id: "skills", label: "Choose skills and languages", tab: "Skills", description: "Training, skill increases, and languages available at this level.", content: skills },
    (feats.panels || granted) && { id: "feats", label: "Choose feats", tab: "Feats", description: "Choose a feat for each slot, then fill in any choices it grants.",
      content: (c.level === 2 ? levelTwoArchetypeOptions(c) : "") + feats.panels + granted },
    spellcasting && { id: "spells", label: "Plan your spells", tab: "Spells", description: "Check the slots you gained and the spells you still need to choose.", content: () => spellPlanner(c, stats) },
    { id: "review", label: "Review your build", tab: "Review", description: "Check choices against the rules at the level you recorded them.", content: () => review(c) },
  ].filter(Boolean);
  stages[0].content = () => overviewPanel(c, stats, context, feats, stages);
  return stages;
}

function referenceRows(nodes, parent = "") {
  return nodes.flatMap(({ name, detail, selected, children }) => [
    ...(selected ? [{ name, detail: detail || parent }] : []),
    ...referenceRows(children, name),
  ]);
}

function referenceChoices(c, throughLevel, training, languages, collapsed) {
  const groups = new Map(treeTypes.map((type) => [type, []]));
  for (let level = 1; level <= throughLevel; level++) {
    for (const [type, nodes] of treeLevelGroups(c, level, training, languages)) {
      const choices = referenceRows(nodes);
      if (choices.length) groups.get(type).push({ level, choices });
    }
  }
  return [...groups].filter(([, levels]) => levels.length).map(([type, levels]) =>
    `<details class="reference-group" data-reference-group="${type}"${collapsed.has(type) ? "" : " open"}>
      <summary>${type}</summary>
      ${levels.map(({ level, choices }) => `<div class="reference-level-group" data-reference-level="${level}">
        <h3>Level ${level}</h3><ul class="reference-choices">${choices.map(({ name, detail }) =>
          `<li><strong>${escapeHTML(name)}</strong>${detail ? `<small>${escapeHTML(detail)}</small>` : ""}</li>`).join("")}</ul></div>`).join("")}
    </details>`).join("");
}

function renderBuildReference(c, context, currentStats) {
  const level = draft.referenceLevel ?? c.level;
  const preview = { ...c, level };
  const stats = level === c.level && currentStats ? currentStats : sheetStats(preview);
  const levelPicker = byId("reference-level");
  if (!levelPicker.options.length) {
    levelPicker.innerHTML = '<option value="follow"></option>' + Array.from({ length: 20 }, (_, index) =>
      `<option value="${index + 1}">Level ${index + 1}</option>`).join("");
  }
  levelPicker.options[0].textContent = `Follow planner · Level ${c.level}`;
  levelPicker.value = draft.referenceLevel ?? "follow";
  const readout = byId("reference-readout");
  const scrollTop = readout.scrollTop;
  const selections = byId("reference-selections");
  const collapsed = new Set([...selections.querySelectorAll("[data-reference-group]:not([open])")]
    .map(({ dataset }) => dataset.referenceGroup));
  byId("journey-phase").textContent = "Build reference";
  byId("journey-title").textContent = labelName(c);
  byId("level-stats").innerHTML = `<div class="stat-summary">
    <div><span>Max HP</span><strong>${stats.maxHP}</strong></div><div><span>AC</span><strong>${stats.ac}</strong></div>
    <div><span>Speed</span><strong>${stats.speed} ft</strong></div></div>
    <dl class="attribute-summary">${attributeKeys.map((key) =>
      `<div><dt title="${ATTRIBUTES[key]}">${key.toUpperCase()}</dt><dd>${signed(stats.values[key])}</dd></div>`).join("")}</dl>`;
  const training = context?.training ?? multiclassSkillPlan(preview, activeAbilities(preview));
  const languages = context?.languages ?? languagePlan(preview);
  selections.innerHTML = referenceChoices(preview, level, training, languages, collapsed)
    || '<p class="muted">Your recorded choices will appear here.</p>';
  readout.scrollTop = scrollTop;
}

const extraViews = {
  library: { label: "Choose from the library", content: library },
  tree: { label: "Build tree", content: (c) => `<div class="plan-actions tree-tools" role="group" aria-label="Build tree branches">
    <button type="button" data-tree-branches="expand">Expand all</button>
    <button type="button" data-tree-branches="collapse">Collapse all</button>
  </div>${buildTree(c)}` },
  forge: { label: "Transfer to Foundry", content: forgeView },
  "import-review": { label: "Review imported choices", content: importReview },
};

function render({ focusPath } = {}) {
  const c = character();
  const stats = sheetStats(c);
  const context = levelContext(c);
  const stages = levelStages(c, stats, context);
  if (view === "spells" || view === "skills" || view === "review") {
    draft.stage = view;
    view = "roadmap";
  }
  const stage = stages.find(({ id }) => id === draft.stage) ?? stages[0];
  const auxiliary = extraViews[view];
  const index = stages.indexOf(stage);
  const screen = byId("screen");
  const campaignOpen = Boolean(screen.querySelector("[data-campaign-rules][open]"));
  renderBuildReference(c, context, stats);
  byId("navigation").setAttribute("aria-label", "Level advancement steps");
  byId("steps").style.setProperty("--step-columns", stages.length);
  byId("steps").innerHTML = stages.map(({ id, tab }, i) =>
    `<li><button type="button" data-stage="${id}"${!auxiliary && stage.id === id ? ' aria-current="step"' : ""}>
      <span class="step-marker" aria-hidden="true">${i + 1}</span><span>${tab}</span></button></li>`).join("");
  byId("step-title").textContent = auxiliary?.label ?? (stage.id === "overview" ? `Level ${c.level} overview` : stage.label);
  byId("step-description").textContent = auxiliary ? "" : stage.description;
  const levelControl = field("Preview level", `<select id="level-picker">${context.levels.map((row) => {
    const status = row.open ? ` · ${row.open} open` : row.history ? ` · ${row.history} to confirm` : " · Choices recorded";
    return `<option value="${row.level}"${row.level === c.level ? " selected" : ""}>Level ${row.level}${status}</option>`;
  }).join("")}</select>`);
  const toolbar = `<div class="level-toolbar">${levelControl}<div class="plan-actions">
    <button type="button" data-edit-foundation>Edit foundation</button>
    <button type="button" data-view="tree">Build tree</button>
    ${c.foundry && view !== "import-review" ? '<button type="button" data-view="import-review">Import review</button>' : ""}
    <button type="button" data-export-build>Export</button>
    <button type="button" data-view="forge">Foundry transfer</button>
  </div></div>`;
  screen.innerHTML = (auxiliary && view === "library" ? "" : toolbar)
    + (auxiliary ? auxiliary.content(c) : typeof stage.content === "function" ? stage.content() : stage.content);
  const rules = screen.querySelector("[data-campaign-rules]");
  if (rules && campaignOpen) rules.open = true;
  byId("back").disabled = !auxiliary && index === 0 && c.level === 1;
  byId("continue").hidden = Boolean(auxiliary);
  byId("continue").disabled = !auxiliary && index === stages.length - 1 && c.level === 20;
  byId("continue").textContent = index < stages.length - 1 ? "Continue" : c.level < 20 ? `Plan level ${c.level + 1}` : "Level 20 review";
  if (c.foundry && draft.importSection && view !== "import-review" && view !== "library") {
    byId("step-count").innerHTML = '<button type="button" class="secondary" data-view="import-review">Return to import review</button>';
  } else {
    byId("step-count").textContent = auxiliary ? `Level ${c.level}` : `Level ${c.level} · Step ${index + 1} of ${stages.length}`;
  }
  if (focusPath) {
    const input = [...screen.querySelectorAll("[data-path]")].find((item) => item.dataset.path === focusPath);
    input?.focus({ preventScroll: true });
  }
}

function showLevel(level, stage = "overview", focusTarget = "") {
  character().level = integer(level, 1, 20);
  draft.stage = stage;
  view = "roadmap";
  libraryPick = null;
  byId("change-notice").hidden = true;
  render();
  save();
  (focusTarget && byId(focusTarget) || byId("step-title")).focus();
}

function exportBuild(c) {
  const data = JSON.stringify({ format: "wayfinder-pf2e", version: 1, character: c }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slug(labelName(c)) || "character"}.pf2e.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function handleProgressionClick(button) {
  const c = character();
  const { stage, plan, nextView, focusTarget, action, importReviewSection } = button.dataset;
  if (view === "import-review" && c.foundry && importReviewSection) {
    draft.importSection = importReviewSection;
  }
  if (button.hasAttribute("data-edit-foundation")) {
    draft.planning = false;
    currentStep = lastAvailableStep();
    view = "roadmap";
    byId("continue").hidden = false;
    renderStep();
    save();
    byId("step-title").focus();
    return;
  }
  if (button.hasAttribute("data-export-build")) {
    exportBuild(c);
    return;
  }
  if (view === "tree" && button.dataset.treeBranches) {
    const open = button.dataset.treeBranches === "expand";
    for (const branch of byId("screen").querySelectorAll(".build-tree details.tree-branch")) branch.open = open;
    return;
  }
  if (stage) {
    showLevel(c.level, stage, focusTarget);
    return;
  }
  if (button.id === "back" || button.id === "continue") {
    if (view === "library") {
      handlePlannerClick({ dataset: { plan: "back" } });
      byId("step-title").focus();
      return;
    }
    if (view !== "roadmap") {
      showLevel(c.level, draft.stage);
      return;
    }
    const stepsShown = [...byId("steps").querySelectorAll("[data-stage]")];
    const index = stepsShown.findIndex((item) => item.hasAttribute("aria-current"));
    const delta = button.id === "back" ? -1 : 1;
    const next = stepsShown[index + delta]?.dataset.stage;
    if (next) showLevel(c.level, next);
    else showLevel(c.level + delta, delta < 0 ? "review" : "overview");
    return;
  }
  if (button.dataset.spellAction) {
    handleSpellClick(button);
    return;
  }
  if (plan === "level") {
    const destination = focusTarget === "eidolon-choices" ? "feats" : focusTarget === "language-choices" ? "skills"
      : focusTarget === "dragon-exemplar" ? "features" : nextView || "overview";
    showLevel(button.dataset.level, destination, focusTarget);
    return;
  }
  if (plan === "foundation-tab") {
    showLevel(1, "attributes");
    return;
  }
  if (plan) {
    handlePlannerClick(button);
    return;
  }
  if (button.dataset.view) {
    const destination = button.dataset.view;
    if (button.hasAttribute("data-end-import-review")) draft.importSection = "";
    if (destination === "build") {
      byId("screen").querySelector("[data-edit-foundation]")?.click();
    } else if (["roadmap", "skills", "spells", "review"].includes(destination)) {
      showLevel(c.level, destination === "roadmap" ? "overview" : destination);
    } else if (destination === "import-review" && c.foundry || destination === "tree" || destination === "forge") {
      view = destination;
      render();
      const section = destination === "import-review" && draft.importSection
        ? byId("screen").querySelector(`.import-review-${draft.importSection} h2`) : null;
      if (section) section.tabIndex = -1;
      (section || byId("step-title")).focus();
    }
    return;
  }
  if (["rematch-import", "accept-import-match", "discard-import-match"].includes(action) && view === "import-review" && c.foundry) {
    let message = "Updated suggestions for the remaining choices.";
    if (action !== "rematch-import") {
      const proposal = importPlacementSuggestions(c).find(({ candidate, slot }) =>
        candidate.id === button.dataset.match && slot.id === button.dataset.matchSlot);
      if (!proposal) return;
      const { candidate, slot } = proposal;
      if (action === "accept-import-match") {
        candidate.apply(c, slot);
        message = `Recorded ${candidate.name} at level ${slot.level}.`;
      } else {
        c.foundry.dismissedPlacements.push(candidate.id);
        message = `Discarded the suggestion for ${candidate.name}.`;
      }
    }
    save();
    render();
    const status = byId("import-placement-status");
    status.textContent = message;
    status.hidden = false;
  }
}

function handleProgressionField(control, eventType) {
  if (control.id === "level-picker" && eventType === "change") {
    showLevel(control.value);
    return;
  }
  const spellTextField = control.dataset.spellField;
  if (control.matches('input:not([type="number"])') && ["label", "exemplar"].includes(spellTextField)) {
    if (eventType === "input") {
      ensureSpellcastingState(character(), control.dataset.source)[spellTextField] = control.value.trim().slice(0, 80);
      save();
    }
    return;
  }
  if (handleSpellField(control, eventType) || handlePlannerField(control, eventType)) return;
  const path = control.dataset.path;
  if (!path) return;
  if (path === "preferences.importReview") {
    if (eventType !== "change") return;
    openImportReview = control.checked;
    try { localStorage.setItem("wayfinder2.import-review", openImportReview ? "on" : "off"); } catch {}
    return;
  }
  if (path === "tree.group") {
    if (eventType !== "change") return;
    treeGroup = control.value === "type" ? "type" : "level";
    render({ focusPath: path });
    return;
  }
  const choiceControl = control.matches("select, [type=checkbox]");
  if (choiceControl && eventType !== "change") return;
  updateControl(control);
  save();
  if (eventType === "change" && (choiceControl || document.activeElement === control)) render({ focusPath: path });
}

function bindProgressionFields() {
  for (const eventType of ["input", "change"]) {
    byId("screen").addEventListener(eventType, ({ target }) => {
      if (draft.planning) handleProgressionField(target, eventType);
    });
  }
}
