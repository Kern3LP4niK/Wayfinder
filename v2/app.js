"use strict";

const steps = [
  { key: "ancestry", label: "Ancestry", title: "Choose your ancestry", plural: "ancestries",
    description: "Your ancestry sets your starting Hit Points, size, Speed, and languages." },
  { key: "heritage", label: "Heritage", title: "Choose your heritage", plural: "heritages",
    description: "Heritage adds a trait or ability to your ancestry. Versatile heritages can go with any ancestry." },
  { key: "background", label: "Background", title: "Choose your background", plural: "backgrounds",
    description: "What did you do before adventuring? Your background grants skill training, a feat, and attribute boosts." },
  { key: "class", label: "Class", title: "Choose your class", plural: "classes",
    description: "Your class sets your key attribute, combat proficiencies, and the abilities you gain as you level." },
  { key: "review", label: "Review", title: "Review your foundation",
    description: "Review your starting choices and give your character a name whenever you’re ready." },
];
const choiceSteps = steps.slice(0, -1);
const storageKey = "wayfinder2.foundation.v1";
const rarityOrder = ["common", "uncommon", "rare", "unique"];
const attributes = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const sizes = { tiny: "Tiny", sm: "Small", med: "Medium", lg: "Large", huge: "Huge", grg: "Gargantuan" };
const lists = new Map(choiceSteps.map(({ key }) => [key, []]));
const optionsById = new Map();
for (const entry of WAYFINDER_FOUNDATION.items) {
  lists.get(entry.kind).push(entry);
  optionsById.set(entry.id, entry);
}
for (const list of lists.values()) {
  list.sort((first, second) => rarityOrder.indexOf(first.rarity) - rarityOrder.indexOf(second.rarity)
    || first.name.localeCompare(second.name));
}

const byId = (id) => document.getElementById(id);
const escapeText = (value) => String(value ?? "").replace(/[&<>"']/g,
  (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const titleWords = (value) => value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const getChoice = (key, choices = draft.choices) => optionsById.get(choices[key]);
const heritageFits = (entry, ancestry) => Boolean(ancestry && entry && (entry.versatile || entry.ancestry === ancestry.slug));
const optionName = (entry) => entry?.name ?? "Choose one";

let storageError = false;
const workspace = readWorkspace();
let draft = workspace.drafts.find(({ id }) => id === workspace.active) ?? workspace.drafts[0];
let currentStep = Math.min(draft.step, lastAvailableStep());
let query = "";

function readWorkspace() {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey));
    const rows = Array.isArray(raw?.drafts) ? raw.drafts : raw ? [raw] : [{}];
    return { drafts: (rows.length ? rows : [{}]).map(readDraft), active: raw?.active };
  } catch {
    storageError = true;
    return { drafts: [readDraft({})], active: "" };
  }
}

function readDraft(raw) {
  const choices = {};
  for (const { key } of choiceSteps) {
    const entry = optionsById.get(raw?.choices?.[key]);
    if (entry?.kind === key) choices[key] = entry.id;
  }
  if (!heritageFits(getChoice("heritage", choices), getChoice("ancestry", choices))) delete choices.heritage;
  const build = raw?.build && typeof raw.build === "object" && !Array.isArray(raw.build) ? normalizeCharacter(raw.build) : null;
  return {
    id: typeof raw?.id === "string" && raw.id ? raw.id : makeId(),
    choices,
    step: Number.isInteger(raw?.step) ? integer(raw.step, 0, steps.length - 1) : 0,
    name: typeof raw?.name === "string" ? raw.name.slice(0, 80) : "",
    planning: raw?.planning === true && Boolean(build),
    stage: typeof raw?.stage === "string" ? raw.stage : "overview",
    referenceLevel: Number.isInteger(raw?.referenceLevel) && raw.referenceLevel >= 1 && raw.referenceLevel <= 20
      ? raw.referenceLevel : null,
    importSection: ["languages", "spells", "skills"].includes(raw?.importSection) ? raw.importSection : "",
    build,
  };
}

function showSaveStatus() {
  byId("save-status").textContent = storageError ? "Browser storage unavailable" : "Character saved in this browser";
  byId("save-status").hidden = !storageError && !draft.build && !Object.keys(draft.choices).length && !draft.name;
}

function saveDraft() {
  draft.step = currentStep;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ active: draft.id, drafts: workspace.drafts }));
    storageError = false;
  } catch {
    storageError = true;
  }
  showSaveStatus();
  showCharacterPicker();
}

