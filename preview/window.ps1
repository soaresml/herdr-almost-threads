param([string]$cmd = "get", [int]$x = 0, [int]$y = 0, [int]$w = 0, [int]$h = 0)
# Herdr's window rect in physical pixels: get (with "max" after it when maximized), set x y w h,
# or max. A negative number needs its name: -cmd set -x -9 -y -9 -w 2578 -h 1458.
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
}
"@
[W]::SetProcessDPIAware() | Out-Null
$p = Get-Process herdr-app -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
$hw = $p.MainWindowHandle
if ($cmd -eq "max") { [W]::ShowWindow($hw, 3) | Out-Null }
if ($cmd -eq "set") { if ([W]::IsZoomed($hw)) { [W]::ShowWindow($hw, 9) | Out-Null } [W]::SetWindowPos($hw, [IntPtr]::Zero, $x, $y, $w, $h, 0x0014) | Out-Null }
$r = New-Object W+RECT; [W]::GetWindowRect($hw, [ref]$r) | Out-Null
"$($r.L) $($r.T) $($r.R - $r.L) $($r.B - $r.T)$(if ([W]::IsZoomed($hw)) { ' max' })"
