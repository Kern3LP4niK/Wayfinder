param(
    [Parameter(Mandatory)] [string] $Archive,
    [Parameter(Mandatory)] [ValidatePattern('^[0-9a-f]{40}$')] [string] $Revision
)

$ErrorActionPreference = 'Stop'
$packKinds = @{
    actions = 'action'; 'adventure-specific-actions' = 'action'; ancestries = 'ancestry'
    ancestryfeatures = 'feature'; backgrounds = 'background'; classes = 'class'
    classfeatures = 'feature'; conditions = 'condition'; deities = 'deity'
    'boons-and-curses' = 'effect'; 'campaign-effects' = 'effect'; 'other-effects' = 'effect'
    'pathfinder-society-boons' = 'feature'; 'kingmaker-features' = 'feature'
    equipment = 'equipment'; 'equipment-effects' = 'effect'; 'familiar-abilities' = 'familiar'
    'feat-effects' = 'effect'; feats = 'feat'; heritages = 'heritage'
    'spell-effects' = 'effect'; spells = 'spell'
}
$packAliases = @{}
$rankPaths = @{
    'system.saves.fortitude.rank' = 'fort'; 'system.saves.fortitude.proficiency.rank' = 'fort'
    'system.saves.reflex.rank' = 'ref'; 'system.saves.reflex.proficiency.rank' = 'ref'
    'system.saves.will.rank' = 'will'; 'system.saves.will.proficiency.rank' = 'will'
    'system.perception.rank' = 'perception'; 'system.attributes.perception.rank' = 'perception'
    'system.proficiencies.spellcasting.rank' = 'spell'
    'system.proficiencies.defenses.unarmored.rank' = 'unarmored'; 'system.proficiencies.defenses.light.rank' = 'light'
    'system.proficiencies.defenses.medium.rank' = 'medium'; 'system.proficiencies.defenses.heavy.rank' = 'heavy'
}
$proficiencyKeys = @{
    perception = 'perception'; fortitude = 'fort'; reflex = 'ref'; will = 'will'
    'class-dc' = 'classDC'; spellcasting = 'spell'; unarmored = 'unarmored'
    light = 'light'; medium = 'medium'; heavy = 'heavy'
    'light-armor' = 'light'; 'medium-armor' = 'medium'; 'heavy-armor' = 'heavy'
    'unarmored-defense' = 'unarmored'
}