function showCharacterPicker() {
  const picker = byId("draft-picker");
  picker.innerHTML = workspace.drafts.map((item, index) => {
    const name = item.name.trim() || item.build?.name.trim() || `Untitled character ${index + 1}`;
    const role = item.build ? displayChoice(item.build.className, item.build.customClass) : getChoice("class", item.choices)?.name;
    const level = item.build && `Level ${item.build.level}`;
    const label = [name, role, level].filter(Boolean).join(" · ");
    return `<option value="${escapeText(item.id)}"${item === draft ? " selected" : ""}>${escapeText(label)}</option>`;
  }).join("");
}

function switchDraft(item, initialView = "roadmap", focus = byId("step-title")) {
  draft = item;
  currentStep = Math.min(item.step, lastAvailableStep());
  query = "";
  view = initialView;
  libraryPick = null;
  auditAllLevels = false;
  byId("reference-readout").scrollTop = 0;
  byId("reference-selections").replaceChildren();
  byId("change-notice").hidden = true;
  renderStep();
  saveDraft();
  focus.focus();
}

function startPlanner() {
  if (lastAvailableStep() !== steps.length - 1) return;
  const build = draft.build ?? newCharacter();
  for (const [path, key] of [["ancestry", "ancestry"], ["heritageId", "heritage"], ["background", "background"], ["className", "class"]]) {
    const entry = getChoice(key);
    setIdentityChoice(build, path, key === "heritage" ? entry.id : entry.name);
  }
  build.name = draft.name;
  const keys = characterClass(build).keys;
  if (!build.classKey && keys.length === 1) build.classKey = keys[0];
  draft.build = build;
  draft.planning = true;
  view = "roadmap";
  byId("change-notice").hidden = true;
  renderStep();
  saveDraft();
  byId("step-title").focus();
}

function lastAvailableStep() {
  const incomplete = choiceSteps.findIndex(({ key }) => !draft.choices[key]);
  return incomplete === -1 ? steps.length - 1 : incomplete;
}

function visibleOptions(step) {
  const ancestry = getChoice("ancestry");
  return lists.get(step.key).filter((entry) =>
    (step.key !== "heritage" || heritageFits(entry, ancestry)) && entry.name.toLowerCase().includes(query.trim().toLowerCase()));
}

function shortFacts(entry) {
  const profile = entry.profile ?? {};
  switch (entry.kind) {
    case "ancestry": return [sizes[profile.size], profile.speed == null ? "" : `${profile.speed} ft Speed`];
    case "heritage": return [entry.versatile ? "Versatile heritage" : `${getChoice("ancestry").name} heritage`];
    case "background": return (profile.skills ?? []).map(titleWords).concat(profile.lore ?? []).slice(0, 2);
    case "class": return [(profile.keys ?? []).map((key) => attributes[key]).join(" or "), profile.hp == null ? "" : `${profile.hp} HP per level`];
  }
}

function statsFor(entry) {
  const profile = entry.profile ?? {};
  if (entry.kind === "ancestry") {
    return [
      ["Ancestry HP", profile.hp], ["Base Speed", profile.speed == null ? "" : `${profile.speed} ft`],
      ["Size", sizes[profile.size]], ["Vision", profile.vision && titleWords(profile.vision)],
      ["Starting languages", (profile.languages ?? []).map(titleWords).join(", ")],
    ];
  }
  if (entry.kind === "background") {
    return [
      ["Trained skills", (profile.skills ?? []).map(titleWords).concat(profile.lore ?? []).join(", ")],
      ["Granted feat", (entry.grants ?? []).map(({ name }) => name).join(", ")],
    ];
  }
  if (entry.kind === "class") {
    return [
      ["Key attribute", (profile.keys ?? []).map((key) => attributes[key]).join(" or ")], ["Class HP per level", profile.hp],
      ["Level 1 features", (entry.grants ?? []).map(({ name }) => name).sort().join(", ")],
    ];
  }
  return [];
}

