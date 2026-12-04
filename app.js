"use strict";

const STORAGE_KEY = "wayfinder.pf2e.v1";
const FORMAT = "wayfinder-pf2e";
const byId = (id) => document.getElementById(id);
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
const labelName = (c) => c.name.trim() || "Untitled character";
const displayChoice = (value, custom) => (value === "Custom" ? custom.trim() : value);
const valuesOf = (items) => items.map((item) => [item, item]);
const attributeOptions = Object.entries(ATTRIBUTES);
const rankOptions = RANKS.map((name, value) => [value, name]);
const themeToggle = byId("theme-toggle");
if (document.documentElement.dataset.theme === "light") themeToggle.textContent = "Dark mode";
const rosterToggle = byId("roster-toggle");
const statsToggle = byId("stats-toggle");
const statsPanel = byId("stats-panel");
const statsLevelControl = byId("stats-preview-level");
const statsLevels = new Map();

function setRosterCollapsed(collapsed) {
  byId("layout").classList.toggle("roster-collapsed", collapsed);
  byId("roster-panel").hidden = collapsed;
  rosterToggle.setAttribute("aria-expanded", String(!collapsed));
  rosterToggle.querySelector(".roster-chevron").textContent = collapsed ? "›" : "‹";
}

try { setRosterCollapsed(localStorage.getItem("wayfinder.roster") === "collapsed"); } catch {}

function setStatsOpen(open) {
  if (!statsPanel) return;
  byId("layout").classList.toggle("stats-open", open);
  statsPanel.hidden = !open;
  statsToggle.setAttribute("aria-expanded", String(open));
  statsToggle.querySelector(".stats-chevron").textContent = open ? "›" : "‹";
  byId("stats-toggle-label").textContent = open ? "Close stats" : "Stats";
}

try { setStatsOpen(localStorage.getItem("wayfinder.stats") === "open"); } catch {}

let roster = [];
let activeId = "";
let view = "roadmap";
let storageFailed = false;
let loadFailed = false;
let openImportReview = true;
const IMPORT_REVIEW_SESSION_KEY = "wayfinder.import-review-sections";
const importReviewHeadings = ["header", "matches", "languages", "spells", "skills"];
const importReviewSections = new Map();
try { openImportReview = localStorage.getItem("wayfinder.import-review") !== "off"; } catch {}
try {
  for (const [id, section] of JSON.parse(sessionStorage.getItem(IMPORT_REVIEW_SESSION_KEY) ?? "[]")) {
    if (typeof id === "string" && importReviewHeadings.includes(section)) importReviewSections.set(id, section);
  }
} catch {}

function setImportReviewSection(id, section) {
  if (section) importReviewSections.set(id, section);
  else importReviewSections.delete(id);
  try { sessionStorage.setItem(IMPORT_REVIEW_SESSION_KEY, JSON.stringify([...importReviewSections])); } catch {}
}

function loadRoster(value) {
  const saved = JSON.parse(value);
  if (saved?.version !== 1 || !Array.isArray(saved.characters)) throw new Error("Unsupported roster.");
  roster = saved.characters.map(normalizeCharacter);
  activeId = roster.some((c) => c.id === saved.activeId) ? saved.activeId : roster[0]?.id;
}

try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) loadRoster(saved);
} catch {
  loadFailed = true;
}

if (!roster.length) roster.push(newCharacter());
activeId ||= roster[0].id;
const character = () => roster.find((c) => c.id === activeId);

function save() {
  try {
    if (loadFailed) throw new Error("Existing storage may be unreadable.");
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, activeId, characters: roster }));
    storageFailed = false;
  } catch {
    storageFailed = true;
  }
  renderSaveStatus();
}

function renderSaveStatus() {
  const status = byId("save-status");
  const message = loadFailed ? "Saved data could not be loaded. Export to keep a copy of new work."
    : storageFailed ? "Browser storage is unavailable. Export to keep a copy."
    : "Saved in this browser";
  if (status.textContent !== message) status.textContent = message;
}

function select(path, value, options, placeholder) {
  const choices = placeholder === undefined ? options : [["", placeholder], ...options];
  return `<select data-path="${path}">${choices.map(([id, name, disabled]) =>
    `<option value="${escapeHTML(id)}"${String(value) === String(id) ? " selected" : ""}${disabled ? " disabled" : ""}>${escapeHTML(name)}</option>`
  ).join("")}</select>`;
}

function textField(path, value, placeholder = "", max = 120) {
  return `<input data-path="${path}" value="${escapeHTML(value)}" placeholder="${escapeHTML(placeholder)}" maxlength="${max}">`;
}

function numberField(path, value, min, max, nullable = false) {
  return `<input type="number" data-path="${path}" value="${escapeHTML(value)}" min="${min}" max="${max}" step="1"${nullable ? ' data-nullable="true" placeholder="None"' : ""}>`;
}

const checkbox = (path, value) => `<input type="checkbox" data-path="${path}"${value ? " checked" : ""}>`;
const field = (label, control) => `<label class="field"><span>${escapeHTML(label)}</span>${control}</label>`;
const card = (title, contents, extra = "", cardClass = "") =>
  `<section class="card ${cardClass}"><div class="card-heading"><h2>${title}</h2>${extra}</div>${contents}</section>`;