function Read-ZipEntry($Entry) {
    $reader = [IO.StreamReader]::new($Entry.Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function ConvertTo-PlainRules([string] $Html) {
    if (-not $Html) { return '' }
    $description = [regex]::Replace($Html, '(?is)<(?:script|style)\b.*?</(?:script|style)>', '')
    $description = $description -replace '(?i)<br\s*/?>|</(?:p|div|li|h[1-6]|tr|ul|ol|table)>|<hr\s*/?>', "`n"
    $description = $description -replace '(?i)<li\b[^>]*>', '• '
    $description = $description -replace '(?i)</(?:th|td)>', ' | '
    $description = $description -replace '<[^>]*>', ''
    $description = [Net.WebUtility]::HtmlDecode($description)
    $description = $description -replace '@[A-Za-z]+\[[^\]]+\]\{([^}]+)\}', '$1'
    $description = [regex]::Replace($description, '@UUID\[([^\]]+)\]', {
        param($match)
        $name = ($match.Groups[1].Value -replace '/.*$', '') -split '\.Item\.' | Select-Object -Last 1
        if ($name -match '^[A-Za-z0-9]{16}$' -or $name -match '^Compendium\.') { return 'See linked rules' }
        $name
    })
    $description = $description -replace '@(?:Damage|Check|Template|Roll)\[([^\]]+)\]', '$1'
    $description = $description -replace '\[\[/r ([^\]]+)\]\]', '$1'
    $description = $description -replace '(?m)[ \t]+$', '' -replace '\n{3,}', "`n`n"
    $description.Trim()
}

function Get-BoostGroups($Groups) {
    foreach ($slot in $Groups.Values) {
        if ($slot.value.Count) { ,@($slot.value) }
    }
}

function Resolve-CatalogId([string] $Uuid) {
    if ($Uuid -notmatch '^Compendium\.pf2e\.([^\.]+)\.Item\.(.+)$') { return }
    $pack = $Matches[1]
    if ($packAliases.ContainsKey($pack)) { $pack = $packAliases[$pack] }
    $key = "$pack/$($Matches[2])"
    if ($lookup.ContainsKey($key)) { $lookup[$key] }
}

function Get-GrantedEntries($System) {
    foreach ($item in $System.items.Values) {
        $id = Resolve-CatalogId $item.uuid
        if ($id -or $item.name) { @{ id = $id; name = $item.name; level = [Math]::Max(1, [int]$item.level) } }
    }
    foreach ($rule in $System.rules) {
        if ($rule.key -eq 'GrantItem' -and -not $rule.predicate -and -not $rule.reevaluateOnUpdate) {
            $id = Resolve-CatalogId $rule.uuid
            if ($id) { @{ id = $id; level = 1 } }
        }
    }
}

function Get-FeatureFacts($System) {
    $facts = [ordered]@{}
    $ranks = @{}
    $skills = @{}
    foreach ($key in $System.subfeatures.proficiencies.Keys) {
        $rank = $System.subfeatures.proficiencies[$key].rank
        if ($rank -in (1..4) -and $proficiencyKeys[$key]) { $ranks[$proficiencyKeys[$key]] = [int]$rank }
    }
    foreach ($rule in $System.rules) {
        if ($rule.predicate) { continue }
        if ($rule.key -eq 'ActiveEffectLike' -and $rule.mode -in @('upgrade','override') -and $rule.path -and
            $rule.value -is [ValueType] -and $rule.value -in (1..4)) {
            $mapped = $rankPaths[$rule.path]
            if ($mapped) { $ranks[$mapped] = [Math]::Max([int]$ranks[$mapped], [int]$rule.value) }
            if ($rule.path -match '^system\.skills\.([a-z]+)\.rank$') {
                $skills[$Matches[1]] = [int]$rule.value
            }
        }
        if ($rule.key -eq 'FlatModifier' -and $rule.selector -is [string] -and (!$rule.type -or $rule.type -eq 'untyped')) {
            if ($rule.selector -eq 'hp' -and $rule.value -eq '@actor.level') { $facts.hpPerLevel = 1 }
            if ($rule.selector -eq 'land-speed' -and $rule.value -is [ValueType]) { $facts.landSpeed = [int]$rule.value }
        }
    }
    if ($ranks.Count) { $facts.ranks = $ranks }
    if ($skills.Count) { $facts.skills = $skills }
    if ($System.subfeatures.keyOptions) { $facts.keys = @($System.subfeatures.keyOptions) }
    if ($facts.Count) { $facts }
}

function Get-FeatureChoices($System) {
    foreach ($rule in $System.rules) {
        if ($rule.key -ne 'ChoiceSet' -or $rule.predicate -or $rule.flag -notmatch '^[a-zA-Z0-9_-]{1,60}$') { continue }
        $flag = $rule.flag
        $selection = '{item|flags.pf2e.rulesSelections.' + $flag + '}'
        if ($rule.choices -is [System.Collections.IDictionary]) {
            if ($rule.choices.config -eq 'skills') {
                $skillRule = $System.rules | Where-Object {
                    $_.key -eq 'ActiveEffectLike' -and $_.mode -in @('upgrade','override') -and
                    $_.path -eq "system.skills.$selection.rank" -and $_.value -is [ValueType] -and $_.value -in (1..4) -and -not $_.predicate
                } | Select-Object -First 1
                if ($skillRule) {
                    @{ flag = $flag; skillRank = [int]$skillRule.value; newSkill = 'skill:{choice|value}:rank:0' -in $rule.choices.predicate }
                    continue
                }
            }
            $tags = @($rule.choices.filter | Where-Object { $_ -is [string] -and $_ -like 'item:tag:*' } |
                ForEach-Object { $_.Substring(9) })
            if ($tags.Count) { @{ flag = $flag; tags = $tags }; continue }
            $grant = $System.rules | Where-Object { $_.key -eq 'GrantItem' -and $_.uuid -eq $selection -and -not $_.predicate }
            $category = $rule.choices.filter | Where-Object { $_ -is [string] -and $_ -match '^item:category:(class|general|skill|ancestry)$' } |
                Select-Object -First 1
            $level = $rule.choices.filter | Where-Object { $_ -is [string] -and $_ -match '^item:level:[0-9]+$' } | Select-Object -First 1
            if ($grant -and $category -and $level) {
                @{
                    flag = $flag; featCategory = $category.Split(':')[-1]; maxLevel = [int]$level.Split(':')[-1]
                    ownClass = 'item:trait:{actor|system.details.class.trait}' -in $rule.choices.filter
                }
            }
        } elseif ($rule.choices -is [array]) {
            $ids = @($rule.choices | ForEach-Object { Resolve-CatalogId $(if ($_ -is [string]) { $_ } else { $_.value }) })
            if ($ids.Count) { @{ flag = $flag; ids = $ids } }
            $candidateSkills = @($rule.choices | ForEach-Object {
                if ($_.value -match '^system\.skills\.([a-z]+)\.rank$') { $Matches[1] }
            })
            if ($candidateSkills.Count -and $candidateSkills.Count -eq $rule.choices.Count) {
                $skillRule = $System.rules | Where-Object {
                    $_.key -eq 'ActiveEffectLike' -and $_.mode -in @('upgrade','override') -and $_.path -eq $selection -and
                    $_.value -is [ValueType] -and $_.value -in (1..4) -and -not $_.predicate
                } | Select-Object -First 1
                if ($skillRule) {
                    @{ flag = $flag; skills = $candidateSkills; skillRank = [int]$skillRule.value; skillPath = $true }
                }
            }
        }
    }
}

function Get-ClassProfile($System, $Grants, [string] $ClassName) {
    $ranks = @{
        perception = @(0, [int]$System.perception)
        fort = @(0, [int]$System.savingThrows.fortitude)
        ref = @(0, [int]$System.savingThrows.reflex)
        will = @(0, [int]$System.savingThrows.will)
        classDC = @(0, 1)
        spell = @(0, [int]$System.spellcasting)
        unarmored = @(0, [int]$System.defenses.unarmored)
        light = @(0, [int]$System.defenses.light)
        medium = @(0, [int]$System.defenses.medium)
        heavy = @(0, [int]$System.defenses.heavy)
    }
    foreach ($stat in @($ranks.Keys)) {
        $initial = $ranks[$stat][1]
        $ranks[$stat] = if ($initial) { @(1, $initial) } else { @() }
    }
    foreach ($grant in $Grants | Sort-Object { $_.level }) {
        if (-not $grant.id -or -not $rawById.ContainsKey($grant.id)) { continue }
        $feature = $rawById[$grant.id].system
        foreach ($stat in $feature.subfeatures.proficiencies.Keys) {
            $data = $feature.subfeatures.proficiencies[$stat]
            $mapped = $proficiencyKeys[$stat]
            if (-not $mapped -and $stat -eq ($ClassName.ToLowerInvariant() -replace ' ', '-')) { $mapped = 'classDC' }
            if ($mapped -and $data.rank -in (1..4)) { $ranks[$mapped] += @($grant.level, [int]$data.rank) }
        }
        foreach ($rule in $feature.rules) {
            if ($rule.key -ne 'ActiveEffectLike' -or $rule.predicate -or $rule.mode -notin @('upgrade','override')) { continue }
            if ($rule.value -isnot [ValueType] -or $rule.value -notin (1..4) -or -not $rule.path) { continue }
            $mapped = $rankPaths[$rule.path]
            if ($mapped) { $ranks[$mapped] += @($grant.level, [int]$rule.value) }
        }
    }
    @{
        hp = [int]$System.hp; keys = @($System.keyAbility.value); ranks = $ranks
        skills = @($System.trainedSkills.value); extraSkills = [int]$System.trainedSkills.additional
        schedule = @{
            ancestry = @($System.ancestryFeatLevels.value); class = @($System.classFeatLevels.value)
            general = @($System.generalFeatLevels.value); skill = @($System.skillFeatLevels.value)
            increases = @($System.skillIncreaseLevels.value)
        }
    }
}

$zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Archive).Path)
$lookup = @{}
$rawById = @{}
$sourceRoot = "pf2e-$Revision/"
$target = Join-Path $PSScriptRoot 'catalog-data.js'
$temporary = "$target.importing"
try {
    $manifestFile = $zip.GetEntry("${sourceRoot}static/system.json")
    if (-not $manifestFile) { throw 'The archive is missing the Foundry system manifest.' }
    $manifest = Read-ZipEntry $manifestFile | ConvertFrom-Json -AsHashtable
    $compendiumIds = [ordered]@{}
    foreach ($pack in $manifest.packs) {
        $folder = $pack.path -replace '^packs/', ''
        if ($packKinds.ContainsKey($folder)) {
            $compendiumIds[$folder] = $pack.name
            $packAliases[$pack.name] = $folder
        }
    }
    foreach ($file in $zip.Entries) {
        if (-not $file.FullName.StartsWith($sourceRoot) -or $file.Name -notlike '*.json') { continue }
        $path = $file.FullName.Substring($sourceRoot.Length)
        if ($path -notmatch '^packs/([^/]+)/') { continue }
        $pack = $Matches[1]
        if (-not $packKinds.ContainsKey($pack)) { continue }
        $document = Read-ZipEntry $file | ConvertFrom-Json -AsHashtable -Depth 100
        if (-not $document.name -or $document._id -notmatch '^[A-Za-z0-9]{16}$' -or -not $document.system) { continue }
        $id = "$pack/$($document._id)"
        if ($rawById.ContainsKey($id)) { throw "Duplicate catalog ID $id" }
        $rawById[$id] = @{ system = $document.system; name = $document.name; type = $document.type; pack = $pack; path = $path }
        $lookup[$id] = $id
        $lookup["$pack/$($document.name)"] = $id
    }
    if (-not $rawById.Count) { throw 'No catalog entries found for the given archive revision.' }
    $writer = [IO.StreamWriter]::new($temporary, $false, [Text.UTF8Encoding]::new($false))
    try {
        $writer.WriteLine('// Generated from the Foundry PF2e packs by Import-Catalog.ps1.')
        $compendiums = $compendiumIds | ConvertTo-Json -Compress
        $writer.WriteLine("globalThis.WAYFINDER_CATALOG = {""revision"":""$Revision"",""compendiums"":$compendiums,""items"":[")
        $separator = ''
        foreach ($id in ($rawById.Keys | Sort-Object { $rawById[$_].name }, { $_ })) {
            $raw = $rawById[$id]
            $s = $raw.system
            $publication = $s.publication
            $record = [ordered]@{
                id = $id; name = $raw.name; kind = $packKinds[$raw.pack]; path = $raw.path
                source = $publication.title; license = $publication.license; remaster = $publication.remaster -eq $true
                traits = @($s.traits.value | Where-Object { $_ }); rarity = $s.traits.rarity
            }
            if ($s.level.value -is [ValueType]) { $record.level = [int]$s.level.value }
            if ($s.category -is [string] -and $s.category) { $record.category = $s.category }
            if ($s.traits.otherTags) { $record.tags = @($s.traits.otherTags) }
            if ($s.prerequisites.value) { $record.prerequisites = @($s.prerequisites.value | ForEach-Object value) }
            if ($s.actionType.value -and $s.actionType.value -ne 'passive') {
                $record.action = if ($s.actions.value) { "$($s.actions.value) actions" -replace '^1 actions$', '1 action' } else { $s.actionType.value }
            }
            if ($s.description.value) { $record.description = ConvertTo-PlainRules $s.description.value }
            if ($record.kind -eq 'deity' -and $s.skill) { $record.divineSkills = @($s.skill | Where-Object { $_ -is [string] }) }
            if ($record.kind -in @('class','ancestry','background','heritage','feature','feat')) {
                $grants = @(Get-GrantedEntries $s)
                if ($grants.Count) { $record.grants = $grants }
                if ($record.kind -in @('ancestry','heritage','feature','feat')) {
                    $choices = @(Get-FeatureChoices $s)
                    $facts = Get-FeatureFacts $s
                    if ($choices.Count) { $record.choices = $choices }
                    if ($facts) { $record.facts = $facts }
                }
                switch ($record.kind) {
                    'class' { $record.profile = Get-ClassProfile $s $grants $raw.name }
                    'ancestry' { $record.profile = @{
                        hp = [int]$s.hp; speed = [int]$s.speed; groups = @(Get-BoostGroups $s.boosts)
                        flaws = @($s.flaws.Values | ForEach-Object value | Where-Object { $_ }); vision = $s.vision
                        languages = @($s.languages.value | Where-Object { $_ }); size = $s.size
                        additionalLanguages = @{ extra = [int]$s.additionalLanguages.count; choices = @($s.additionalLanguages.value | Where-Object { $_ }) }
                    } }
                    'background' { $record.profile = @{
                        groups = @(Get-BoostGroups $s.boosts); skills = @($s.trainedSkills.value | Where-Object { $_ })
                        lore = @($s.trainedSkills.lore | Where-Object { $_ })
                    } }
                    'heritage' { if ($s.ancestry.slug) { $record.ancestry = $s.ancestry.slug } }
                }
            }
            if ($record.kind -eq 'spell') {
                $record.traditions = @($s.traits.traditions | Where-Object { $_ })
                if ($s.ritual) { $record.category = 'ritual' }
                $save = $s.defense.save
                $damage = @($s.damage.Values | Where-Object { $_.formula } | ForEach-Object { "$($_.formula) $($_.type)" })
                $record.details = [ordered]@{
                    Cast = $s.time.value; Range = $s.range.value; Targets = $s.target.value; Duration = $s.duration.value
                    Save = if ($save.statistic) { (("basic " * [int]($save.basic -eq $true)) + $save.statistic) }
                    Damage = $damage -join ' + '
                }
            }
            if ($record.kind -eq 'equipment') {
                $record.details = [ordered]@{ Type = $raw.type; Bulk = $s.bulk.value; Price = ($s.price.value.Keys | ForEach-Object { "$($s.price.value[$_]) $_" }) -join ' ' }
            }
            $writer.Write($separator)
            $writer.Write(($record | ConvertTo-Json -Compress -Depth 15))
            $separator = ",`n"
        }
        $writer.WriteLine("`n]};")
    } finally { $writer.Dispose() }
    [IO.File]::Move($temporary, $target, $true)
    foreach ($name in 'ORCLicense.md', 'OpenGameLicense.md') {
        $entry = $zip.GetEntry("${sourceRoot}static/licenses/$name")
        if ($entry) { [IO.File]::WriteAllText((Join-Path $PSScriptRoot $name), (Read-ZipEntry $entry)) }
    }
    Write-Output "Imported $($rawById.Count) character-options and reference entries from $Revision."
} finally { $zip.Dispose() }
