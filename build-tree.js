"use strict";

const treeTypes = ["Ancestry", "Background", "Class", "Archetypes", "Feats", "Attributes", "Skills", "Languages", "Spells", "Other"];
let treeGroup = "level";

function treeNode(name, children = [], { detail = "", selected = false, level, open = false } = {}) {
  return { name, children, detail, selected, level, open };
}

function treeCount(nodes) {
  return nodes.reduce((total, { selected, children }) => total + Number(selected) + treeCount(children), 0);
}

function treeList(nodes) {
  return `<ul class="tree-list">${nodes.map(({ name, children, detail, level, open }) => {
    const label = `<strong>${escapeHTML(name)}</strong>${detail ? ` <small>${escapeHTML(detail)}</small>` : ""}`;
    if (!level && !children.length) return `<li class="tree-leaf">${label}</li>`;
    const edit = level ? `<button type="button" class="tree-level" data-plan="level" data-level="${level}">Edit level ${level}</button>` : "";
    return `<li><details class="tree-branch"${open ? " open" : ""}><summary>${label}</summary>
      <div class="tree-children">${edit}${children.length ? treeList(children) : '<p class="muted">No choices or grants recorded.</p>'}</div>
    </details></li>`;
  }).join("")}</ul>`;
}

function treeLevelGroups(c, level, training, languages) {
  const step = c.roadmap[level] ?? blankPlanStep();
  const plan = spellPlanAt(c, level);
  const starting = level === 1;
  const groups = new Map(treeTypes.map((type) => [type, []]));
  const placedSpells = new Set();
  const add = (type, ...nodes) => groups.get(type).push(...nodes);
  const leaves = (names, detail = "", selected = true) =>
    names.filter(Boolean).map((name) => treeNode(name, [], { detail, selected }));
  const boosts = (name, keys, selected = true) => {
    const children = leaves([...new Set(keys)].map((key) => ATTRIBUTES[key]), "", selected);
    return children.length ? [treeNode(name, children)] : [];
  };

  function entryNode(entry, { detail = "", selected = false, parents = [], children = [], grants = grantEntries(entry) } = {}) {
    const id = entry.id ?? entry.name;
    if (parents.includes(id)) return treeNode(entry.name, [], { detail, selected });
    const path = [...parents, id];
    const choice = (value, label) => {
      const picked = catalogById.get(value);
      return picked ? entryNode(picked, { detail: label, selected: true, parents: path }) : treeNode(value, [], { detail: label, selected: true });
    };
    if (entry.kind === "spell") placedSpells.add(entry.id);
    const specs = new Map(catalogChoiceSpecs(entry).map((spec) => [spec.flag, spec]));
    const selections = [...specs.values()].flatMap((spec) => {
      const value = step.features[featureChoiceKey(entry, spec)];
      return value ? [choice(value, spec.label || (spec.lore ? "Lore" : "Feature choice"))] : [];
    });
    const manual = step.extraGrants.filter((row) => row.source === entry.id && row.value);
    for (const { kind, value } of manual) {
      selections.push(choice(value, { training: "Granted training", increase: "Granted skill increase", feat: "Granted feat" }[kind]));
    }
    const dedication = training.get(`${entry.id}@${level}`);
    if (dedication) {
      const picked = dedication.choices.map(({ chosen }) => chosen)
        .filter((name) => !manual.some(({ kind, value }) => kind === "training" && value === name));
      selections.push(...leaves(picked, "Dedication skill choice"), ...leaves(dedication.granted, "Dedication training", false));
    }
    if (isSummonerDedication(entry)) selections.push(...leaves([plan.get("archetype:summoner")?.source.state.eidolon], "Eidolon"));
    if (starting && entry.name === "Bloodline: Draconic") {
      const tradition = draconicTradition(c);
      selections.push(...leaves([tradition && tradition[0].toUpperCase() + tradition.slice(1)], "Exemplar tradition"),
        ...leaves([spellcastingState(c, "class:sorcerer").exemplar], "Dragon exemplar"));
    }
    return treeNode(entry.name, [
      ...children, ...selections, ...grants.map((grant) => entryNode(grant, { detail: "Granted", parents: path })),
    ], { detail, selected });
  }

  const ancestryFeats = [];
  const classFeats = [];
  for (const { id, kind, label } of featSlots(c, level)) {
    const picked = step.slots[id];
    if (!picked) continue;
    const entry = catalogById.get(picked);
    const node = treeNode(label, [entry ? entryNode(entry, { selected: true }) : treeNode("Unavailable entry", [], { selected: true })]);
    if (kind === "ancestry") ancestryFeats.push(node);
    else if (kind === "archetype" || isArchetypeFeat(entry)) add("Archetypes", node);
    else if (kind === "class") classFeats.push(node);
    else add("Feats", node);
  }

  function foundation(type, entry, name, children, grants = grantEntries(entry)) {
    const selected = starting && Boolean(name);
    if (!selected && !children.length && !grants.length) return;
    add(type, entry ? entryNode(entry, { detail: type, selected, children, grants })
      : treeNode(name || type, children, { detail: type, selected }));
  }
  const ancestry = ancestryEntry(c);
  const classRule = classEntry(c);
  if (starting) {
    const heritage = heritageEntry(c);
    if (heritage) ancestryFeats.unshift(entryNode(heritage, { detail: "Heritage", selected: true }));
    else ancestryFeats.unshift(...leaves([c.heritage], "Heritage"));
    ancestryFeats.push(...boosts("Ancestry boosts", c.ancestryBoosts));
    classFeats.push(...boosts("Key attribute", [c.className && c.classKey], characterClass(c).keys.length > 1), ...leaves([c.classSkill], "Class skill"));
    foundation("Background", backgroundEntry(c), displayChoice(c.background, c.customBackground), boosts("Background boosts", c.backgroundBoosts));
    const { chosen, granted } = startingSkillChoices(c);
    add("Skills", ...leaves(chosen, "Starting training"), ...leaves([...granted], "Granted training", false));
    add("Languages", ...leaves(languages.automatic.map(languageLabel), "Ancestry language", false));
  }
  foundation("Ancestry", ancestry, displayChoice(c.ancestry, c.customAncestry), ancestryFeats, starting ? grantEntries(ancestry) : []);
  foundation("Class", classRule, displayChoice(c.className, c.customClass), classFeats, grantEntries(classRule, level, true));
  add("Attributes", ...boosts(starting ? "Free boosts" : "Attribute boosts", starting ? c.freeBoosts : c.milestoneBoosts[level] ?? []),
    ...boosts("Eidolon boosts", c.eidolonBoosts[level] ?? []));
  if (step.skills.some(Boolean)) {
    const context = requirementContext({ ...c, level, foundry: null });
    for (const name of step.skills.filter(Boolean)) {
      const rank = RANKS[context.skill(name)];
      const detail = rank && rank !== RANKS[0] ? `Skill increase · ${rank}` : "Skill increase";
      add("Skills", treeNode(name, [], { detail, selected: true }));
    }
  }
  add("Skills", ...leaves(step.bonusSkills, "Training from Intelligence"));
  add("Languages", ...leaves(languages.rows.get(level).chosen.map(languageLabel)));

  const spellIds = new Set();
  for (const { source, learned } of plan.values()) {
    const nodes = [];
    for (const spell of learned) {
      spellIds.add(spell.id);
      if (source.id === "special:first-world-magic" || spell.automatic && placedSpells.has(spell.id)) continue;
      const rank = source.kind === "focus" ? "Focus spell" : spell.rank ? `Rank ${spell.rank}` : "Cantrip";
      const status = spell.offList && source.id === "class:sorcerer" ? "Bloodline gift" : spell.automatic && !spell.planned ? "Granted" : "";
      const detail = [rank, status, spell.removed && `Removed at level ${spell.removed}`].filter(Boolean).join(" · ");
      nodes.push(treeNode(spell.entry.name, [], { detail, selected: !status }));
    }
    for (const spell of source.state.spells) {
      if (spell.historyUnassigned) continue;
      const signature = spell.signatures?.find((row) => row.level === level);
      const entry = catalogById.get(spell.id);
      if (signature && entry) nodes.push(treeNode(entry.name, [], {
        detail: signature.value ? "Designated signature spell" : "Cleared signature spell", selected: true,
      }));
    }
    if (nodes.length) add("Spells", treeNode(source.label, nodes));
  }
  for (const id of step.extras) {
    const entry = catalogById.get(id);
    if (entry && !spellIds.has(id)) add("Other", entryNode(entry, { selected: true }));
  }
  return groups;
}