const action = (name, label, cls = "") => `<button type="button" data-action="${name}" class="${cls}">${label}</button>`;
const output = (key, value) => `<output data-output="${key}">${value}</output>`;

function renderChrome(stats = sheetStats(character())) {
  const c = character();
  const description = [displayChoice(c.ancestry, c.customAncestry), heritageEntry(c)?.name || c.heritage.trim(),
    displayChoice(c.className, c.customClass)].filter(Boolean).join(" · ");
  byId("character-header").innerHTML = `
    <div><h1>${escapeHTML(labelName(c))}</h1>${description ? `<p>${escapeHTML(description)}</p>` : ""}</div>
    <div class="level-mark"><strong>${c.level}</strong><span>Level</span></div>`;
  byId("roster").innerHTML = roster.map((item) => {
    const role = displayChoice(item.className, item.customClass);
    const current = item.id === activeId;
    return `<button type="button" class="roster-item${current ? " selected" : ""}" data-character="${escapeHTML(item.id)}"${current ? ' aria-current="true"' : ""}>
      <span class="roster-initial" aria-hidden="true">${escapeHTML(Array.from(labelName(item))[0].toUpperCase())}</span>
      <span><strong>${escapeHTML(labelName(item))}</strong><small>Level ${item.level}${role ? ` · ${escapeHTML(role)}` : ""}</small></span>
    </button>`;
  }).join("");
  const showNotice = stats.pending.length > 0 && view !== "roadmap";
  byId("notice").hidden = !showNotice;
  byId("notice").innerHTML = showNotice
    ? `<span><strong>Build in progress</strong> · Choose ${escapeHTML(stats.pending.join(", "))}.</span>${view !== "build" ? '<button type="button" data-view="roadmap">Open progression</button>' : ""}`
    : "";
  const returnBar = byId("import-review-return");
  if (returnBar) {
    const reviewing = importReviewSections.has(c.id);
    const editing = ["roadmap", "spells", "skills", "library"].includes(view);
    returnBar.hidden = !c.foundry || view === "import-review" || (!reviewing && !editing);
    returnBar.querySelector("button").textContent = reviewing ? "Return to import review" : "Review Foundry import";
  }
}

function render({ focusPath } = {}) {
  const c = character();
  const stats = sheetStats(c);
  if (view === "import-review" && !importReviewSections.has(c.id)) setImportReviewSection(c.id, "header");
  renderChrome(stats);
  renderStatsPanel(c, stats);
  for (const tab of byId("navigation").querySelectorAll("[data-view]")) {
    if (tab.dataset.view === (view === "import-review" ? "review" : view)) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  byId("screen").innerHTML = { sheet: overview, build, roadmap, review, "import-review": importReview,
    tree: buildTree, skills, spells: spellbook, library, journal, forge: forgeView }[view](c, stats);
  const progression = byId("screen").querySelector(".progression-levels");
  const currentLevel = progression?.querySelector('[aria-current="step"]');
  if (currentLevel) {
    const area = progression.getBoundingClientRect();
    const selected = currentLevel.getBoundingClientRect();
    const vertical = selected.bottom - area.bottom;
    const horizontal = selected.right - area.right;
    if (vertical > 0) progression.scrollTop += vertical + 6;
    if (horizontal > 0) progression.scrollLeft += horizontal + 6;
  }
  renderSaveStatus();
  if (focusPath) {
    const control = Array.from(byId("screen").querySelectorAll("[data-path]")).find((row) => row.dataset.path === focusPath);
    const section = control?.closest("details");
    if (section) section.open = true;
    control?.focus({ preventScroll: true });
  }
}

function renderStatsPanel(c, editedStats) {
  if (!statsPanel || statsPanel.hidden) return;
  const selected = statsLevels.get(c.id);
  const preview = selected == null || selected === c.level ? c : { ...c, level: selected };
  const stats = preview === c && editedStats ? editedStats : sheetStats(preview);
  statsLevelControl.value = selected ?? "follow";
  byId("stats-level-label").textContent = `Level ${preview.level}`;
  const readout = byId("stats-readout");
  const sameCharacter = readout.dataset.character === c.id;
  const scroll = sameCharacter ? readout.scrollTop : 0;
  const expanded = new Set(sameCharacter ? [...readout.querySelectorAll("details[open]")].map((row) => row.dataset.statsGroup)
    : defaultStatsGroups);
  readout.dataset.character = c.id;
  readout.innerHTML = previewStatsContent(preview, stats, expanded);
  readout.scrollTop = scroll;
}

if (statsLevelControl) {
  statsLevelControl.innerHTML = '<option value="follow">Follow selected level</option>'
    + Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}">Level ${i + 1}</option>`).join("");
  statsLevelControl.addEventListener("change", () => {
    if (statsLevelControl.value === "follow") statsLevels.delete(activeId);
    else statsLevels.set(activeId, integer(statsLevelControl.value, 1, 20));
    renderStatsPanel(character());
  });
}

