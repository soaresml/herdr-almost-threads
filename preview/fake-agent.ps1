param([string]$state = "working", [string]$title = "Agent", [string]$app = "claude-code")
# A fake agent for screenshots: reports a state and title to Herdr the way agents do, then waits.
$e = [char]27
[Console]::Write("$e]7501;state=$($state):app=$app$e\")
[Console]::Write("$e]0;$title$e\")
Write-Host ""
Write-Host "  $title"
while ($true) { Start-Sleep -Seconds 5; [Console]::Write("$e]7501;state=$($state):app=$app$e\") }
