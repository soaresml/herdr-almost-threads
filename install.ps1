# Installs the threads layout into Herdr App (~/.config/herdr-app, or $env:HERDR_APP_HOME).
#   .\install.ps1          sync the shared model into each mod, then copy everything
#   .\install.ps1 -Sync    only sync (for committing): threads/shared/*.js into the mods, the icons
#                          into the mods also shared on their own, and those mods into their
#                          folders at the repo's top (terminal-chat/, herdr-claude-bot/, threads-files/, threads-new/)
param([switch]$Sync)
$ErrorActionPreference = 'Stop'
$repo = Join-Path $PSScriptRoot 'threads'
$home_ = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $HOME '.config\herdr-app' }

# One model, copied beside each mod that uses it (Herdr mods can't import across folders).
$users = 'threads-sidebar', 'threads-header', 'threads-details', 'threads-panel', 'threads-agents', 'threads-new', 'threads-menu', 'threads-files', 'threads-mentions', 'threads-goto', 'threads-peek', 'threads-update', 'threads-strays'
$shared = Get-ChildItem (Join-Path $repo 'shared') -Filter *.js
foreach ($m in $users) { foreach ($f in $shared) { Copy-Item -Force $f.FullName (Join-Path $repo "mods\$m\$($f.Name)") } }
# The chat's look (sizes, corners, motion) also draws the header's Chat | Terminal switch.
Copy-Item -Force (Join-Path $repo 'mods\terminal-chat\look.js') (Join-Path $repo 'mods\threads-header\look.js')

# Mods also shared on their own, for any layout: each carries a copy of threads-sidebar's icons
# (the source), and the repo's top folder of the same name holds a copy of the mod.
$solo = 'terminal-chat', 'herdr-claude-bot', 'threads-files', 'threads-new'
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

# agent-chat became terminal-chat: its data moves first, before the new mod makes its own folder.
$oldData = Join-Path $home_ 'data\agent-chat'
$newData = Join-Path $home_ 'data\terminal-chat'
if ((Test-Path $oldData) -and -not (Test-Path $newData)) { Move-Item $oldData $newData }

# Herdr reloads a mod at each save of one of its files, and may read a file while it is being
# written (a mod that loaded half a file stays broken until one of its files changes again). So a
# file is copied only when it differs, through a temporary name and a rename (never half there),
# and each mod's main.js last, so its last reload finds the rest new already.
$staging = Join-Path $home_ 'data\threads-install'
New-Item -ItemType Directory -Force $staging | Out-Null
function Install-File($from, $to) {
  if ([IO.File]::Exists($to)) {
    $a = [IO.File]::ReadAllBytes($from); $b = [IO.File]::ReadAllBytes($to)
    if ($a.Length -eq $b.Length -and [Linq.Enumerable]::SequenceEqual([byte[]]$a, [byte[]]$b)) { return }
  }
  New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
  $tmp = Join-Path $staging ([IO.Path]::GetRandomFileName())
  Copy-Item -LiteralPath $from $tmp -Force
  Move-Item -LiteralPath $tmp $to -Force
}
Get-ChildItem (Join-Path $repo 'mods') -Directory | ForEach-Object {
  $src = $_.FullName
  $dest = Join-Path $home_ "mods\$($_.Name)"
  Get-ChildItem -LiteralPath $src -Recurse -File | Sort-Object { $_.FullName -eq (Join-Path $src 'main.js') } | ForEach-Object {
    Install-File $_.FullName (Join-Path $dest $_.FullName.Substring($src.Length + 1))
  }
}
Install-File (Join-Path $repo 'themes\threads.json') (Join-Path $home_ 'themes\threads.json')
Install-File (Join-Path $repo 'layouts\threads.svg') (Join-Path $home_ 'layouts\threads.svg')
# The installed layout file also changes at run time (the panel's watch tab): never copy it back here.
Install-File (Join-Path $repo 'layouts\threads.json') (Join-Path $home_ 'layouts\threads.json')

# Mods this layout no longer has (threads-preview became part of threads-files; threads-herdr-bot
# became herdr-claude-bot; agent-chat became terminal-chat).
foreach ($old in 'threads-preview', 'threads-herdr-bot', 'agent-chat') {
  $dir = Join-Path $home_ "mods\$old"
  if (Test-Path (Join-Path $dir 'mod.json')) { Remove-Item -Recurse -Force $dir }
}

# The chat was once threads-chat. TRANSITION(0.2): "Usage limits in chat" turned
# on then put mods/threads-chat/usage-relay.* in Claude Code's status line command, so while Claude's
# settings.json still names that folder it keeps those files only (terminal-chat's, kept up to date);
# turning the switch off and on again moves the command to terminal-chat's folder. Remove in 0.2.
$oldChat = Join-Path $home_ 'mods\threads-chat'
if (Test-Path $oldChat) {
  $claudeDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }
  $claudeSettings = Join-Path $claudeDir 'settings.json'
  $named = (Test-Path $claudeSettings) -and ([IO.File]::ReadAllText($claudeSettings) -match 'threads-chat[\\/]+usage-relay')
  if ($named) {
    Get-ChildItem -LiteralPath $oldChat -Force | Where-Object { $_.Name -notlike 'usage-relay.*' } | Remove-Item -Recurse -Force
    foreach ($f in 'usage-relay.cjs', 'usage-relay.py', 'usage-relay.ps1') {
      Install-File (Join-Path $repo "mods\terminal-chat\providers\claude\$f") (Join-Path $oldChat $f)
    }
  } else { Remove-Item -Recurse -Force $oldChat }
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
