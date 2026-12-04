"use strict";

// Archives of Nethys eidolon IDs, traditions and skills. Elemental has the
// same entry in both editions. Legacy Dragon uses two named attribute arrays.
const eidolonRulesUrl = "https://2e.aonprd.com/Eidolons.aspx";
const eidolonTypes = [
  { name: "Aberrant", current: 14, tradition: "occult", skills: ["Athletics", "Occultism"] },
  { name: "Angel", current: 15, legacy: 1, tradition: "divine", skills: ["Diplomacy", "Religion"] },
  { name: "Anger Phantom", current: 16, legacy: 2, tradition: "occult", skills: ["Intimidation", "Occultism"] },
  { name: "Beast", current: 17, legacy: 3, tradition: "primal", skills: ["Intimidation", "Nature"] },
  { name: "Construct", current: 18, legacy: 4, tradition: "arcane", skills: ["Arcana", "Crafting"] },
  { name: "Demon", current: 19, legacy: 5, tradition: "divine", skills: ["Intimidation", "Religion"] },
  { name: "Devotion Phantom", current: 20, legacy: 6, tradition: "occult", skills: ["Medicine", "Occultism"] },
  { name: "Dragon", current: 21, dragon: true, skills: ["Intimidation"] },
  { name: "Cunning Dragon", legacy: 7, dragon: true, attribute: "dex", tradition: "arcane", skills: ["Arcana", "Intimidation"] },
  { name: "Marauding Dragon", legacy: 7, dragon: true, attribute: "str", tradition: "arcane", skills: ["Arcana", "Intimidation"] },
  { name: "Elemental", current: 12, legacy: 12, tradition: "primal", skills: ["Nature", "Survival"] },
  { name: "Fey", current: 22, legacy: 8, tradition: "primal", skills: ["Deception", "Nature"] },
  { name: "Ooze", current: 23, tradition: "arcane", skills: ["Arcana", "Athletics"] },
  { name: "Plant", current: 24, legacy: 9, tradition: "primal", skills: ["Nature", "Survival"] },
  { name: "Psychopomp", current: 25, legacy: 10, tradition: "divine", skills: ["Intimidation", "Religion"] },
  { name: "Swarm", current: 13, tradition: "primal", skills: ["Nature", "Survival"] },
  { name: "Undead", current: 26, legacy: 11, tradition: "divine", skills: ["Intimidation", "Religion"] },
];

function summonerEidolon(c, entry) {
  if (!isSummonerDedication(entry)) return null;
  const state = spellcastingState(c, "archetype:summoner");
  const name = state.eidolon.trim().replace(/\s+eidolon$/i, "").toLowerCase();
  const saved = eidolonTypes.find((type) => type.name.toLowerCase() === name);
  const edition = entry.remaster ? "current" : "legacy";
  let type = saved?.[edition] ? saved : null;
  // Older plans could keep the legacy array's name while using Current rules.
  if (entry.remaster && saved?.attribute) type = eidolonTypes.find(({ name }) => name === "Dragon");
  if (!type) return null;
  const tradition = type.tradition ?? state.tradition;
  const skills = type.tradition || !traditionSkill[tradition] ? type.skills : [traditionSkill[tradition], ...type.skills];
  return {
    ...type, attribute: saved.attribute, tradition, skills, traditionFixed: Boolean(type.tradition),
    url: `${eidolonRulesUrl}?ID=${type[edition]}${entry.remaster ? "" : "&NoRedirect=1"}`,
  };
}
