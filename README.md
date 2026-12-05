# Wayfinder

Wayfinder 2 guides you through character creation and advancement one level at a time. [Open Wayfinder 2](https://kern3lp4nik.github.io/Wayfinder/v2/) · [Source and documentation](v2/)

Wayfinder is a personal Pathfinder Second Edition character builder and level 1–20 planner with a playable sheet. Open [index.html](index.html) in a current browser. The app and its rules library run locally with no install, account, or server.

Wayfinder starts in dark mode. Use **Light mode** or **Dark mode** in the header to save your preference for this browser.

Use the **Characters** tab along the left edge to collapse or reopen the roster. Open **Stats** on the right for independently scrolling attributes, defenses, skills, spells, and other calculated stats. **Preview level** can follow Progression or show any level through 20 while you edit another level.

## Getting started

1. In **Progression → Level 1**, work through **Ancestry**, **Heritage**, **Background**, and **Class**. **Starting layout** switches between Tabs and Stacked. **Starting order** can put Class first. Class selection fills the level outline with the new class’s features, choices, and spellcasting milestones.
2. Use **Finish** for free boosts, starting skill training, and any remaining starting choices. **Class** links to the starting spell pickers. Use **Skills** to review ranks and Lore.
3. Select any level in the outline to edit its feats, skill increases, or other choices. Each level shows its automatic gains, open choices, and history to confirm. Use **Add from library** to plan equipment and other abilities.
4. Use **Sheet** to play or check totals at the selected level. The sheet tracks HP, Hero Points, XP, shield status, conditions, and Strike modifiers.
5. Open **Review** to check the build through the selected level, or choose **Audit all 20 levels** to include the full plan while keeping the sheet at its current level. Findings identify the level where a choice is missing or a rule needs attention. Printed prerequisites the app cannot evaluate appear under manual review.

Open **Build tree** to browse all 20 levels. Expand a level to follow choices from their source, such as an ancestry feat and the cantrip it grants. **Group by** switches between level and feature type. Use **Edit level** to open that level in Progression.

Search **Library** by name, trait, or source. Open an entry to read the rules and prerequisites. The **Edition** filter shows **Current**, **Legacy**, or both. Feat-slot searches show which options the recorded build qualifies for at the chosen level, which need an exception, and which have access or prerequisites to confirm. **Show feats outside this slot** includes other feat categories. Choose a blocked feat with **Choose with GM exception** and record an optional reason in **Progression**. **Review** keeps that choice’s findings visible under GM exceptions.

## Campaign rules and granted choices

Turn on **Free Archetype** in **Progression** for separate archetype class feat slots at levels 2, 4, and so on through 20. Archetype skill feats use skill feat slots and count toward the dedication lock. Turn on **Waive dedication lock for this campaign** if your GM uses that version of the rule. Turning off the variant hides its slots and retains their picks.

**Feature choices** shows supported choices from selected feats and features. Skill Training adds the chosen trained skill, Natural Ambition adds a 1st-level class feat, and Additional Lore adds a specialty that scales with level. A granted choice becomes active on the sheet at its acquisition level. Use **Other granted choices** at that level for a skill, skill increase, or additional feat supported by a rule that the app has not automated.

Choose a multiclass dedication in a regular class feat slot or a Free Archetype slot. At the level you take it, **Feature choices** and the dedication’s **skill training** section show its associated options, replacement training, and supported bonus feats. Review checks feats and granted choices at the level you recorded them. An eligible archetype feat, including an eligible archetype skill feat, can advance the dedication lock. Review keeps recorded GM exceptions visible. Check situational prerequisites, apparition attunement and Lore, non-dragon eidolon training, and formula or innovation details by hand when those choices apply.

The browser saves the roster and roadmap automatically. **Export** saves a character and its entire plan as Wayfinder JSON. **Import** opens a Wayfinder backup or a Foundry PF2e character actor JSON as a new roster entry. Use the same browser, profile, and file location to reopen your roster. Private browsing and some browser settings can prevent local saves. Existing Wayfinder character files open with an empty roadmap if they predate the planner.

The top of each level in **Progression** summarizes outstanding choices and imported history to confirm. The level’s checklist shows automatic gains alongside build choices and spellcasting changes. **Review** checks spell choices when they become available and when a gap opens. A later spell choice fills the repertoire from its recorded level forward.

Record starting languages under **Progression → Level 1 → Ancestry → Languages**. Ancestry languages are filled in automatically. Additional choices appear at level 1 and when a later boost raises your Intelligence modifier. Imported languages with an unconfirmed learning level appear in **Progression** at level 1 and the export's level. **Sheet** lists the languages known at the selected level.

Forge import uses explicit feat slots, supported choices, attribute boosts, casting entries, and spell records. It shows current skill ranks at the export’s level. **History to confirm** flags earlier choices with matching Forge records and undocumented acquisition levels. Use **Place imported spells** to reach the **Level learned** control and **Review starting skills** to record initial skill training. **Review** highlights differences between imported and calculated spell-slot maxima. Inventory is copied as text, and supported innate cantrips have their own entry. The export is read locally.

Foundry imports open **Review Foundry import** after adding the character to the roster. It lists languages, spells, and skill ranks at the export’s level. Follow the links to record any learning or training levels you know. **Return to import review** takes you back to the same section after an edit or a refresh in the same tab. Choose **Skip for now** to close the review, or clear **Open this review after Foundry imports** to skip it automatically in this browser. Reopen the import review from **Progression**, **Spells**, **Skills**, or **Review**.

**Suggested placements** compares unplaced imported languages, supported spells, skill ranks, and catalog feats with open choices up to the export level. Each suggestion shows the proposed level and any other eligible levels. Choose **Lowest level first** or **Highest level first**, then use **Rematch remaining** to refresh the open proposals. **Accept** records one placement. **Discard** hides the suggestion and keeps the original imported data available for manual review.

## Spellcasting

Open **Spells** at the level you want to plan. Wayfinder calculates the base spell slots for Bard, Cleric, Druid, Witch, Wizard, Sorcerer, Oracle, Psychic, Animist, and the bundled Secrets of Magic Magus and Summoner. It creates separate entries for spellcasting archetypes, Wizard curriculum, Cleric divine font, Magus studious spells, and Animist apparitions. Select the associated feature in the roadmap first, then choose the tradition or font if the build leaves it open.

The selected level’s **spellcasting checklist** in **Progression** and **Spells** shows slot gains and losses, spell grants, and outstanding repertoire, spellbook, and signature spell choices for supported progressions. **Review** links to the spells that still need to be recorded.

For the Draconic bloodline, record the dragon exemplar and its tradition in **Progression → Level 1**. The tradition determines a trained skill and some of the bloodline's gifts. At level 1, Shield counts toward the Sorcerer's five repertoire cantrips and Fear counts toward the three rank 1 repertoire spells. The cantrip picker for First World Magic is beside the ancestry feat in Progression and adds a separate innate spell.

Record the eidolon type and tradition beside **Summoner Dedication** at the level you took it in **Progression**. Wayfinder uses Arcane for the bundled Secrets of Magic Cunning Dragon and Marauding Dragon eidolons. Basic Summoner Spellcasting unlocks that archetype's separate repertoire and slots.

Summoner Dedication defaults to the [current Impossible Magic version](https://2e.aonprd.com/Archetypes.aspx?ID=389) for new picks. Its Basic Summoner Spellcasting starts at level 4 and uses regular archetype slots. The [Secrets of Magic Legacy edition](https://2e.aonprd.com/Archetypes.aspx?ID=96&NoRedirect=1) starts at level 6 and uses bounded slots. The **Edition** filter shows either version. Imported feats use their recorded edition. At the dedication’s level, **Switch to Current** or **Switch to Legacy** updates matching Summoner feats and retains their recorded choices. Review flags remaining edition conflicts.

Both versions grant Manifest Eidolon, bar tandem actions, and give separate eidolon boosts at levels 5, 10, 15, and 20. The Legacy dragon grants Arcana and Intimidation. The [Remaster dragon](https://2e.aonprd.com/Eidolons.aspx?ID=21) grants Intimidation and the skill matching the recorded tradition. Record any replacements under **Summoner Dedication skill training**. Existing replacements linked under **Other granted choices** still count. **Review** flags missing replacements and the mounted movement interaction between Steed Form and the dedication.

Foundry PF2e publishes the two Summoner editions under the same compendium IDs. Forge transfer checks the edition of each installed Summoner archetype feat before creating the actor. A world with a conflicting edition must load matching compendium data to transfer that plan.

- **Prepared** entries let you prepare a spell in each available slot, including a higher-rank slot. Casting marks that slot expended. Cantrips are prepared separately and stay available.
- **Spontaneous** entries track the repertoire, learned rank, and shared pool of slots per rank. Make a spell a signature to cast other ranks when your source permits it. **Flexible prepared** entries track a daily collection and shared slots.
- **Focus** uses one pool, with separate spend, Refocus, and reset controls. Cantrips and focus spells display their automatic heightened rank. A manual maximum can represent a special pool. Rituals have their own list.

**Reset daily resources** restores slots and Focus Points at the selected level and retains prepared spells. Known spells and signatures take effect at the levels where you add them. Other levels preserve their own preparation and spending records. **Entry settings** supports slot and proficiency overrides and custom entries for spells gained outside the recognized progression. Use the library's GM exception option for spells outside the entry's normal list.

Open a spell in **Spells** and use **Replace spell** to choose a new one at the selected level. A spontaneous repertoire replacement keeps the same learned rank. **Remove from level** ends the spell’s availability from that level forward. Return to that level to find **Choose replacement** and **Restore spell** under **Removed at level**. Earlier levels retain the original spell.

Sources include [Player Core spellcasting archetypes](https://2e.aonprd.com/Rules.aspx?ID=2132), [the Remaster focus rules](https://paizo.com/blog/player-core-preview-spells-and-spellcasting-remastered), [Wizard curriculum](https://2e.aonprd.com/Classes.aspx?ID=39), and the bundled [Magus](https://2e.aonprd.com/Classes.aspx?ID=17&NoRedirect=1) and [Summoner](https://2e.aonprd.com/Classes.aspx?ID=18&NoRedirect=1) editions. Some spell grants from patrons, bloodlines, deities, and apparitions still need to be recorded manually. Innate uses and item spellcasting remain manual.

## Using the plan in Forge

In **Progression → Sheet and transfer → Transfer to Forge**, select the level you want to play and copy the generated macro. In your Forge PF2e world, create a Foundry **Script** macro, paste it, and run it with permission to create actors. It resolves the plan’s compendium items before creating a new actor. It transfers the selected level’s attributes, intended skill ranks, granted choices, feats, and planned gear and spells. If the world has Free Archetype enabled, its feats go into those slots. If a required compendium entry is unavailable, the macro reports it before creating an actor.

The macro uses the selected level's casting entries, traditions, slots, learned ranks, signature spells, prepared spells, remaining slots, and Focus Points. Set those in **Spells** before copying the macro. **Copy Foundry notes** still creates journal-ready text, and **Copy Foundry link** copies a single compendium reference. Wayfinder JSON is for Wayfinder backups.

## Rules coverage and source

The offline catalog includes player-facing ancestries, heritages, backgrounds, classes, features, feats, actions, spells, equipment, deities, effects, and familiar abilities from a pinned [Foundry PF2e source revision](https://github.com/foundryvtt/pf2e/tree/4cbdaa37d6c33e9519561bae2c59a23e0288cbce). The Remaster Summoner archetype records use the [Foundry PF2e 8.7.2 compendium](https://github.com/foundryvtt/pf2e/tree/42040d8b7850e7a99389887e2e0d8ae166b08815/packs/pf2e/feats/archetype/summoner). Each entry identifies its publication and links back to the source. The upstream [ORC attribution](ORCLicense.md) and [Open Game License](OpenGameLicense.md) accompany the local data.

The planner applies class advancement schedules, structured grants and proficiency increases, standard milestone boosts, skill rank caps, and supported choices and passive modifiers. Unsupported campaign variants, complex conditional effects, and some subclass choices still use manual planning and sheet adjustments. The **Custom** build options support choices outside the catalog. Actor transfer uses catalog ancestry, background, and class items.

To rebuild the local catalog, pass the matching GitHub source ZIP and its commit SHA to [Import-Catalog.ps1](Import-Catalog.ps1) from PowerShell 7. The importer reads the included JSON and notices without running source code from the archive.
