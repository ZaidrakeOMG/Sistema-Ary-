# Pilot: bind two explicitly chosen browser windows on the local desktop.
# No administrator, network service, browser injection, credentials or session access.
# Run with Windows PowerShell 5.1 from the user's interactive Windows session.
[CmdletBinding()]
param([ValidateRange(0,1000)][int]$Sidebar=260,
      [ValidateRange(0,1000)][int]$Header=100)
$ErrorActionPreference='Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Este piloto solo funciona en Windows.' }
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class AryDock {
 [StructLayout(LayoutKind.Sequential)] public struct RECT {public int Left,Top,Right,Bottom;}
 [StructLayout(LayoutKind.Sequential)] public struct POINT {public int X,Y;}
 [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h,out RECT r);
 [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h,ref POINT p);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out RECT r);
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int cmd);
 [DllImport("user32.dll",SetLastError=true)] public static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int cx,int cy,uint flags);
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
 public delegate bool EnumProc(IntPtr h,IntPtr data);
 [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback,IntPtr data);
 public static IntPtr[] Windows(){
  var list=new List<IntPtr>();
  EnumWindows(delegate(IntPtr h,IntPtr data){if(IsWindowVisible(h)&&Title(h).Length>0)list.Add(h);return true;},IntPtr.Zero);
  return list.ToArray();
 }
 public static string Title(IntPtr h){var s=new StringBuilder(2048);GetWindowText(h,s,s.Capacity);return s.ToString();}
 public static uint Pid(IntPtr h){uint p;GetWindowThreadProcessId(h,out p);return p;}
 public static int[] Area(IntPtr h,int sidebar,int header) {
  RECT r;POINT p=new POINT();
  if(!GetClientRect(h,out r)||!ClientToScreen(h,ref p))return null;
  int w=r.Right-r.Left,hg=r.Bottom-r.Top;
  // Preserve space for the ARY sidebar. If the main window is very small,
  // hide the popup until the user restores adequate working space.
  if(w-sidebar-16<440||hg-header-16<300)return null;
  return new int[]{p.X+sidebar,p.Y+header,w-sidebar-8,hg-header-8};
 }
 public static bool Place(IntPtr h,int[] r,bool raise){
  RECT old;
  if(!GetWindowRect(h,out old))return false;
  bool same=old.Left==r[0]&&old.Top==r[1]&&old.Right-old.Left==r[2]&&old.Bottom-old.Top==r[3];
  if(same&&!raise)return true;
  // NOACTIVATE; NOOWNERZORDER; ASYNCWINDOWPOS; NOZORDER unless explicitly raised.
  uint flags=0x10|0x200|0x4000|(raise?0u:4u);
  return SetWindowPos(h,IntPtr.Zero,r[0],r[1],r[2],r[3],flags);
 }
}
'@
try { [void][AryDock]::SetThreadDpiAwarenessContext([IntPtr](-4)) } catch {}
function Select-Window([string]$label,[string]$pattern,[IntPtr]$exclude=[IntPtr]::Zero) {
 while ($true) {
  $items=@(foreach($h in [AryDock]::Windows()){
   if($h -eq $exclude){continue}
   try{
    $proc=Get-Process -Id ([AryDock]::Pid($h)) -ErrorAction Stop
    if($proc.ProcessName -notmatch '^(chrome|msedge|firefox|brave|opera|vivaldi|arc)$'){continue}
    $title=[AryDock]::Title($h)
    if($title -notmatch $pattern){continue}
    if($exclude -ne [IntPtr]::Zero -and $title -match 'Sistema\s*ARY'){continue}
    [pscustomobject]@{Handle=$h;Title=$title;Browser=$proc.ProcessName}
   }catch{}
  })
  Write-Host ""
  Write-Host $label
  if($items.Count -eq 0){Write-Host 'No se encontraron ventanas que coincidan. Abre el modulo o ChatGPT y vuelve a buscar.'}
  for($i=0;$i -lt $items.Count;$i++){Write-Host ("  [{0}] {1} ({2})" -f ($i+1),$items[$i].Title,$items[$i].Browser)}
  Write-Host '  [R] Actualizar lista | [0] Salir'
  $answer=Read-Host 'Escribe el numero'
  if($answer -eq '0'){throw 'Seleccion cancelada.'}
  if($answer -eq 'R'){continue}
  $n=0
  if([int]::TryParse($answer,[ref]$n) -and $n -ge 1 -and $n -le $items.Count){
   $chosen=$items[$n-1].Handle
   if([AryDock]::IsWindow($chosen) -and [AryDock]::Title($chosen) -match $pattern){return $chosen}
  }
  Write-Host 'Seleccion no valida. Se actualizara la lista.'
 }
}
function Test-SameWindow([IntPtr]$handle,[uint32]$pidExpected,[long]$started) {
 try {
  if(-not [AryDock]::IsWindow($handle) -or [AryDock]::Pid($handle) -ne $pidExpected){return $false}
  return (Get-Process -Id $pidExpected).StartTime.Ticks -eq $started
 } catch {return $false}
}
$modulePattern='(?i)(?=.*ChatGPT\s*Contabilidad)(?=.*Sistema\s*ARY)'
Write-Host 'ARY | Piloto de ventanas acopladas v2 - seleccion por numero'
Write-Host 'Abre el módulo ChatGPT Contabilidad y el popup oficial; inicia sesión individualmente si hace falta.'
$parent=Select-Window 'Selecciona la ventana principal Sistema ARY' $modulePattern
$parentPid=[AryDock]::Pid($parent)
$parentStarted=(Get-Process -Id $parentPid).StartTime.Ticks
$child=Select-Window 'Selecciona la ventana independiente de ChatGPT' 'ChatGPT|OpenAI' $parent
$childPid=[AryDock]::Pid($child)
$childStarted=(Get-Process -Id $childPid).StartTime.Ticks
if ([AryDock]::Title($child) -match 'Sistema ARY') { throw 'Seleccionaste otra ventana de ARY; se cancela.' }
Write-Host "Principal: $([AryDock]::Title($parent))"
Write-Host "Emergente: $([AryDock]::Title($child))"
if ((Read-Host 'Confirma que es la ventana oficial https://chatgpt.com/ (escribe SI)') -ne 'SI') { return }
# Selection requires a console prompt, which can steal foreground. Do not
# change focus again; the user can return to ARY when ready.
$childAuto=$false
$groupMin=$false
$wasParentForeground=$false
$missingArea=$false
$stop=$false
$tray=New-Object System.Windows.Forms.NotifyIcon
$tray.Icon=[System.Drawing.SystemIcons]::Application
$tray.Text='ARY - ChatGPT acoplado (piloto)'
$menu=New-Object System.Windows.Forms.ContextMenuStrip
$item=$menu.Items.Add('Desacoplar y salir')
$item.add_Click({$script:stop=$true})
$tray.ContextMenuStrip=$menu
$tray.Visible=$true
Write-Host 'Piloto activo. Para salir, usa el icono ARY junto al reloj > Desacoplar y salir, o Ctrl+C.'
try {
 while (-not $stop) {
  [System.Windows.Forms.Application]::DoEvents()
  if (-not (Test-SameWindow $parent $parentPid $parentStarted) -or -not (Test-SameWindow $child $childPid $childStarted)) {break}
  $inModule=[AryDock]::Title($parent) -match $modulePattern
  $pMin=[AryDock]::IsIconic($parent)
  $cMin=[AryDock]::IsIconic($child)
  $fg=[AryDock]::GetForegroundWindow()
  $parentForeground=$fg -eq $parent
  if (-not $inModule) {
   if (-not $cMin) {[void][AryDock]::ShowWindowAsync($child,6)}
   $childAuto=$true
   $groupMin=$false
  } elseif ($groupMin) {
   # Restore whichever window remains minimized when the other is restored.
   if (-not $pMin -or -not $cMin) {
    if ($pMin) {[void][AryDock]::ShowWindowAsync($parent,9)}
    if ($cMin) {[void][AryDock]::ShowWindowAsync($child,9)}
    $groupMin=$false
    $childAuto=$false
    Start-Sleep -Milliseconds 350
   }
  } elseif ($pMin) {
   if (-not $cMin) {[void][AryDock]::ShowWindowAsync($child,6)}
   $groupMin=$true
   $childAuto=$false
   Start-Sleep -Milliseconds 350
  } else {
   $area=[AryDock]::Area($parent,$Sidebar,$Header)
   if ($null -eq $area) {
    if (-not $cMin) {[void][AryDock]::ShowWindowAsync($child,6)}
    $childAuto=$true
    $missingArea=$true
   } elseif ($childAuto) {
    if ($parentForeground -or $fg -eq $child -or $missingArea) {
     if ($cMin) {[void][AryDock]::ShowWindowAsync($child,9)}
     $childAuto=$false
     $missingArea=$false
     Start-Sleep -Milliseconds 350
     [void][AryDock]::Place($child,$area,$parentForeground)
    }
   } elseif ($cMin) {
    [void][AryDock]::ShowWindowAsync($parent,6)
    $groupMin=$true
    Start-Sleep -Milliseconds 350
   } else {
    if ([AryDock]::IsZoomed($child)) {
     if (-not [AryDock]::IsZoomed($parent)) {[void][AryDock]::ShowWindowAsync($parent,3)}
     [void][AryDock]::ShowWindowAsync($child,9)
     Start-Sleep -Milliseconds 350
     $area=[AryDock]::Area($parent,$Sidebar,$Header)
    }
    if ($null -ne $area) {[void][AryDock]::Place($child,$area,($parentForeground -and -not $wasParentForeground))}
   }
  }
  $wasParentForeground=$parentForeground
  Start-Sleep -Milliseconds 250
 }
} finally {
 $tray.Visible=$false
 $tray.Dispose()
 $menu.Dispose()
 # Never close a browser window or an account. Restore the popup if this
 # controller minimized it, provided the selected window still exists.
 if (($childAuto -or $groupMin) -and (Test-SameWindow $child $childPid $childStarted)) {
  [void][AryDock]::ShowWindowAsync($child,9)
 }
}
