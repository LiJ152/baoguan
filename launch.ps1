$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectDir

function Test-LocalPort([int]$port) {
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $iar = $client.BeginConnect('127.0.0.1', $port, $null, $null)
    $ok = $iar.AsyncWaitHandle.WaitOne(400, $false)
    if ($ok -and $client.Connected) {
      $client.EndConnect($iar)
      $client.Close()
      return $true
    }
    $client.Close()
    return $false
  } catch {
    return $false
  }
}

# 1. 开发服务 5173 已运行 -> 直接秒开浏览器
if (Test-LocalPort 5173) {
  Start-Process 'http://localhost:5173'
  exit 0
}

# 2. 生产服务 8787 已运行 -> 直接秒开浏览器
if (Test-LocalPort 8787) {
  Start-Process 'http://127.0.0.1:8787'
  exit 0
}

# 3. 首次冷启动：检查依赖与前端最新构建
if (-not (Test-Path 'node_modules')) {
  Write-Host '[首次启动] 正在安装依赖，请稍候...' -ForegroundColor Cyan
  npm install
}

$distFile = 'dist\web\index.html'
$needBuild = -not (Test-Path $distFile)
if (-not $needBuild) {
  $distTime = (Get-Item $distFile).LastWriteTime
  $newer = Get-ChildItem 'web\src','shared' -Recurse -File | Where-Object { $_.LastWriteTime -gt $distTime } | Select-Object -First 1
  if ($newer) { $needBuild = $true }
}

if ($needBuild) {
  Write-Host '[检测到更新] 正在自动构建最新界面...' -ForegroundColor Cyan
  npm run build
}

Write-Host '========================================================' -ForegroundColor Blue
Write-Host '  通关学院 - 海关报关新手过渡实训平台 已启动' -ForegroundColor White
Write-Host '  访问地址：http://127.0.0.1:8787' -ForegroundColor Yellow
Write-Host '  (使用期间请保持本窗口最小化，关闭即停止本地服务)' -ForegroundColor Gray
Write-Host '========================================================' -ForegroundColor Blue

# 后台等待端口就绪后自动弹出默认浏览器
Start-Job -ScriptBlock {
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 8787)
      $c.Close()
      Start-Process 'http://127.0.0.1:8787'
      break
    } catch {}
  }
} | Out-Null

npm start