function showPreview(entry) {
  const panel = byId("choice-preview");
  if (!entry) {
    panel.innerHTML = "<p>No matching options to preview.</p>";
    return;
  }
  const selected = draft.choices[entry.kind] === entry.id;
  const facts = statsFor(entry).filter(([, value]) => value !== null && value !== undefined && value !== "");
  const paragraphs = entry.description.split(/\n\s*\n/).filter(Boolean);
  const [first = "", ...rest] = paragraphs;
  const long = first.length > 280;
  const excerpt = long ? first.slice(0, 240).replace(/\s+\S*$/, "") + "…" : first;
  const more = long ? paragraphs : rest;
  const showParagraph = (value) => `<p>${escapeText(value)}</p>`;
  panel.innerHTML = `
    <div class="preview-top"><span class="eyebrow">${selected ? "Selected" : "Preview"}</span>
      ${entry.rarity && entry.rarity !== "common" ? `<span class="rarity">${escapeText(titleWords(entry.rarity))}</span>` : ""}</div>
    <h3>${escapeText(entry.name)}</h3>
    ${excerpt ? showParagraph(excerpt) : ""}
    ${facts.length ? `<dl class="facts">${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeText(value)}</dd></div>`).join("")}</dl>` : ""}
    ${more.length ? `<details><summary>${long ? "Read full description" : "Read more"}</summary>${more.map(showParagraph).join("")}</details>` : ""}
    ${entry.rarity && entry.rarity !== "common" ? '<p class="access">Confirm access with your GM.</p>' : ""}
    ${entry.source ? `<p class="source">${escapeText(entry.source)}${entry.remaster ? "" : " · Legacy source"}</p>` : ""}`;
}

function renderOptions(step) {
  const items = visibleOptions(step);
  const selected = getChoice(step.key);
  const list = byId("option-list");
  const scrollTop = list.scrollTop;
  byId("result-count").textContent = `${items.length} ${items.length === 1 ? step.label.toLowerCase() : step.plural}`;
  list.innerHTML = items.length ? items.map((entry) => `
    <li><button type="button" class="option" data-choice="${escapeText(entry.id)}" aria-pressed="${entry === selected}">
      <span class="option-text"><strong>${escapeText(entry.name)}</strong>
        <span>${escapeText(shortFacts(entry).filter(Boolean).join(" · "))}</span></span>
      <span class="choice-mark" aria-hidden="true"></span>
    </button></li>`).join("") : `<li class="empty">No ${step.plural} match your search.</li>`;
  list.scrollTop = scrollTop;
  showPreview(items.includes(selected) ? selected : items[0]);
}

function renderReview() {
  const ancestry = getChoice("ancestry");
  const chosenClass = getChoice("class");
  const ancestryHP = ancestry.profile?.hp;
  const classHP = chosenClass.profile?.hp;
  const baseHP = ancestryHP != null && classHP != null
    ? `<div><dt>Starting HP before Constitution</dt><dd>${ancestryHP + classHP}</dd></div>` : "";
  byId("screen").innerHTML = `
    <div class="review">
      <label class="name-field" for="character-name">Character name <span>Optional</span>
        <input id="character-name" maxlength="80" value="${escapeText(draft.name)}" placeholder="Enter a character name">
      </label>
      <dl class="review-choices">${choiceSteps.map(({ label, key }, index) => `
        <div><dt>${label}</dt><dd>${escapeText(optionName(getChoice(key)))}</dd>
          <dd><button type="button" class="secondary" data-step="${index}" aria-label="Change ${label.toLowerCase()}">Change</button></dd></div>`).join("")}</dl>
      ${baseHP ? `<dl class="facts review-stats">${baseHP}</dl>` : ""}
    </div>`;
}

function renderNavigation() {
  const maxStep = lastAvailableStep();
  byId("steps").innerHTML = steps.map(({ key, label }, index) => {
    const complete = draft.choices[key] || (key === "review" && draft.build && lastAvailableStep() === index);
    return `<li><button type="button" data-step="${index}"${index === currentStep ? ' aria-current="step"' : ""}${index > maxStep ? " disabled" : ""}>
      <span class="step-marker" aria-hidden="true">${complete ? "✓" : index + 1}</span>
      <span>${label}</span>${complete ? '<span class="visually-hidden">, complete</span>' : ""}</button></li>`;
  }).join("");
  byId("summary").innerHTML = choiceSteps.map(({ key, label }) => `
    <div><dt>${label}</dt><dd${draft.choices[key] ? "" : ' class="unset"'}>${escapeText(optionName(getChoice(key)))}</dd></div>`).join("");
  byId("step-count").textContent = `Step ${currentStep + 1} of ${steps.length}`;
  byId("back").disabled = currentStep === 0;
  const review = steps[currentStep].key === "review";
  const next = byId("continue");
  next.disabled = !review && !draft.choices[steps[currentStep].key];
  next.textContent = review ? (draft.build ? "Apply foundation" : "Build level 1") : "Continue";
}

function renderStep() {
  document.body.classList.toggle("planning", draft.planning);
  byId("resume-plan").hidden = !draft.build || draft.planning;
  byId("summary").hidden = draft.planning;
  byId("build-reference").hidden = !draft.planning;
  if (draft.planning) {
    render();
    return;
  }
  byId("journey-phase").textContent = "Level 1 foundation";
  byId("journey-title").innerHTML = 'Create a<br class="desktop-break"> character';
  byId("level-stats").replaceChildren();
  byId("navigation").setAttribute("aria-label", "Character creation steps");
  byId("steps").style.removeProperty("--step-columns");
  byId("continue").hidden = false;
  const step = steps[currentStep];
  renderNavigation();
  byId("step-title").textContent = step.title;
  byId("step-description").textContent = step.description;
  if (step.key === "review") {
    renderReview();
    return;
  }
  byId("screen").innerHTML = `
    <div class="decision">
      <section class="picker" aria-label="${step.label} options">
        <label class="visually-hidden" for="option-search">Search ${step.plural}</label>
        <input id="option-search" type="search" placeholder="Search ${step.plural}">
        <div id="result-count" class="result-count" role="status"></div>
        <ul id="option-list" class="option-list"></ul>
      </section>
      <section id="choice-preview" class="preview" aria-label="Option details"></section>
    </div>`;
  renderOptions(step);
}

function goToStep(index) {
  if (index < 0 || index > lastAvailableStep() || index === currentStep) return;
  currentStep = index;
  query = "";
  byId("change-notice").hidden = true;
  renderStep();
  saveDraft();
  byId("step-title").focus();
}

function pickOption(button) {
  const step = steps[currentStep];
  const entry = optionsById.get(button.dataset.choice);
  if (entry?.kind !== step.key || draft.choices[step.key] === entry.id) return;
  if (step.key === "heritage" && !heritageFits(entry, getChoice("ancestry"))) return;
  draft.choices[step.key] = entry.id;
  const notice = byId("change-notice");
  notice.hidden = true;
  const oldHeritage = getChoice("heritage");
  if (step.key === "ancestry" && oldHeritage && !heritageFits(oldHeritage, entry)) {
    delete draft.choices.heritage;
    notice.textContent = `${oldHeritage.name} belongs to your previous ancestry. Choose a heritage for ${entry.name} next.`;
    notice.hidden = false;
  }
  byId("option-list").querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
  button.setAttribute("aria-pressed", "true");
  showPreview(entry);
  renderNavigation();
  saveDraft();
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || button.disabled) return;
  if (button.id === "new-draft") {
    const item = readDraft({});
    workspace.drafts.push(item);
    switchDraft(item);
    return;
  }
  if (button.id === "import-draft") {
    byId("import-file").click();
    return;
  }
  if (button.id === "resume-plan" && draft.build) {
    draft.planning = true;
    view = "roadmap";
    byId("change-notice").hidden = true;
    renderStep();
    saveDraft();
    byId("step-title").focus();
    return;
  }
  if (draft.planning) {
    handleProgressionClick(button);
    return;
  }
  if (button.dataset.step !== undefined) goToStep(Number(button.dataset.step));
  if (button.dataset.choice) pickOption(button);
  if (button.id === "back") goToStep(currentStep - 1);
  if (button.id === "continue") {
    if (steps[currentStep].key !== "review") goToStep(currentStep + 1);
    else startPlanner();
  }
});

document.addEventListener("input", (event) => {
  if (event.target.id === "option-search") {
    query = event.target.value;
    byId("option-list").scrollTop = 0;
    renderOptions(steps[currentStep]);
  }
  if (event.target.id === "character-name") {
    draft.name = event.target.value;
    saveDraft();
  }
});

renderStep();
showSaveStatus();
showCharacterPicker();
bindProgressionFields();

byId("draft-picker").addEventListener("change", ({ target }) => {
  const selected = workspace.drafts.find(({ id }) => id === target.value);
  if (selected && selected !== draft) switchDraft(selected, "roadmap", target);
});

byId("reference-level").addEventListener("change", ({ target }) => {
  if (!draft.planning) return;
  draft.referenceLevel = target.value === "follow" ? null : integer(target.value, 1, 20);
  renderBuildReference(character());
  saveDraft();
});

byId("import-file").addEventListener("change", async ({ target }) => {
  const file = target.files[0];
  target.value = "";
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw new Error("Choose a character JSON file under 5 MB.");
    const parsed = JSON.parse(await file.text());
    const fromFoundry = parsed?.format !== "wayfinder-pf2e";
    if (!fromFoundry && parsed.version !== 1) throw new Error("Choose a version 1 Wayfinder export.");
    const c = fromFoundry ? importFoundryCharacter(parsed) : normalizeCharacter(parsed.character);
    c.id = makeId();
    const choices = {
      ancestry: ancestryEntry(c)?.id, heritage: heritageEntry(c)?.id,
      background: backgroundEntry(c)?.id, class: classEntry(c)?.id,
    };
    const item = readDraft({ choices, step: 4, name: c.name, build: c, planning: true });
    workspace.drafts.push(item);
    switchDraft(item, fromFoundry && openImportReview ? "import-review" : "roadmap");
  } catch (error) {
    alert(error instanceof SyntaxError ? "This file does not contain valid JSON." : error.message);
  }
});