function attributeTiles(stats) {
  return `<div class="attributes">${attributeKeys.map((key) =>
    `<div><span>${ATTRIBUTES[key]}</span><strong>${signed(stats.values[key])}</strong>
    ${stats.partials.has(key) ? "<small>Partial boost</small>" : ""}</div>`
  ).join("")}</div>`;
}

function overview(c, stats) {
  const summary = [
    ["ac", "Armor Class", stats.ac], ["speed", "Speed", `${stats.speed} ft`],
    ["perception", "Perception", signed(stats.perception)], ["classDC", "Class DC", stats.classDC ?? "—"],
    ...(stats.spellDC === null ? [] : [["spellAttack", "Spell attack", signed(stats.spellAttack)], ["spellDC", "Spell DC", stats.spellDC]]),
  ];
  return `<div class="summary">${summary.map(([key, label, value]) =>
    `<div><span>${label}</span>${output(key, value)}</div>`).join("")}</div>
    <div class="overview-grid">
      ${card("Hit Points", `<div class="hp-track">${output("hp", stats.hp)} <span>/ ${output("maxHP", stats.maxHP)} HP</span></div>
        <progress id="hp-bar" aria-label="Hit Points" max="${stats.maxHP}" value="${stats.hp}"></progress>
        <form id="hp-controls" class="hp-controls"><label class="field"><span>Amount</span><input name="amount" type="number" min="1" max="9999" value="1" required></label>
          <button type="submit" name="kind" value="damage" class="danger">Damage</button>
          <button type="submit" name="kind" value="heal">Heal</button></form>
        <div class="fields combat-fields">
          ${field("Temp HP", numberField("tempHP", c.tempHP, 0, 9999))}
          ${field("Dying", numberField("dying", c.dying, 0, 20))}
          ${field("Wounded", numberField("wounded", c.wounded, 0, 20))}
        </div>`)}
      ${card("Defenses", `<dl class="saves">${["fort", "ref", "will"].map((key) =>
        `<div><dt>${STAT_NAMES[key]} <small>${RANKS[c.rankOverrides[key] ?? stats.defaultRanks[key]]}</small></dt><dd>${output(key, signed(stats[key]))}</dd></div>`
      ).join("")}</dl><label class="checkline">${checkbox("shieldRaised", c.shieldRaised)} Shield raised</label>
      ${field("Conditions", textField("conditions", c.conditions, "e.g. Frightened 1", 200))}`)}
    </div>
    ${card("Attributes", attributeTiles(stats), '<button type="button" data-view="build">Edit boosts</button>')}
    ${card("Languages", `<p>${escapeHTML(languagesAt(c).map(languageLabel).join(", ") || "No languages recorded.")}</p>`,
      '<button type="button" data-plan="level" data-level="1" data-focus-target="language-choices">Starting languages</button>')}
    ${card("Strikes", c.strikes.length ? `<p class="muted">Enter the attack attribute, rank, and net adjustment for each Strike. Damage is recorded as written.</p>
      ${c.strikes.map((row, i) => strikeRow(c, stats, row, i)).join("")}` : '<p class="muted">Add a weapon or unarmed Strike to see its attack bonuses.</p>', action("add-strike", "Add Strike"))}
    ${learnedAbilities(stats.abilities)}
    ${card("Session", `<div class="fields">${field("Hero Points", numberField("hero", c.hero, 0, 3))}${field("XP", numberField("xp", c.xp, 0, 999999))}</div>`) }`;
}

function strikeRow(c, stats, row, i) {
  const path = `strikes.${i}`;
  const modifiers = strikeModifiers(c, stats, row).map(signed);
  return `<fieldset class="entry"><legend>Strike ${i + 1}</legend>
    <div class="fields">
      ${field("Name", textField(`${path}.name`, row.name, "e.g. Longsword"))}
      ${field("Attack attribute", select(`${path}.attribute`, row.attribute, attributeOptions))}
      ${field("Rank", select(`${path}.rank`, row.rank, rankOptions))}
      ${field("Attack adjustment", numberField(`${path}.adjustment`, row.adjustment, -99, 99))}
      ${field("Damage", textField(`${path}.damage`, row.damage, "e.g. 1d8+4 slashing"))}
      <label class="checkline">${checkbox(`${path}.agile`, row.agile)} Agile</label>
    </div>
    <div class="entry-footer"><span>Attack bonuses ${output(`strike-${i}`, modifiers.join(" / "))}</span>
      ${action(`remove-strike:${i}`, "Remove", "ghost")}</div></fieldset>`;
}

function boosts(path, choices, restrictions, fixed = []) {
  const selected = restrictions.map((group, i) => group.length === 1 ? group[0] : choices[i] ?? "");
  return selected.map((current, i) => {
    const used = [...fixed, ...selected.filter((_, index) => index !== i)];
    if (restrictions[i].length === 1) return field(`Boost ${i + 1}`, `<input value="${ATTRIBUTES[restrictions[i][0]]}" readonly>`);
    const options = restrictions[i].map((key) => [key, ATTRIBUTES[key], used.includes(key) && key !== current]);
    return field(`Boost ${i + 1}`, select(`${path}.${i}`, current, options, "Choose attribute"));
  }).join("");
}

