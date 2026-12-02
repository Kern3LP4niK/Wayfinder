"use strict";

function treeBranch(title, contents, detail = "", open = false) {
  return `<details class="tree-branch"${open ? " open" : ""}>
    <summary><strong>${escapeHTML(title)}</strong>${detail ? `<small>${escapeHTML(detail)}</small>` : ""}</summary>
    <div class="tree-children">${contents}</div>
  </details>`;
}

const treeLevel = (level, spells = false) => `<button type="button" class="ghost tree-level" data-plan="level"
  data-level="${level}"${spells ? ' data-next-view="spells"' : ""}>Level ${level}</button>`;

function skillTree(c, abilities) {
  const lore = [...new Set([...c.lore, ...grantedLore(c, abilities)].map(({ name }) => name.trim()).filter(Boolean))];
  const history = Array.from({ length: c.level }, (_, index) => requirementContext({ ...c, level: index + 1 }));
  return [...skillKeys, ...lore.map((name) => `Lore: ${name}`)].map((name) => {
    const ranks = history.map((context) => context.skill(name));
    if (!ranks.some(Boolean)) return "";
    const changes = ranks.flatMap((rank, index) => rank === (ranks[index - 1] ?? 0) ? []
      : [`<li>${treeLevel(index + 1)} <span>${RANKS[rank]}</span></li>`]);
    return treeBranch(name.replace(/^Lore: /, ""), `<ul>${changes.join("")}</ul>`, RANKS[ranks.at(-1)]);
  }).join("") || '<p class="muted">No trained skills recorded.</p>';
}

function spellTree(c, stats) {
  const records = effectiveSpellRecords(c, stats.casting, stats.abilities);
  return stats.casting.map((source) => {
    const rows = records.get(source.id);
    if (!rows.length) return "";
    const branches = spellRanks.map((rank) => {
      const known = rows.filter((row) => row.rank === rank);
      if (!known.length) return "";
      return treeBranch(spellRankLabel(rank), `<ul>${known.map((row) => `<li><span>${escapeHTML(row.entry.name)}</span>
        ${isSignature(source, row, c.level) ? '<small class="muted">Signature</small>' : ""}
        ${row.historyUnassigned ? '<small class="muted">Learning level to confirm</small>' : treeLevel(row.gained, true)}</li>`).join("")}</ul>`);
    }).join("");
    return treeBranch(source.label, branches, `${rows.length} ${rows.length === 1 ? "spell" : "spells"}`);
  }).join("") || '<p class="muted">No spells recorded.</p>';
}

function selectionTree(c, abilities) {
  const training = multiclassSkillPlan(c, abilities);
  return Array.from({ length: c.level }, (_, index) => {
    const level = index + 1;
    const picks = levelChoicesText(c, level, training);
    if (!picks.length) return "";
    return treeBranch(`Level ${level}`, `<ul>${picks.map((pick) => `<li>${escapeHTML(pick)}</li>`).join("")}</ul>
      <div class="tree-actions">${treeLevel(level)}</div>`, `${picks.length} recorded`);
  }).join("") || '<p class="muted">No selections recorded.</p>';
}

function buildTree(c, stats) {
  return card(`Build tree through level ${c.level}`, `<div class="tree-grid">
    ${treeBranch("Skills", skillTree(c, stats.abilities), "", true)}
    ${treeBranch("Spells", spellTree(c, stats), "", true)}
    ${treeBranch("Selections", selectionTree(c, stats.abilities), "", true)}
  </div>`, '<button type="button" data-view="roadmap">Open progression</button>');
}
