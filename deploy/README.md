# 通关学院独立部署指南

## 1. 首次准备
1. 复制 `deploy/.env.deploy.example` 到项目根目录并重命名为 `.env.deploy`（已被 `.gitignore` 屏蔽，不会被提交）。
2. 在 `.env.deploy` 中填好 `SERVER_HOST`、`SERVER_USER`、`SSH_KEY_FILE`、`DOMAIN`、`REMOTE_DIR`、`PORT`。
3. 确保域名 DNS 的 `A` 记录已指向服务器公网 IP。

## 2. 一键构建与发布
在项目根目录运行 PowerShell：

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\deploy.ps1
```

脚本会自动完成：
- 本地编译纯 JS 后端（`dist/server` + `dist/shared`）与前端静态资源（`dist/web`）；
- 打包并上传至 `/opt/baoguan-academy`（自动保留线上 `data/` 数据库、附件与 `.env`，不覆盖线上数据）；
- 按需更新生产依赖（`npm ci --omit=dev`）；
- 刷新并重启独立的 `baoguan-academy.service` 低权限沙箱守护进程；
- 配置独立的 Nginx 站点并校验健康状态；
- 当域名解析已生效时自动通过 `certbot` 申请 HTTPS 证书并开启 `COOKIE_SECURE=true`。

## 3. 线上数据备份
线上 SQLite 数据库和单据附件全部保存在 `/opt/baoguan-academy/data/`：
- 建议使用 `sqlite3 /opt/baoguan-academy/data/customs.db ".backup '/var/backups/baoguan-academy/customs-$(date +%F).db'"` 配合系统 `cron` 每日备份；
- 或打包归档 `/opt/baoguan-academy/data/` 目录（保留最近 14 天）。