function foundationIdentityFields(c, kind) {
  const choices = (type, data) => valuesOf([...catalogNames(type, Object.keys(data)), "Custom"]);
  if (kind === "ancestry") {
    return field("Ancestry", select("ancestry", c.ancestry, choices(kind, ANCESTRIES))) + (c.ancestry === "Custom"
      ? field("Ancestry name", textField("customAncestry", c.customAncestry))
        + field("Ancestry HP", numberField("ancestryHP", c.ancestryHP, 1, 40))
        + field("Base Speed (ft)", numberField("baseSpeed", c.baseSpeed, 0, 200)) : "");
  }
  if (kind === "heritage") {
    const heritages = availableHeritages(c);
    return heritages.length ? field("Heritage", select("heritageId", c.heritageId, heritages.map((entry) => [entry.id, entry.name]), "Choose a heritage"))
      : field("Heritage", textField("heritage", c.heritage));
  }
  if (kind === "background") {
    return field("Background", select("background", c.background, choices(kind, BACKGROUNDS)))
      + (c.background === "Custom" ? field("Background name", textField("customBackground", c.customBackground)) : "");
  }
  return field("Class", select("className", c.className, choices(kind, CLASSES), "Choose a class"))
    + (c.className === "Custom" ? field("Class name", textField("customClass", c.customClass))
      + field("Class HP per level", numberField("classHP", c.classHP, 1, 30)) : "");
}

function foundationFields(c) {
  return `<div class="fields foundation-fields">${field("Character name", textField("name", c.name, "Name your character"))}
    ${foundationOrder().map((kind) => foundationIdentityFields(c, kind)).join("")}</div>`;
}

function ancestryBoostFields(c) {
  const ap = ancestryProfile(c);
  const restrictedAncestry = c.ancestry === "Custom" && c.ancestryMode === "printed";
  return `<div class="fields">
    ${field("Boost method", select("ancestryMode", c.ancestryMode, [["printed", "Ancestry’s listed boosts"], ["alternate", "Two alternate free boosts"]]))}
    ${restrictedAncestry ? field("Fixed boost 1", select("ancestryFixed.0", c.ancestryFixed[0], attributeOptions, "None"))
      + field("Fixed boost 2", select("ancestryFixed.1", c.ancestryFixed[1], attributeOptions, "None"))
      + field("Ancestry flaw", select("ancestryFlaw", c.ancestryFlaw, attributeOptions, "None"))
      + field("Number of free boosts", select("ancestryFreeCount", c.ancestryFreeCount, [[0, "0"], [1, "1"], [2, "2"]])) : ""}
    ${boosts("ancestryBoosts", c.ancestryBoosts, ap.choices, ap.boosts)}
  </div>${ap.boosts.length || ap.flaws.length ? `<p class="muted">${[...ap.boosts.map((key) => `+${ATTRIBUTES[key]}`), ...ap.flaws.map((key) => `−${ATTRIBUTES[key]}`)].join(" · ")}</p>` : ""}`;
}

function backgroundBoostFields(c) {
  const bg = characterBackground(c);
  return `<div class="fields">${boosts("backgroundBoosts", c.backgroundBoosts, bg.groups)}</div>
    ${bg.skills.length || bg.lore.length || bg.feat ? `<p class="muted">Background grants ${escapeHTML([...bg.skills, ...bg.lore, bg.feat].filter(Boolean).join(", "))}.</p>` : ""}`;
}

function classSetupFields(c) {
  const profile = characterClass(c);
  return `<div class="fields">
    ${field("Key attribute", select("classKey", c.classKey, profile.keys.map((key) => [key, ATTRIBUTES[key]]), "Choose attribute"))}
    ${profile.skillChoices?.length > 1 ? field("Class skill", select("classSkill", c.classSkill, valuesOf(profile.skillChoices), "Choose skill")) : ""}
  </div>`;
}

