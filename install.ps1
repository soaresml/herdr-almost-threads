# Installs the threads layout into Herdr App (~/.config/herdr-app, or $env:HERDR_APP_HOME).
#   .\install.ps1          sync the shared model into each mod, then copy everything
#   .\install.ps1 -Sync    only sync (for committing): threads/shared/*.js into the mods, the icons
#                          into the mods also shared on their own, and those mods into their
#                          folders at the repo's top (threads-files/, threads-new/, herdr-claude-bot/)
param([switch]$Sync)
$ErrorActionPreference = 'Stop'
$repo = Join-Path $PSScriptRoot 'threads'
$home_ = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $HOME '.config\herdr-app' }

# One model, copied beside each mod that uses it (Herdr mods can't import across folders).
$users = 'threads-sidebar', 'threads-header', 'threads-details', 'threads-panel', 'threads-agents', 'threads-new', 'threads-menu', 'threads-files', 'threads-mentions', 'threads-goto', 'threads-peek', 'threads-update', 'threads-strays'
$shared = Get-ChildItem (Join-Path $repo 'shared') -Filter *.js
foreach ($m in $users) { foreach ($f in $shared) { Copy-Item -Force $f.FullName (Join-Path $repo "mods\$m\$($f.Name)") } }

# Mods also shared on their own, for any layout: each carries a copy of threads-sidebar's icons
# (the source), and the repo's top folder of the same name holds a copy of the mod.
$solo = 'threads-files', 'threads-new', 'herdr-claude-bot'
foreach ($m in $solo) {
  $icons = Join-Path $repo "mods\$m\icons"
  if (Test-Path $icons) { Remove-Item -Recurse -Force $icons }
  Copy-Item -Recurse (Join-Path $repo 'mods\threads-sidebar\icons') $icons
  $out = Join-Path $PSScriptRoot "$m\mods\$m"
  if (Test-Path $out) { Remove-Item -Recurse -Force $out }
  New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
  Copy-Item -Recurse (Join-Path $repo "mods\$m") $out
}
if ($Sync) { Write-Host 'Synced' $shared.Count 'shared files into' $users.Count 'mods, and' $solo.Count 'mods into their own folders.'; return }

if (-not (Test-Path $home_)) { throw "Herdr App home not found: $home_ (start Herdr once first)" }
foreach ($d in 'mods', 'layouts', 'themes') { New-Item -ItemType Directory -Force (Join-Path $home_ $d) | Out-Null }

Get-ChildItem (Join-Path $repo 'mods') -Directory | ForEach-Object {
  $dest = Join-Path $home_ "mods\$($_.Name)"
  New-Item -ItemType Directory -Force $dest | Out-Null
  Copy-Item -Recurse -Force (Join-Path $_.FullName '*') $dest
}
Copy-Item -Force (Join-Path $repo 'themes\threads.json') (Join-Path $home_ 'themes\threads.json')
Copy-Item -Force (Join-Path $repo 'layouts\threads.svg') (Join-Path $home_ 'layouts\threads.svg')
# The installed layout file also changes at run time (the panel's watch tab): never copy it back here.
Copy-Item -Force (Join-Path $repo 'layouts\threads.json') (Join-Path $home_ 'layouts\threads.json')

# Mods this layout no longer has (threads-preview became part of threads-files; threads-herdr-bot
# became herdr-claude-bot).
foreach ($old in 'threads-preview', 'threads-herdr-bot') {
  $dir = Join-Path $home_ "mods\$old"
  if (Test-Path (Join-Path $dir 'mod.json')) { Remove-Item -Recurse -Force $dir }
}

# Keys: add the "layout:threads" section once, as text, leaving the rest of keys.json as it is.
$keys = Join-Path $home_ 'keys.json'
$section = (Get-Content -Raw (Join-Path $repo 'keys.json')).Trim()
$section = $section.Substring(1, $section.Length - 2).Trim()
if (-not (Test-Path $keys)) {
  [IO.File]::WriteAllText($keys, "{`r`n  $section`r`n}`r`n", (New-Object Text.UTF8Encoding $false))
} else {
  $text = [IO.File]::ReadAllText($keys)
  if ($text -notmatch '"layout:threads"') {
    $at = $text.LastIndexOf('}')
    $text = $text.Substring(0, $at).TrimEnd() + ",`r`n  $section`r`n}`r`n"
    [IO.File]::WriteAllText($keys, $text, (New-Object Text.UTF8Encoding $false))
  } else {
    # The section is there: add only keys it doesn't have yet, keeping the person's own bindings.
    $ours = (Get-Content -Raw (Join-Path $repo 'keys.json') | ConvertFrom-Json).'layout:threads'
    $start = $text.IndexOf('{', $text.IndexOf('"layout:threads"'))
    $end = $text.IndexOf('}', $start)
    $body = $text.Substring($start + 1, $end - $start - 1)
    $add = @()
    foreach ($p in $ours.PSObject.Properties) {
      if ($body -notmatch [regex]::Escape('"' + $p.Name + '"')) { $add += "    `"$($p.Name)`": `"$($p.Value)`"" }
    }
    if ($add.Count) {
      $body = $body.TrimEnd() + ",`r`n" + ($add -join ",`r`n") + "`r`n  "
      $text = $text.Substring(0, $start + 1) + $body + $text.Substring($end)
      [IO.File]::WriteAllText($keys, $text, (New-Object Text.UTF8Encoding $false))
      Write-Host 'Added keys:' ($add.Count)
    }
  }
}
Write-Host "Installed. Switch with: herdr-app do layout.switch --name threads"
