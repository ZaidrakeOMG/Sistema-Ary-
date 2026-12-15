param([ValidateSet('status','scan')][string]$Mode='status',[string]$OutputPath)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
$manager=New-Object -ComObject WIA.DeviceManager
$match=@()
foreach($info in $manager.DeviceInfos){
 if([int]$info.Type -ne 1){continue}
 $name=([string]$info.Properties.Item('Name').Value)
 if($name -match '(?i)LiDE\s*300'){ $match+=@(@{Info=$info;Name=$name}) }
}
if($match.Count -ne 1){throw 'Conecta exactamente un Canon LiDE 300 compatible con WIA y cierra IJ Scan Utility.'}
if($Mode -eq 'status'){[Console]::Write((@{name=$match[0].Name}|ConvertTo-Json -Compress));exit 0}
if(-not $OutputPath){throw 'Falta archivo de salida'}
$device=$match[0].Info.Connect()
$item=$device.Items.Item(1)
function Set-ScanProperty($obj,[int]$id,[int]$val){
 foreach($prop in $obj.Properties){if([int]$prop.PropertyID -eq $id){$prop.Value=$val;return}}
}
# Grayscale, 600 dpi when supported, fallback to 300 dpi.
Set-ScanProperty $item 6146 2
Set-ScanProperty $item 6149 0
Set-ScanProperty $item 6150 0
try {
 Set-ScanProperty $item 6147 600
 Set-ScanProperty $item 6148 600
 Set-ScanProperty $item 6151 4960
 Set-ScanProperty $item 6152 7000
} catch {
 Set-ScanProperty $item 6147 300
 Set-ScanProperty $item 6148 300
 Set-ScanProperty $item 6151 2480
 Set-ScanProperty $item 6152 3500
}
$image=$item.Transfer('{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}')
$raw=$OutputPath+'.raw'
try{
 $image.SaveFile($raw)
 Add-Type -AssemblyName System.Drawing
 $bmp=[System.Drawing.Image]::FromFile($raw)
 try{$bmp.Save($OutputPath,[System.Drawing.Imaging.ImageFormat]::Png)}finally{$bmp.Dispose()}
}finally{Remove-Item -LiteralPath $raw -Force -ErrorAction SilentlyContinue}