function build(c, stats) {
  const profile = characterClass(c);
  return `${card("Character foundation", foundationFields(c) + `<div class="fields setup-fields">
    ${field("Player name", textField("player", c.player))}
    ${field("Level", numberField("level", c.level, 1, 20))}
    ${availableHeritages(c).length ? field("Heritage notes", textField("heritage", c.heritage)) : ""}
  </div>`, action("remove-character", "Remove character", "danger"))}
  ${card("Ancestry boosts", ancestryBoostFields(c))}
  ${c.background ? card("Background boosts", backgroundBoostFields(c)) : ""}
  ${c.className ? card("Class choices", classSetupFields(c)) : ""}
  ${card("Free attribute boosts", `<fieldset><legend>Level 1</legend><div class="fields">${boosts("freeBoosts", c.freeBoosts, Array(4).fill(attributeKeys))}</div></fieldset>
    ${MILESTONES.filter((level) => level <= c.level).map((level) => `<fieldset><legend>Level ${level}</legend>
      <div class="fields">${boosts(`milestoneBoosts.${level}`, c.milestoneBoosts[level], Array(4).fill(attributeKeys))}</div></fieldset>`).join("")}
    ${attributeTiles(stats)}`)}
  ${card("Defenses and spellcasting", `<div class="fields">
    ${field("Armor category", select("armorCategory", c.armorCategory, ARMOR.map((key) => [key, STAT_NAMES[key]])))}
    ${field("Armor item bonus", numberField("armorItem", c.armorItem, 0, 20))}
    ${field("Dexterity cap", numberField("dexCap", c.dexCap, 0, 20, true))}
    ${field("Raised shield bonus", numberField("shieldBonus", c.shieldBonus, 0, 20))}
    ${field("Other AC adjustment", numberField("acAdjustment", c.acAdjustment, -99, 99))}
    ${field("Max HP adjustment", numberField("hpAdjustment", c.hpAdjustment, -999, 999))}
    ${field("Speed adjustment (ft)", numberField("speedAdjustment", c.speedAdjustment, -200, 200))}
    ${field("Casting attribute", select("spellKey", c.spellKey, attributeOptions, profile.spellKey ? `Class default (${ATTRIBUTES[profile.spellKey]})` : "No spellcasting"))}
  </div><p class="muted">Enter net adjustments for armor penalties, feats, conditions, and other effects where they apply.</p>
  <div class="table-wrap"><table><thead><tr><th scope="col">Statistic</th><th scope="col">Proficiency</th><th scope="col">Other adjustment</th></tr></thead>
  <tbody>${Object.entries(STAT_NAMES).map(([key, name]) => `<tr><th scope="row">${name}</th>
    <td>${field(`${name} proficiency`, select(`rankOverrides.${key}`, c.rankOverrides[key] ?? "", rankOptions, `Build default (${RANKS[stats.defaultRanks[key]]})`))}</td>
    <td>${ARMOR.includes(key) ? "—" : field(`${name} adjustment`, numberField(`saveAdjustments.${key}`, c.saveAdjustments[key] ?? 0, -99, 99))}</td></tr>`).join("")}
  </tbody></table></div>`)}`;
}

function skills(c, stats) {
  const profile = characterClass(c);
  const bg = characterBackground(c);
  const { chosen, granted, required } = startingSkillChoices(c);
  const trained = skillGrants(c);
  const multiclass = multiclassSkillPlan(c, stats.abilities);
  const imported = required != null && chosen.length < required ? foundrySkillHistory(c).training : [];
  const tracker = required == null ? "Set skill ranks from your character’s sources."
    : `${chosen.length} of ${required} starting class skill choices recorded. The ranks below include grants and increases through level ${c.level}.`;
  const rows = Object.entries(SKILLS).map(([name, attribute]) => {
    const { rank, adjustment = 0 } = c.skillEntries[name] ?? {};
    const natural = activeSkillIncreases(c, skillBaseRank(c, name, trained), name, stats.abilities, multiclass);
    return { name, attribute, rank, adjustment, natural };
  });
  const counts = RANKS.map((_, rank) => rows.filter((row) => (row.rank ?? row.natural) === rank).length);
  const ranks = [1, 2, 3, 4, 0].filter((rank) => counts[rank]).map((rank) => `${counts[rank]} ${RANKS[rank].toLowerCase()}`).join(" · ");
  return `${card("Skills", `<p class="muted">${tracker}</p>
    <p class="skill-rank-summary"><strong>Level ${c.level} skill ranks</strong> · ${ranks}. Lore appears below.</p>
    ${imported.length ? `<p class="muted">Forge shows these skills at level ${c.foundry.level} without recording when they were trained. Select the ones you remember taking at level 1. ${escapeHTML(imported.join(", "))}.</p>` : ""}
    <div class="table-wrap"><table><thead><tr><th scope="col">Skill</th><th scope="col">Starting choice</th><th scope="col">Proficiency</th><th scope="col">Adjustment</th><th scope="col">Total</th></tr></thead>
    <tbody>${rows.map(({name, attribute, rank, adjustment, natural}) => {
      return `<tr><th scope="row">${name} <small>${attribute.toUpperCase()}</small></th>
        <td>${granted.has(name) ? "Granted" : profile.skillCount === undefined ? "—"
        : field(`Choose ${name} for class training`, checkbox(`skillTraining.${name}`, c.skillTraining.includes(name)))}</td>
        <td>${field(`${name} proficiency`, select(`skillEntries.${name}.rank`, rank ?? "", rankOptions, `Default (${RANKS[natural]})`))}</td>
        <td>${field(`${name} adjustment`, numberField(`skillEntries.${name}.adjustment`, adjustment, -99, 99))}</td>
        <td class="total">${output(`skill-${name}`, signed(skillModifier(c, stats, { attribute, rank: rank ?? natural, adjustment })))}</td></tr>`;
    }).join("")}</tbody></table></div>`)}
    ${card("Lore", `${bg.lore.map((name, index) => `<p class="muted">Background Lore ${escapeHTML(name)}. ${action(`add-background-lore:${index}`, "Add to sheet")}</p>`).join("")}
    ${!bg.lore.length && !c.lore.length && !grantedLore(c, stats.abilities).length ? '<p class="muted">Add each Lore specialty as its own Intelligence-based skill.</p>' : ""}
    ${grantedLore(c, stats.abilities).filter(({ name }) => !c.lore.some((row) => row.name === name)).map(({ name, level }) => {
      const rank = effectiveSkillRank(c, `Lore: ${name}`, trained);
      return `<div class="slot"><strong>${escapeHTML(name)}</strong> · ${RANKS[rank]} · ${signed(stats.values.int + proficiency(c.level, rank))}
        <small> Additional Lore at level ${level}</small></div>`;
    }).join("")}
    ${c.lore.map((row, i) => `<fieldset class="entry"><legend>Lore ${i + 1}</legend><div class="fields">
      ${field("Specialty", textField(`lore.${i}.name`, row.name, "e.g. Sailing Lore"))}
      ${field("Rank", select(`lore.${i}.rank`, row.rank, rankOptions))}
      ${field("Adjustment", numberField(`lore.${i}.adjustment`, row.adjustment, -99, 99))}
      </div><div class="entry-footer"><span>Total ${output(`lore-${i}`, signed(skillModifier(c, stats, { ...row, attribute: "int", rank: effectiveSkillRank(c, `Lore: ${row.name}`) })))}</span>
      ${action(`remove-lore:${i}`, "Remove", "ghost")}</div></fieldset>`).join("")}`, action("add-lore", "Add Lore"))}`;
}