function buildTree(c) {
  const plan = { ...c, level: 20 };
  const training = multiclassSkillPlan(plan, activeAbilities(plan));
  const languages = languagePlan(c);
  const levels = Array.from({ length: 20 }, (_, i) => treeLevelGroups(c, i + 1, training, languages));
  const levelNode = (nodes, level) => {
    const count = treeCount(nodes);
    const detail = `${count} selected${c.level === level ? " · Sheet level" : ""}`;
    return treeNode(`Level ${level}`, nodes, { detail, level, open: treeGroup === "level" && (level === 1 || level === c.level) });
  };
  const nodes = treeGroup === "level"
    ? levels.map((groups, i) => levelNode([...groups.values()].flat(), i + 1))
    : treeTypes.flatMap((type) => {
      const children = levels.flatMap((groups, i) => groups.get(type).length ? [levelNode(groups.get(type), i + 1)] : []);
      return children.length ? [treeNode(type, children)] : [];
    });
  const undated = Object.values(c.casting.entries).flatMap((source) => source.spells
    .filter((spell) => spell.historyUnassigned).map((spell) => catalogById.get(spell.id)?.name).filter(Boolean));
  const history = [...new Set(undated)].map((name) => treeNode(name, [], { detail: "Spell learning level" }));
  history.push(...languages.unplaced.map((key) => treeNode(languageLabel(key), [], { detail: "Language learning level" })));
  if (c.foundry) {
    const context = requirementContext({ ...c, level: c.foundry.level, foundry: null });
    for (const [name, rank] of Object.entries(c.foundry.skills)) {
      if (rank > context.skill(name)) history.push(treeNode(name, [], { detail: `${RANKS[rank]} in Forge` }));
    }
  }
  if (history.length) nodes.push(treeNode("Imported history to confirm", history));
  const group = field("Group by", select("tree.group", treeGroup, [["level", "Level"], ["type", "Feature type"]]));
  return card("Build tree", nodes.length ? treeList(nodes) : '<p class="muted">Your recorded choices will appear here.</p>', group, "build-tree");
}
