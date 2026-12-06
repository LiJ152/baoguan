param(
    [switch]$SkipBuild,
    [switch]$SkipHttps
)

$ErrorActionPreference = 'Stop'
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $Utf8NoBom
$OutputEncoding = $Utf8NoBom

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $ProjectRoot '.env.deploy'

if (-not (Test-Path $EnvFile)) {
    Write-Error '缺少根目录 .env.deploy 文件，请先参考 deploy/.env.deploy.example 创建。'
    exit 1
}

# 解析 .env.deploy（不输出任何敏感配置明文）
$Cfg = @{}
foreach ($rawLine in (Get-Content -Path $EnvFile -Encoding UTF8)) {
    $line = $rawLine.Trim()
    if (-not $line -or $line.StartsWith('#')) { continue }
    $idx = $line.IndexOf('=')
    if ($idx -le 0) { continue }
    $k = $line.Substring(0, $idx).Trim()
    $v = $line.Substring($idx + 1).Trim()
    if (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'"))) {
        $v = $v.Substring(1, $v.Length - 2)
    }
    $Cfg[$k] = $v
}

foreach ($reqKey in @('SERVER_HOST', 'SERVER_USER', 'REMOTE_DIR', 'DOMAIN', 'PORT')) {
    if (-not $Cfg[$reqKey]) {
        Write-Error ("部署配置缺少必要项: " + $reqKey)
        exit 1
    }
}

$ServerHost = $Cfg['SERVER_HOST']
$ServerUser = $Cfg['SERVER_USER']
$SshPort = if ($Cfg['SSH_PORT']) { $Cfg['SSH_PORT'] } else { '22' }
$SshKeyFile = $Cfg['SSH_KEY_FILE']
$RemoteDir = $Cfg['REMOTE_DIR']
$Domain = $Cfg['DOMAIN']
$Port = $Cfg['PORT']

if ($SshKeyFile -and -not (Test-Path $SshKeyFile)) {
    Write-Error 'SSH 私钥文件不存在，请检查 .env.deploy 中的 SSH_KEY_FILE。'
    exit 1
}

