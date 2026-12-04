"use strict";

function importReviewTable(headings, rows, emptyText) {
  if (!rows.length) return `<p class="muted">${escapeHTML(emptyText)}</p>`;
  return `<div class="table-wrap"><table><thead><tr>${headings.map((name) => `<th scope="col">${escapeHTML(name)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(([name, ...values]) => `<tr><th scope="row">${escapeHTML(name)}</th>
      ${values.map((value) => `<td>${escapeHTML(value)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function importPlacementReview(c) {
  const suggestions = importPlacementSuggestions(c);
  const buttons = (candidate, slot) => ["Accept", "Discard"].map((label) =>
    `<button type="button" data-action="${label.toLowerCase()}-import-match" data-match="${escapeHTML(candidate.id)}"
      data-match-slot="${escapeHTML(slot.id)}" aria-label="${label} placement for ${escapeHTML(candidate.name)}">${label}</button>`).join("");
  const controls = `<div class="plan-actions">
    ${field("Match order", select("foundry.placementOrder", c.foundry.placementOrder, [["lowest", "Lowest level first"], ["highest", "Highest level first"]]))}
    <button type="button" data-action="rematch-import">Rematch remaining</button>
  </div><p id="import-placement-status" role="status" hidden></p>`;
  return card("Suggested placements", controls + (suggestions.length ? `<p>${suggestions.length} ${suggestions.length === 1 ? "proposal" : "proposals"} fit open choices. Review each proposed level before recording it.</p>
    <ul class="review-list">${suggestions.map(({ candidate, slot }) => {
      const levels = [...new Set(candidate.options.map(({ level }) => level))].sort((a, b) => a - b);
      const detail = levels.length === 1 ? "One eligible level" : `Other eligible levels · ${levels.filter((level) => level !== slot.level).join(", ")}`;
      return `<li><span><strong>${escapeHTML(candidate.name)}</strong><small>Level ${slot.level} · ${escapeHTML(slot.label)}</small>
        <small>${detail}</small></span><div class="plan-actions">${buttons(candidate, slot)}</div></li>`;
    }).join("")}</ul>` : '<p class="muted">No suggested placements to review.</p>'), "", "import-review-matches");
}

function importReview(c) {
  const snapshot = c.foundry;
  const { level } = snapshot;
  const preview = { ...c, level };
  const languages = languagePlan(c);
  const languageRows = [
    ...languages.automatic.map((key) => [languageLabel(key), "Granted by ancestry"]),
    ...languages.imported.map((key) => {
      const placed = [...languages.rows].find(([at, row]) => at <= level && row.chosen.includes(key));
      return [languageLabel(key), placed ? `Level ${placed[0]}` : "Learning level unconfirmed"];
    }),
  ];
  const firstLanguageChoice = [...languages.rows].find(([, row]) => row.history)?.[0];
  const languageButton = firstLanguageChoice ? `<button type="button" data-plan="level" data-level="${firstLanguageChoice}"
    data-import-review-section="languages" data-focus-target="language-choices">Open language choices</button>` : "";

  const sources = spellcastingSources(preview);
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const known = effectiveSpellRecords(preview, sources);
  const spells = snapshot.spells ?? [...known].flatMap(([source, rows]) => rows
    .filter(({ key }) => !key.startsWith("shared:")).map((row) => ({ ...row, source })));
  const spellRows = spells.map(({ source, id, key, rank }) => {
    const entry = catalogById.get(id);
    const recorded = c.casting.entries[source]?.spells.find((row) => row.key === key)
      ?? known.get(source)?.find((row) => row.id === id && row.rank === rank);
    let status = "Check casting entry";
    if (recorded?.historyUnassigned) status = "Learning level unconfirmed";
    else if (recorded?.removed && recorded.removed <= level) status = `Removed at level ${recorded.removed}`;
    else if (recorded) status = `Level ${recorded.gained}`;
    const title = sourceById.get(source)?.label || c.casting.entries[source]?.label || "Source unavailable";
    return [entry.name, title, rank ? `Rank ${rank}` : "Cantrip", status];
  });
  const spellButton = spellRows.length ? `<button type="button" data-plan="level" data-next-view="spells"
    data-import-review-section="spells" data-level="${level}">Open level ${level} spells</button>` : "";

  const skillRows = foundrySkillComparison(c).map(({ name, rank, planned }) =>
    [name, RANKS[rank], RANKS[planned], rank === planned ? "Matches plan" : rank > planned ? "History to confirm" : "Plan is higher"]);
  const skillButtons = skillRows.length ? `<div class="plan-actions">
    ${skillRows.some((row) => row[3] === "History to confirm") ? '<button type="button" data-view="roadmap" data-import-review-section="skills">Open skill progression</button>' : ""}
    <button type="button" data-plan="level" data-next-view="skills" data-import-review-section="skills" data-level="${level}">Open level ${level} skills</button>
  </div>` : "";
  const warnings = foundryReview(preview).filter(({ type }) => type === "review");
  return `${card("Review Foundry import", `
    <p>Exported at level ${level}. Confirm learning and training levels as you reconstruct the build.</p>
    <label class="checkline">${checkbox("preferences.importReview", openImportReview)} Open this review after Foundry imports</label>`,
    '<button type="button" data-view="roadmap" data-end-import-review>Skip for now</button>', "import-review-header")}
    ${importPlacementReview(c)}
    ${card("Languages", importReviewTable(["Language", "Acquired"], languageRows, "No languages recorded."), languageButton, "import-review-languages")}
    ${card("Spells", (snapshot.spells ? "" : '<p class="muted">Spells in the plan at the export level.</p>')
      + importReviewTable(["Spell", "Casting entry", "Rank", "Learned"], spellRows, "No matched spells recorded."), spellButton, "import-review-spells")}
    ${card("Skill ranks", importReviewTable(["Skill", "Foundry", "Plan", "Status"], skillRows, "No trained skills in the export."), skillButtons, "import-review-skills")}
    ${warnings.length ? card("Other import checks", `<ul class="review-list">${warnings.map(({ message }) =>
      `<li>${escapeHTML(message)}</li>`).join("")}</ul>`) : ""}`;
}
