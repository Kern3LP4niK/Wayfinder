"use strict";

// Foundry PF2e 8.7.2 updates these feats in place. Keep separate planner IDs
// so saved Secrets of Magic plans still resolve to their original rules.
const summonerRemasterRevision = "42040d8b7850e7a99389887e2e0d8ae166b08815";
const summonerRemasterUpdates = {
  eCzIiTjI4mQFYe9D: {
    path: "packs/feats/class/summoner/level-2/steed-form.json",
    description: "You keep your full actions when riding your eidolon, which must be at least one size category larger than you. While you are mounted, your eidolon's move actions gain the tandem trait. Other riders get no benefit from the feat.",
  },
  SwzPqEsLzZpNufvm: {
    description: "Choose an eidolon and gain Manifest Eidolon. The dedication bars tandem actions and lets only one of you perform an exploration activity at a time. Your eidolon is trained in unarmed attacks and unarmored defense and shares your Perception, saving throw, and skill proficiencies. You gain the eidolon's listed skill trainings, choosing an untrained skill in place of each duplicate. Start its higher Strength or Dexterity at +3 and the other at +2. At level 5, restore the higher modifier to +4 before choosing the four eidolon boosts. Choose four more at levels 10, 15, and 20.",
  },
  YY7wmYQ9ccAO8fut: {
    level: 4,
    description: "Gain the basic spellcasting benefits, a separate repertoire, and two cantrips. The eidolon's tradition determines the tradition of the spells, and Charisma is your spellcasting attribute. Add one spell of the new rank each time a spell slot of that rank becomes available.",
  },
  TC6zELq2BOqVfgMh: {},
  FWQSyjjYg8h0KpHq: {
    description: "Your eidolon gains the initial ability listed for their type.",
  },
  lqs4MIlO1N1YglOi: { prerequisites: ["Basic Synergy"] },
  pKttKO84dxzRLBIC: {
    description: "Your eidolon becomes an expert in unarmed attacks. They also gain expert unarmored defense and weapon specialization if you have the corresponding benefits.",
  },
  s6y6JzPW2K8k4m8k: { description: "Gain the expert spellcasting benefits." },
  kPsJIz19viZy8YjO: {
    name: "Master Summoner Spellcasting",
    path: "packs/feats/archetype/summoner/master-summoner-spellcasting.json",
    description: "Gain the master spellcasting benefits.",
  },
};

function remasteredSummonerFeats(items) {
  return items.flatMap((entry) => {
    const id = entry.id.split("/")[1];
    const summonerFeat = entry.path?.startsWith("packs/feats/archetype/summoner/")
      || entry.path?.startsWith("packs/feats/class/summoner/");
    if (!summonerFeat || !Object.hasOwn(summonerRemasterUpdates, id)) return [];
    return [{
      ...entry, ...summonerRemasterUpdates[id], id: `${entry.id}-remaster`, compendiumId: id,
      source: "Pathfinder Impossible Magic", license: "ORC", remaster: true, sourceRevision: summonerRemasterRevision,
    }];
  });
}