function journal(c) {
  return `<div class="journal-grid">${[["feats", "Feats and features"], ["equipment", "Equipment and currency"],
    ["spells", "Spells and slots"], ["notes", "Character and campaign notes"]].map(([key, label]) =>
    card(label, `<textarea aria-label="${label}" data-path="${key}" rows="8" maxlength="20000">\n${escapeHTML(c[key])}</textarea>`)).join("")}</div>`;
}

function syncCalculated() {
  const c = character();
  const stats = sheetStats(c);
  const trained = skillGrants(c);
  const displays = { ...stats, speed: `${stats.speed} ft`, classDC: stats.classDC ?? "—" };
  for (const stat of ["perception", "fort", "ref", "will", "spellAttack"]) displays[stat] = signed(stats[stat]);
  for (const [name, attribute] of Object.entries(SKILLS)) {
    const data = c.skillEntries[name] ?? {};
    displays[`skill-${name}`] = signed(skillModifier(c, stats, {
      attribute, rank: effectiveSkillRank(c, name, trained), adjustment: data.adjustment ?? 0,
    }));
  }
  c.lore.forEach((row, i) => {
    displays[`lore-${i}`] = signed(skillModifier(c, stats, { ...row, attribute: "int", rank: effectiveSkillRank(c, `Lore: ${row.name}`, trained) }));
  });
  c.strikes.forEach((row, i) => { displays[`strike-${i}`] = strikeModifiers(c, stats, row).map(signed).join(" / "); });
  for (const item of byId("screen").querySelectorAll("[data-output]")) item.value = displays[item.dataset.output];
  const bar = byId("hp-bar");
  if (bar) {
    bar.max = stats.maxHP;
    bar.value = stats.hp;
  }
  renderStatsPanel(c, stats);
}

function setIdentityChoice(c, path, value) {
  if (path === "heritageId" && value && !availableHeritages(c).some((entry) => entry.id === value)) return;
  if (c[path] === value) return;
  c[path] = value;
  if (path === "className") {
    const profile = characterClass(c);
    if (!value || !profile.keys.includes(c.classKey)) c.classKey = value && profile.keys.length === 1 ? profile.keys[0] : "";
    if (!profile.skillChoices?.includes(c.classSkill)) c.classSkill = "";
    c.spellKey = "";
  }
  if (path === "background") {
    characterBackground(c).groups.forEach((group, i) => {
      if (!group.includes(c.backgroundBoosts[i])) c.backgroundBoosts[i] = "";
    });
  }
  if (path === "ancestry" && !availableHeritages(c).some((entry) => entry.id === c.heritageId)) c.heritageId = "";
}

function updateControl(control) {
  const c = character();
  const path = control.dataset.path;
  const keys = path.split(".");
  let value = control.value;
  if (control.type === "checkbox") value = control.checked;
  if (control.type === "number") {
    if (value === "" && !control.dataset.nullable) return;
    value = value === "" ? null : integer(value, Number(control.min), Number(control.max));
  }
  if (keys[0] === "skillTraining") {
    c.skillTraining = c.skillTraining.filter((name) => name !== keys[1]);
    if (value) c.skillTraining.push(keys[1]);
    return;
  }
  if (path.startsWith("skillEntries.")) c.skillEntries[keys[1]] ??= { rank: null, adjustment: 0 };
  if (path.startsWith("rankOverrides.") || path.startsWith("skillEntries.") && keys[2] === "rank") value = value === "" ? null : Number(value);
  if (path === "ancestryFreeCount" || /^(strikes|lore)\.\d+\.rank$/.test(path)) value = Number(value);
  if (keys[0] === "roadmap") {
    planStep(c, Number(keys[1]));
    if (keys[2] === "languages") value = languageKey(value);
  }
  if (Object.values(identityFields).includes(path)) {
    setIdentityChoice(c, path, value);
    return;
  }
  const last = keys.pop();
  const target = keys.reduce((parent, key) => parent[key], c);
  if (keys[2] === "extraGrants" && last === "kind" && target.kind !== value) target.value = "";
  target[last] = value;
}