Push-Location $ProjectRoot
try {
    if (-not $SkipBuild) {
        Write-Host '[1/5] 校验类型并构建生产前后端产物...'
        & npx tsc --noEmit
        if ($LASTEXITCODE -ne 0) { throw 'TypeScript 类型校验失败' }
        & npm run build:server
        if ($LASTEXITCODE -ne 0) { throw '后端生产编译失败' }
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw '前端生产构建失败' }
    } else {
        Write-Host '[1/5] 已跳过本地构建，直接使用现有 dist/ 产物...'
    }

    if (-not (Test-Path (Join-Path $ProjectRoot 'dist\server\index.js'))) {
        throw '未找到 dist/server/index.js，请先构建后端产物'
    }
    if (-not (Test-Path (Join-Path $ProjectRoot 'dist\web\index.html'))) {
        throw '未找到 dist/web/index.html，请先构建前端产物'
    }

    Write-Host '[2/5] 打包生产发布归档（不含 data/ 与敏感配置）...'
    $ArchivePath = Join-Path $env:TEMP ('baoguan-academy-release-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.tar.gz')
    & tar -czf $ArchivePath dist package.json package-lock.json deploy
    if ($LASTEXITCODE -ne 0) { throw '打包发布归档失败' }

    try {
        $SshBaseArgs = @(
            '-o', 'StrictHostKeyChecking=accept-new',
            '-o', 'BatchMode=yes',
            '-o', 'ConnectTimeout=15'
        )
        if ($SshKeyFile) {
            $SshBaseArgs += @('-i', $SshKeyFile)
        }
        $ScpArgs = $SshBaseArgs + @('-P', $SshPort, $ArchivePath, ($ServerUser + '@' + $ServerHost + ':/tmp/baoguan-academy-release.tar.gz'))
        $SshArgs = $SshBaseArgs + @('-p', $SshPort, ($ServerUser + '@' + $ServerHost))

        Write-Host '[3/5] 上传发布包至服务器...'
        & scp @ScpArgs
        if ($LASTEXITCODE -ne 0) { throw '上传发布包失败' }

        Write-Host '[4/5] 远端原子更新代码、刷新低权限沙箱服务与独立 Nginx 站点...'
        $SkipHttpsFlag = if ($SkipHttps) { '1' } else { '0' }

        $RemoteScript = @"
set -euo pipefail

REMOTE_DIR="$RemoteDir"
DOMAIN="$Domain"
PORT="$Port"
EXPECTED_IP="$ServerHost"
SKIP_HTTPS="$SkipHttpsFlag"
ARCHIVE="/tmp/baoguan-academy-release.tar.gz"
STAGE_DIR="/tmp/baoguan-academy-stage"

mkdir -p "`$REMOTE_DIR" "`$REMOTE_DIR/data/uploads"
rm -rf "`$STAGE_DIR"
mkdir -p "`$STAGE_DIR"
tar -xzf "`$ARCHIVE" -C "`$STAGE_DIR"
rm -f "`$ARCHIVE"

# 仅更新构建产物与依赖清单，绝不触碰线上 data/ 与 .env
OLD_LOCK_HASH=""
if [ -f "`$REMOTE_DIR/package-lock.json" ]; then
  OLD_LOCK_HASH=`$(sha256sum "`$REMOTE_DIR/package-lock.json" | awk '{print `$1}')
fi
NEW_LOCK_HASH=`$(sha256sum "`$STAGE_DIR/package-lock.json" | awk '{print `$1}')

rm -rf "`$REMOTE_DIR/dist" "`$REMOTE_DIR/deploy"
mv "`$STAGE_DIR/dist" "`$REMOTE_DIR/dist"
mv "`$STAGE_DIR/deploy" "`$REMOTE_DIR/deploy"
mv "`$STAGE_DIR/package.json" "`$REMOTE_DIR/package.json"
mv "`$STAGE_DIR/package-lock.json" "`$REMOTE_DIR/package-lock.json"
rm -rf "`$STAGE_DIR"

NODE_BIN=`$(command -v node || true)
if [ -z "`$NODE_BIN" ]; then
  for cand in /usr/bin/node /usr/local/bin/node; do
    if [ -x "`$cand" ]; then NODE_BIN="`$cand"; break; fi
  done
fi
if [ -z "`$NODE_BIN" ]; then
  echo "ERROR: 未找到 Node.js 可执行文件" >&2
  exit 1
fi
echo "NODE_BIN=`$NODE_BIN"
"`$NODE_BIN" -v

if [ ! -d "`$REMOTE_DIR/node_modules" ] || [ "`$OLD_LOCK_HASH" != "`$NEW_LOCK_HASH" ]; then
  echo "INSTALLING_PROD_DEPS=true"
  cd "`$REMOTE_DIR"
  npm ci --omit=dev --no-audit --no-fund
else
  echo "INSTALLING_PROD_DEPS=false"
fi

# 生成并更新独立 systemd 沙箱服务
sed -e "s|__REMOTE_DIR__|`$REMOTE_DIR|g" \
    -e "s|__PORT__|`$PORT|g" \
    -e "s|__NODE_BIN__|`$NODE_BIN|g" \
    "`$REMOTE_DIR/deploy/baoguan-academy.service" > /etc/systemd/system/baoguan-academy.service

# 确保 .env 文件存在并设置安全权限
if [ ! -f "`$REMOTE_DIR/.env" ]; then
  cat > "`$REMOTE_DIR/.env" <<'ENVEOF'
NODE_ENV=production
HOST=127.0.0.1
COOKIE_SECURE=false
ENVEOF
fi

chown -R root:www-data "`$REMOTE_DIR"
chown -R www-data:www-data "`$REMOTE_DIR/data"
chmod 750 "`$REMOTE_DIR/data"
chmod 750 "`$REMOTE_DIR/data/uploads"
chown root:www-data "`$REMOTE_DIR/.env"
chmod 640 "`$REMOTE_DIR/.env"

# 配置每日自动冷备（保留 14 天，不干扰任何同机其他项目）
mkdir -p /var/backups/baoguan-academy
cat > /etc/cron.daily/baoguan-academy-backup <<'CRONEOF'
#!/bin/sh
set -e
BACKUP_DIR="/var/backups/baoguan-academy"
DATA_DIR="/opt/baoguan-academy/data"
mkdir -p "`$BACKUP_DIR"
if [ -f "`$DATA_DIR/customs.db" ]; then
  tar -czf "`$BACKUP_DIR/baoguan-data-`$(date +%F).tar.gz" -C "`$DATA_DIR" .
  find "`$BACKUP_DIR" -name 'baoguan-data-*.tar.gz' -mtime +14 -delete
fi
CRONEOF
chmod 755 /etc/cron.daily/baoguan-academy-backup

systemctl daemon-reload
systemctl enable baoguan-academy >/dev/null 2>&1
systemctl restart baoguan-academy

# 等待本机端口健康就绪
HEALTH_OK="false"
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf "http://127.0.0.1:`$PORT/api/health" >/dev/null 2>&1; then
    HEALTH_OK="true"
    break
  fi
  sleep 1
done
if [ "`$HEALTH_OK" != "true" ]; then
  journalctl -u baoguan-academy -n 40 --no-pager >&2 || true
  echo "ERROR: baoguan-academy 健康检查失败" >&2
  exit 1
fi
echo "HEALTH_OK=true"

# 准备独立的 Let's Encrypt webroot 目录（供签发与自动续期使用）
mkdir -p /var/www/baoguan-acme/.well-known/acme-challenge
chown -R www-data:www-data /var/www/baoguan-acme
chmod -R 755 /var/www/baoguan-acme

# 配置独立 Nginx 站点（若已有证书则直接应用 HTTPS 模板，否则先应用 HTTP 模板供签发）
NGINX_AVAIL="/etc/nginx/sites-available/baoguan-academy"
NGINX_ENABLED="/etc/nginx/sites-enabled/baoguan-academy"
CERT_FULLCHAIN="/etc/letsencrypt/live/`$DOMAIN/fullchain.pem"
if [ -f "`$CERT_FULLCHAIN" ]; then
  sed -e "s|__DOMAIN__|`$DOMAIN|g" \
      -e "s|__PORT__|`$PORT|g" \
      "`$REMOTE_DIR/deploy/nginx-ssl.conf" > "`$NGINX_AVAIL"
else
  sed -e "s|__DOMAIN__|`$DOMAIN|g" \
      -e "s|__PORT__|`$PORT|g" \
      "`$REMOTE_DIR/deploy/nginx.conf" > "`$NGINX_AVAIL"
fi
ln -sf "`$NGINX_AVAIL" "`$NGINX_ENABLED"
nginx -t
systemctl reload nginx
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q 'Status: active'; then
  ufw allow 8788/tcp comment 'baoguan-academy' >/dev/null 2>&1 || true
fi
echo "NGINX_RELOADED=true"

# 检查域名 DNS A 记录是否已解析至本服务器，满足则自动通过 webroot 签发 HTTPS
DNS_MATCHED="false"
if getent ahostsv4 "`$DOMAIN" 2>/dev/null | awk '{print `$1}' | grep -Fxq "`$EXPECTED_IP"; then
  DNS_MATCHED="true"
fi
echo "DNS_MATCHED=`$DNS_MATCHED"

HTTPS_ENABLED="false"
if [ -f "`$CERT_FULLCHAIN" ]; then
  HTTPS_ENABLED="true"
elif [ "`$SKIP_HTTPS" != "1" ] && [ "`$DNS_MATCHED" = "true" ] && command -v certbot >/dev/null 2>&1; then
  if certbot certonly --webroot -w /var/www/baoguan-acme -d "`$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --deploy-hook "systemctl reload nginx"; then
    sed -e "s|__DOMAIN__|`$DOMAIN|g" \
        -e "s|__PORT__|`$PORT|g" \
        "`$REMOTE_DIR/deploy/nginx-ssl.conf" > "`$NGINX_AVAIL"
    nginx -t
    systemctl reload nginx
    HTTPS_ENABLED="true"
  else
    echo "CERTBOT_FAILED=true"
  fi
fi

if [ "`$HTTPS_ENABLED" = "true" ]; then
  if grep -q '^COOKIE_SECURE=' "`$REMOTE_DIR/.env"; then
    sed -i 's|^COOKIE_SECURE=.*|COOKIE_SECURE=true|' "`$REMOTE_DIR/.env"
  else
    echo 'COOKIE_SECURE=true' >> "`$REMOTE_DIR/.env"
  fi
  chown root:www-data "`$REMOTE_DIR/.env"
  chmod 640 "`$REMOTE_DIR/.env"
  systemctl restart baoguan-academy
  sleep 2
  curl -sf "http://127.0.0.1:`$PORT/api/health" >/dev/null
fi
echo "HTTPS_ENABLED=`$HTTPS_ENABLED"
echo "SERVICE_BAOGUAN=`$(systemctl is-active baoguan-academy)"
if systemctl list-unit-files | grep -q '^suanli-platform\.service'; then
  echo "SERVICE_SUANLI=`$(systemctl is-active suanli-platform)"
fi
"@

        $RemoteScriptUnix = ($RemoteScript -replace "`r", "") + "`n"
        $RemoteScriptB64 = [Convert]::ToBase64String($Utf8NoBom.GetBytes($RemoteScriptUnix))
        $RemoteCmd = "printf '%s' '$RemoteScriptB64' | base64 -d | bash"
        & ssh @SshArgs $RemoteCmd
        if ($LASTEXITCODE -ne 0) { throw '远端部署执行失败' }

        Write-Host '[5/5] 部署流水线执行完成。'
    } finally {
        if (Test-Path $ArchivePath) {
            Remove-Item $ArchivePath -Force -ErrorAction SilentlyContinue
        }
    }
} finally {
    Pop-Location
}
