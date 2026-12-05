# Wayfinder 2

Create and plan a Pathfinder Second Edition character in your browser. Use the hosted app or open the local HTML file. Drafts save in that browser at the address where you created them. [Open Wayfinder 2](https://kern3lp4nik.github.io/Wayfinder/v2/) · [Local HTML](index.html)

Use **New character** to start another build and the **Characters** menu to switch between them. Each character saves its own choices, current planner step, and pinned reference level.

Choose an ancestry, a compatible heritage, a background, and a class. Each step shows what the choice gives you. **Review** collects the four selections and an optional name. You can revisit earlier choices. Changing ancestry clears a heritage that no longer applies and keeps a compatible versatile heritage.

Select **Build level 1** to start the guided planner. The overview shows automatic gains and open choices. Each level offers the steps it needs for features, boosts, skills, languages, feats, and spells. You can preview any level through 20 and return to earlier choices. **Edit foundation** brings you back to your starting selections.

The left-hand **Build reference** lists selections by type and then by level. Its **Reference through level** selector follows the planner by default. Choose a specific level to pin the reference and stats there while you continue editing. Scroll inside the reference to browse longer builds.

At level 2, use **Browse dedications** in a class feat slot, or enable **Free Archetype** to get a separate archetype slot at each even level. The **Archetypes** panel and **Campaign rules** include the option to waive the dedication lock. When a feat picker flags a prerequisite, you can record a GM exception and an optional note.

Skill training lists keep unavailable skills visible so the choices stay in the same order as you edit. **Review** checks your choices through the preview level or across all 20 levels. **Build tree** groups choices by level or feature type and can expand or collapse all branches.

**Spells** shows slot capacity and the choices you need to record as you level. Use the star beside a repertoire spell to select or clear its signature designation at the preview level. A filled star without a button indicates a signature granted automatically.

Select **Import** to open a Wayfinder export or a Foundry PF2e actor JSON in its own draft. The import review surfaces uncertain learning levels and lets you accept or discard proposed placements. **Export** saves the selected character and its roadmap as a Wayfinder JSON file. **Foundry transfer** generates a Script macro for the preview level. Run it in a compatible Pathfinder 2e world when you are ready to create the actor.

Wayfinder2 uses the same rules coverage as the original engine. Review flags printed requirements and interactions that still need a manual check.

## Rules data

The foundation catalog uses the four relevant categories from the original Wayfinder catalog. The underlying [Foundry PF2e data](https://github.com/foundryvtt/pf2e/tree/4cbdaa37d6c33e9519561bae2c59a23e0288cbce) is pinned to revision `4cbdaa37d6c33e9519561bae2c59a23e0288cbce`. See the [ORC attribution](ORCLicense.md) and [Open Game License](OpenGameLicense.md).

To refresh the bundled rules and foundation catalog, run these commands in PowerShell 7 from the `v2` folder.

```powershell
./Import-Foundation.ps1 -CatalogPath ../catalog-data.js
./Import-Engine.ps1 -Wayfinder ..
```

## Artwork

[Mountain pass backdrop](assets/mountain-pass.png) was generated with the built-in ImageGen tool.

> Original landscape painting for a Pathfinder character creator. A solitary cloaked traveler stands on the left beside a lantern on a wet stone path, facing a distant mountain pass at blue hour. Layered mist, dark evergreen silhouettes, subdued indigo and plum, warm amber lantern light, realistic painterly fantasy, no text or logos. Portrait composition for a narrow left sidebar.