byId("screen").addEventListener("input", ({ target }) => {
  if (handleSpellField(target, "input")) return;
  if (handlePlannerField(target, "input")) return;
  const path = target.dataset.path;
  if (!path || target.matches("select, [type=checkbox]") || path === "level") return;
  updateControl(target);
  save();
  if (["name", "heritage", "customAncestry", "customBackground", "customClass"].includes(path)) renderChrome();
  if (target.type === "number") syncCalculated();
  else renderStatsPanel(character());
});

byId("screen").addEventListener("keydown", (event) => {
  const current = event.target.closest('[role="tab"][data-plan="foundation-tab"]');
  if (!current || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const tabs = [...current.parentElement.querySelectorAll('[role="tab"]')];
  const index = tabs.indexOf(current);
  const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
    : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
  event.preventDefault();
  tabs[next].click();
});

byId("screen").addEventListener("change", ({ target }) => {
  if (handleSpellField(target, "change")) return;
  if (handlePlannerField(target, "change")) return;
  const path = target.dataset.path;
  if (!path) return;
  if (path === "preferences.importReview") {
    openImportReview = target.checked;
    try { localStorage.setItem("wayfinder.import-review", openImportReview ? "on" : "off"); } catch {}
    return;
  }
  if (path === "preferences.foundationOrder") {
    classFirst = target.value === "class-first";
    foundationTab = foundationOrder()[0];
    try { localStorage.setItem("wayfinder.foundation-order", classFirst ? "class-first" : "ancestry-first"); } catch {}
    render({ focusPath: path });
    return;
  }
  if (path === "preferences.foundationLayout") {
    stackedFoundation = target.value === "stacked";
    try { localStorage.setItem("wayfinder.foundation-layout", stackedFoundation ? "stacked" : "tabs"); } catch {}
    render({ focusPath: path });
    return;
  }
  if (path === "tree.group") {
    treeGroup = target.value === "type" ? "type" : "level";
    render({ focusPath: path });
    return;
  }
  if (path.includes(".languages.") && target.type === "text") {
    updateControl(target);
    save();
    if (document.activeElement === target) render({ focusPath: path });
    return;
  }
  if (target.matches("select, [type=checkbox]") || path === "level") {
    updateControl(target);
    save();
    render({ focusPath: path });
    return;
  }
  if (target.type === "number") {
    const value = path.split(".").reduce((parent, key) => parent?.[key], character());
    target.value = value ?? (target.dataset.nullable ? "" : 0);
  }
});

byId("screen").addEventListener("submit", (event) => {
  if (handleSpellSubmit(event)) return;
  if (event.target.id !== "hp-controls") return;
  event.preventDefault();
  const kind = event.submitter?.value;
  if (!["damage", "heal"].includes(kind)) return;
  changeHP(character(), kind, integer(new FormData(event.target).get("amount"), 1, 9999));
  save();
  syncCalculated();
  const current = byId("screen").querySelector('[data-path="tempHP"]');
  current.value = character().tempHP;
});

function activate(c, destination = view) {
  activeId = c.id;
  view = destination === "import-review" && !c.foundry ? "roadmap" : destination;
  libraryPick = null;
  save();
  render();
}

function focusImportReview() {
  const section = importReviewSections.get(activeId) || "header";
  const heading = byId("screen").querySelector(`.import-review-${section} h2`);
  heading?.setAttribute("tabindex", "-1");
  heading?.focus();
}

function showImportMatchResult(c, message) {
  setImportReviewSection(c.id, "matches");
  render();
  const status = byId("import-placement-status");
  status.hidden = false;
  status.textContent = message;
  focusImportReview();
}

function exportCharacter() {
  const c = character();
  const contents = JSON.stringify({ format: FORMAT, version: 1, character: c }, null, 2);
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${labelName(c).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "character"}.pf2e.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

byId("import-file").addEventListener("change", async ({ target }) => {
  const file = target.files[0];
  target.value = "";
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw new Error("Choose a character JSON file under 5 MB.");
    const parsed = JSON.parse(await file.text());
    if (parsed?.format === FORMAT && parsed.version !== 1) throw new Error("Choose a version 1 Wayfinder character export.");
    const fromFoundry = parsed?.format !== FORMAT;
    const c = fromFoundry ? importFoundryCharacter(parsed) : normalizeCharacter(parsed.character);
    c.id = makeId();
    roster.push(c);
    activate(c, fromFoundry && openImportReview ? "import-review" : "roadmap");
    if (view === "import-review") focusImportReview();
  } catch (error) {
    alert(error instanceof SyntaxError ? "This file does not contain valid JSON." : error.message);
  }
});

document.addEventListener("click", ({ target }) => {
  const spellButton = target.closest("button[data-spell-action]");
  if (spellButton) {
    handleSpellClick(spellButton);
    return;
  }
  const button = target.closest("button[data-view], button[data-action], button[data-character], button[data-plan]");
  if (!button) return;
  if (view === "import-review" && button.dataset.importReviewSection) {
    setImportReviewSection(activeId, button.dataset.importReviewSection);
  }
  if (button.dataset.plan) {
    handlePlannerClick(button);
    return;
  }
  if (button.dataset.view) {
    if (button.hasAttribute("data-end-import-review")) setImportReviewSection(activeId);
    if (libraryPick) resetLibraryFilters();
    libraryPick = null;
    view = button.dataset.view;
    render();
    if (view === "import-review") focusImportReview();
    else byId("navigation").querySelector(`[data-view="${view}"]`)?.focus({ preventScroll: true });
    return;
  }
  if (button.dataset.character) {
    activate(roster.find((c) => c.id === button.dataset.character));
    byId("roster").querySelector("[aria-current]").focus({ preventScroll: true });
    return;
  }
  const [command, index] = button.dataset.action.split(":");
  const c = character();
  let focusPath;
  switch (command) {
    case "rematch-import":
      if (view === "import-review" && c.foundry) showImportMatchResult(c, "Updated suggestions for the remaining choices.");
      return;
    case "accept-import-match":
    case "discard-import-match": {
      if (view !== "import-review" || !c.foundry) return;
      const proposal = importPlacementSuggestions(c).find(({ candidate, slot }) =>
        candidate.id === button.dataset.match && slot.id === button.dataset.matchSlot);
      if (!proposal) return;
      const { candidate, slot } = proposal;
      const accept = command === "accept-import-match";
      if (accept) candidate.apply(c, slot);
      else c.foundry.dismissedPlacements.push(candidate.id);
      save();
      showImportMatchResult(c, accept ? `Recorded ${candidate.name} at level ${slot.level}.` : `Discarded the suggestion for ${candidate.name}.`);
      return;
    }
    case "new": {
      const created = newCharacter();
      roster.push(created);
      foundationTab = foundationOrder()[0];
      activate(created, "roadmap");
      byId("screen").querySelector(".foundation-panel:not([hidden]) [data-path]")?.focus({ preventScroll: true });
      return;
    }
    case "import": byId("import-file").click(); return;
    case "export": exportCharacter(); return;
    case "roster-toggle": {
      const collapsed = rosterToggle.getAttribute("aria-expanded") === "true";
      setRosterCollapsed(collapsed);
      try { localStorage.setItem("wayfinder.roster", collapsed ? "collapsed" : "expanded"); } catch {}
      return;
    }
    case "stats-toggle": {
      const open = statsToggle.getAttribute("aria-expanded") !== "true";
      setStatsOpen(open);
      if (open) renderStatsPanel(c);
      try { localStorage.setItem("wayfinder.stats", open ? "open" : "closed"); } catch {}
      return;
    }
    case "theme": {
      const root = document.documentElement;
      const theme = root.dataset.theme === "light" ? "dark" : "light";
      root.dataset.theme = theme;
      themeToggle.textContent = theme === "light" ? "Dark mode" : "Light mode";
      try { localStorage.setItem("wayfinder.theme", theme); } catch {}
      return;
    }
    case "remove-character": {
      if (!confirm(`Remove ${labelName(c)} from this browser?`)) return;
      setImportReviewSection(activeId);
      statsLevels.delete(activeId);
      roster = roster.filter((item) => item.id !== activeId);
      if (!roster.length) roster.push(newCharacter());
      activate(roster[0], "roadmap");
      return;
    }
    case "add-strike": {
      if (c.strikes.length >= 100) return;
      c.strikes.push({ name: "", attribute: "str", rank: 0, adjustment: 0, damage: "", agile: false });
      focusPath = `strikes.${c.strikes.length - 1}.name`;
      break;
    }
    case "remove-strike": c.strikes.splice(Number(index), 1); break;
    case "add-background-lore":
    case "add-lore": {
      if (c.lore.length >= 100) return;
      const background = command === "add-background-lore";
      const name = background ? characterBackground(c).lore[Number(index)] : "";
      if (background && !name) return;
      const existing = background ? c.lore.findIndex((row) => row.name === name) : -1;
      if (existing === -1) c.lore.push({ name, rank: background ? 1 : 0, adjustment: 0 });
      focusPath = `lore.${existing === -1 ? c.lore.length - 1 : existing}.name`;
      break;
    }
    case "remove-lore": c.lore.splice(Number(index), 1); break;
    default: return;
  }
  save();
  render({ focusPath });
});

addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  const previous = activeId;
  try {
    loadRoster(event.newValue);
    if (!roster.length) roster.push(newCharacter());
    activeId = roster.some((c) => c.id === previous) ? previous : activeId || roster[0].id;
    loadFailed = false;
    storageFailed = false;
    render();
  } catch {
    loadFailed = true;
    renderSaveStatus();
  }
});

save();
render();
