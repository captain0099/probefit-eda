# PowerShell 7.4+. Read CLI envelopes from the *sample project only*.
# No automatic extraction of user-provided paths or zip entry names.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Original,
  [Parameter(Mandatory)][string]$Minus3,
  [Parameter(Mandatory)][string]$Minus5,
  [Parameter(Mandatory)][string]$Corners,
  [string]$Rotated=$Original,
  [Parameter(Mandatory)][string]$Destination
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$base=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../examples'))
$out=[IO.Path]::GetFullPath($Destination)
if(Test-Path -LiteralPath $out){ throw 'Choose a new output directory.' }
$utf8=[Text.UTF8Encoding]::new($false,$true)
function Get-SampleDigest([byte[]]$Bytes){
  [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Bytes)).ToLowerInvariant()
}
$allowed=@('Gerber_TopLayer.GTL','Gerber_BottomLayer.GBL',
  'Gerber_TopSolderMaskLayer.GTS','Gerber_BottomSolderMaskLayer.GBS','FlyingProbeTesting.json')
$files=[ordered]@{}
$cases=[ordered]@{}
foreach($spec in @(
  @{id='A_Base';input=$Original;raw='A_Base';offset=2},
  @{id='B_Frame';input=$Rotated;raw='B_Frame';offset=2},
  @{id='E_Overlap';input=$Original;raw='E_Overlap';offset=2},
  @{id='E_Minus3';input=$Minus3;raw='E_Overlap';offset=-3},
  @{id='E_Minus5';input=$Minus5;raw='E_Overlap';offset=-5},
  @{id='E_Corners';input=$Corners;raw='E_Overlap';offset=2}
)){
  $name=$spec.id
  $label=$spec.raw
  $isA=$name -ceq 'A_Base'
  $isB=$name -ceq 'B_Frame'
  $project=if($name -ceq $label){"PF-Link/pcb/$name.epcb2"}else{"mask-check/$name.epcb2"}
  $uuid=if($isA){'b413972eeab5a6d4'}elseif($isB){'851c7b47e7391891'}else{'762631c3ab894b2e'}
  $px=if($isA){300}elseif($isB){1220}else{336}
  $py=if($isB){-700}else{1180}
  $source=Get-Item -LiteralPath $spec.input
  if($source.PSIsContainer -or $source.Length -gt 8MB){ throw 'Expected a small CLI result file.' }
  $j=Get-Content -Raw -LiteralPath $source.FullName -Encoding utf8 | ConvertFrom-Json -Depth 40
  if($j.ok -ne $true -or $j.value.version -cne '4.1.140' -or $j.value.data.Count -notin @(2,3)){
    throw 'Unexpected CLI result, editor or document count.'
  }
  $matchesByName=@($j.value.data|Where-Object { $_.board -ceq $label -and $_.uuid -ceq $uuid })
  if($matchesByName.Count -ne 1){ throw 'Wrong document.' }
  $b=$matchesByName[0]
  if($b.drc.state -cne 'passed' -or $b.drc.failed -ne 0 -or $b.drc.count -ne 0 -or
     $b.tp01.net -cne 'UART_TX' -or $b.tp01.x -ne $px -or $b.tp01.y -ne $py -or
     $b.tp01.expansion.topSolderMask -ne $spec.offset){ throw "Unexpected state in $name." }
  $csv=[IO.File]::ReadAllText((Join-Path $base "PF-Link/evidence/$label.csv"),$utf8)
  if($csv -cne $b.csv){ throw "Test point CSV changed in $name." }
  $shapes=@()
  if($name -ceq 'E_Corners'){
    if($b.testShapes.Count -ne 8){ throw 'Missing shape readback.' }
    foreach($row in $b.testShapes){
      if($row.Count -ne 5 -or $row[0] -cnotmatch '^TP0[1-8]$' -or
         $row[1][0] -cnotin @('ELLIPSE','RECT') -or $row[1].Count -notin @(3,4)){throw 'Unexpected shape.'}
      $shapes+=,@([string]$row[0],[string]$row[1][0],[double]$row[1][1],[double]$row[1][2],
        $(if($row[1].Count -eq 4){[double]$row[1][3]}else{$null}),[double]$row[2],[double]$row[3],[double]$row[4])
    }
  }
  $bytes=[Convert]::FromBase64String($b.archive)
  if($bytes.Length -ne $b.size -or $bytes.Length -gt 2MB){throw 'Wrong archive size.'}
  $stream=[IO.MemoryStream]::new($bytes)
  $zip=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Read)
  $members=[ordered]@{}
  try{
    foreach($file in $allowed){
      $items=@($zip.Entries | Where-Object { $_.FullName -ceq $file })
      if($items.Count -ne 1 -or $items[0].Length -gt 128KB){ throw "No unique, small $file." }
      $entry=$items[0].Open()
      try{
        $data=[byte[]]::new([int]$items[0].Length)
        $entry.ReadExactly($data,0,$data.Length)
        if($entry.ReadByte() -ne -1){throw 'Entry overflow.'}
      }finally{$entry.Dispose()}
      $content=$utf8.GetString($data)
      if($content -match '([A-Za-z]:[\\/]|@|local-ops|captain|password|token|secret|api.key|[^\x0a\x0d\x09\x20-\x7e])'){
        throw "Inspect unexpected sample content in $file."
      }
      $members[$file]=Get-SampleDigest $data
      $files["$name/$file"]=$data
    }
  }finally{$zip.Dispose();$stream.Dispose()}
  $result=[ordered]@{
    pcb=$project;pcbSha256=Get-SampleDigest ([IO.File]::ReadAllBytes((Join-Path $base $project)))
    pcbUuid=$uuid;editor='4.1.140';halfOffline=[bool]$j.value.halfOffline
    drc=[ordered]@{state='passed';failed=0;count=0}
    tp01ExpansionMil=$spec.offset;csv="PF-Link/evidence/$label.csv";csvTextSha256=Get-SampleDigest ($utf8.GetBytes($csv))
    archiveBytes=$bytes.Length;archiveSha256=Get-SampleDigest $bytes;members=$members
  }
  if($shapes.Count -gt 0){ $result['shapeRows']=$shapes }
  $cases[$name]=$result
}
# Output names are constants. Fail on pre-existing files; never overwrite.
[IO.Directory]::CreateDirectory($out)|Out-Null
foreach($pair in $files.GetEnumerator()){
  $path=Join-Path $out $pair.Key
  [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))|Out-Null
  $f=[IO.File]::Open($path,'CreateNew','Write')
  try{$f.Write($pair.Value,0,$pair.Value.Length)}finally{$f.Dispose()}
}
$json=([ordered]@{schema='probefit.cam-samples.v1';cases=$cases}|ConvertTo-Json -Depth 12).Replace([string][char]13,'')
$f=[IO.File]::Open((Join-Path $out 'readback.json'),'CreateNew','Write')
try{$encoded=$utf8.GetBytes($json+[char]10);$f.Write($encoded,0,$encoded.Length)}finally{$f.Dispose()}
Write-Output ('Wrote '+$files.Count+' raw sample members and readback.json')
