"use strict";

const commonLanguages = ["common", "draconic", "dwarven", "elven", "fey", "gnomish", "goblin", "halfling", "iblydosi",
  "jotun", "orcish", "razatlani", "sakvroth", "tanuki", "wayang", "yaksha", "ysoki"];
const languageKey = (value) => String(value ?? "").trim().toLowerCase().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}'’-]/gu, "").slice(0, 80);
const languageLabel = (key) => key.split("-").filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");

function languagePlan(c) {
  const ancestry = ancestryEntry(c);
  const ancestryId = ancestry?.id.split("/").at(-1);
  const profile = ancestry?.profile?.additionalLanguages ?? bundledAncestryLanguageChoices[ancestryId];
  const automatic = [...new Set((ancestry?.profile?.languages ?? []).map(languageKey).filter(Boolean))];
  const suggestions = profile?.choices?.length ? profile.choices : commonLanguages;
  const known = new Set(automatic);
  const rows = new Map();
  const starting = Math.max(0, getAttributes({ ...c, level: 1 }).values.int) + (profile?.extra ?? 0);
  for (let level = 1; level <= 20; level++) {
    const count = level === 1 ? starting : bonusTrainingCount(c, level);
    const stored = c.roadmap[level]?.languages ?? [];
    const chosen = [];
    const invalid = [];
    for (const [index, key] of stored.entries()) {
      if (!key) continue;
      if (index >= count) invalid.push(`There is no language choice for ${languageLabel(key)} at this level.`);
      else if (known.has(key)) invalid.push(`${languageLabel(key)} is already known.`);
      else { known.add(key); chosen.push(key); }
    }
    rows.set(level, { count, stored, chosen, invalid, missing: count - chosen.length, history: 0 });
  }
  const snapshot = c.foundry;
  const imported = [...new Set((snapshot?.languages ?? []).map(languageKey).filter((key) => key && !automatic.includes(key)))];
  const recordedAtImport = [...rows].filter(([level]) => level <= snapshot?.level).flatMap(([, row]) => row.chosen);
  const unplaced = imported.filter((key) => !recordedAtImport.includes(key));
  let undocumented = unplaced.length;
  for (const [level, row] of rows) {
    if (level > (snapshot?.level ?? 0) || !undocumented) break;
    row.history = Math.min(row.missing, undocumented);
    row.missing -= row.history;
    undocumented -= row.history;
  }
  return { automatic, suggestions, rows, imported, unplaced };
}

function languagesAt(c, plan = languagePlan(c)) {
  const planned = [...plan.rows].filter(([level]) => level <= c.level).flatMap(([, row]) => row.chosen);
  const snapshot = c.level >= (c.foundry?.level ?? Infinity) ? plan.unplaced : [];
  return [...new Set([...plan.automatic, ...planned, ...snapshot])];
}

function languageFields(c, plan) {
  const { level } = c;
  const { count, stored, missing, history } = plan.rows.get(level);
  const importLevel = c.foundry?.level;
  const imported = level === importLevel ? plan.imported : level === 1 || history ? plan.unplaced : [];
  if (level !== 1 && !count && !stored.some(Boolean) && !imported.length) return "";
  const before = new Set(languagesAt({ ...c, level: level - 1 }, plan));
  const options = [...new Set([...plan.suggestions, ...plan.unplaced])].filter((key) => !before.has(key)).sort();
  return `<fieldset id="language-choices" tabindex="-1"><legend>Languages</legend>
    ${level === 1 && plan.automatic.length ? `<p class="muted">Granted by ancestry · ${escapeHTML(plan.automatic.map(languageLabel).join(", "))}</p>` : ""}
    ${imported.length ? `<p><strong>Imported from Foundry at level ${importLevel}</strong> · ${escapeHTML(imported.map(languageLabel).join(", "))}</p>` : ""}
    ${imported.length && plan.unplaced.length ? `<p class="muted">Confirm when you learned each imported language to place it in Progression.</p>
      ${level > 1 && plan.rows.get(1).history ? '<button type="button" data-plan="level" data-level="1" data-focus-target="language-choices">Level 1 language choices</button>' : ""}` : ""}
    ${count ? `<p class="muted">${count} language ${count === 1 ? "choice" : "choices"}${choiceStatus(missing, history)}</p>` : ""}
    ${level === 1 && !count ? `<p class="muted">Additional choices depend on ancestry and starting Intelligence.</p>
      <button type="button" data-plan="foundation-tab" data-tab="finish">Review free boosts</button>` : ""}
    <div class="fields">${Array.from({ length: Math.max(count, stored.length) }, (_, index) => {
      const current = stored[index] ?? "";
      const path = `roadmap.${level}.languages.${index}`;
      const available = options.filter((key) => key === current || !stored.includes(key));
      const custom = current && !available.includes(current);
      if (custom) available.push(current);
      return `<div>${field(`Language ${index + 1}`, select(path, current, available.map((key) => [key, languageLabel(key)]), "Choose language"))}
        <details class="custom-language"${custom ? " open" : ""}><summary>Use a custom language</summary>
          ${field("Custom language", textField(path, custom ? languageLabel(current) : "", "Enter a language you can access", 80))}</details></div>`;
    }).join("")}</div>
  </fieldset>`;
}
