# 项目交接与记忆清单（HANDOFF）

> 给另一台电脑或新会话的 AI 助手：开始干活前先读完本文件与根目录的 `AGENTS.md`。**当用户说「同步记忆」时，必须先用大白话直接复述下面第 0 节的「当前断点快照」，告诉用户上次做到哪一步以及下一步直接做什么。**

---

## 0. 当前断点快照（最新进度 · 2026-12-06）

- **刚刚全部完成（阿里云内部版已正式公网打通并通过浏览器实机验收）**：
  1. **「通关学院」已正式部署在阿里云轻量应用服务器并打通公网内部入口**：
     - 访问方式：使用该阿里云服务器公网地址 + **`:8788`** 端口（与同机算力撮合平台共用同机但完全隔离，撮合平台 `3080` 端口实测 HTTP 200 零影响）；
     - 为什么采用 `:8788` 独立端口而非 `baoguan.autoeleclink.com`：已完成 `baoguan.autoeleclink.com` DNS A 记录解析，但实测 `autoeleclink.com` 未在阿里云大陆机房完成 ICP 备案，阿里云网关（`Server: Beaver`）按 Host 头对全端口拦截未备案域名，而内部使用直接走服务器地址 `:8788` 即可畅通无阻（同时保留了 `80` 端口和 `deploy/nginx-ssl.conf`，以后如完成备案可 1 分钟切正式 HTTPS 域名）；
     - 安全与架构隔离：后端由线上原生 **Node v24.19.0** 运行编译后的纯 JS（`dist/server/index.js`），独立目录 `/opt/baoguan-academy`、独立低权限 `www-data` 沙箱守护进程 `baoguan-academy.service`（仅允许读写 `data/`）、后端仅监听 `127.0.0.1:8787`，对外由独立 Nginx 监听 `8788` 端口反代并透传全部安全头与 `/uploads/` 鉴权，已放行本机 `ufw` 与阿里云轻量防火墙 `8788/tcp`，并开启每日自动冷备（保留 14 天）；
     - 公网浏览器实机验收全部通过：首页 `1440×900` 排版清晰无溢出、全部 JS/CSS/字体/API 均 200、0 控制台报错、未登录访问 `/uploads/test-secret.pdf` 返回 `401 UNAUTHORIZED`、线上全新库已自动预置 **104 条** 10 大主流行业高频 HS 编码（`hasAdmin: false`）。
  2. **此前已完成的功能基线**：104 条主流行业 HS 库 + 批量导入导出 + 常用客户模板 30 秒复单 + 团队多用户权限隔离 + 全盘瘦身（整包 1.14 MB，首屏 JS 264 KB）+ 7 套件 **33/33** 自动化测试全绿。
- **目前正好停在这一步（下一步直接从这里接续）**：
  - **线上已经可以直接投入内部使用**，后续只需：
    1. 用户首次打开服务器 `:8788` 入口创建线上强密码管理员主账号，并在管理员「系统与 AI 密钥配置」里填入 DeepSeek Key；
    2. 如仅限公司内部使用，建议在「团队管理」中关闭「开放访客自助注册」，改为管理员手动给内部同事开通账号；
    3. 后续本地改代码后，只需在根目录运行 `powershell -ExecutionPolicy Bypass -File .\deploy\deploy.ps1 -SkipHttps` 即可一键无损发版（自动保留线上数据库和附件）；
    4. 已为同机算力服务器运维窗口（「技术总监」）整理好脱敏资源备案文本（因跨项目安全隔离禁止自动直发，由用户复制粘贴同步即可）。

---

## 1. 产品定位与基础架构

- **项目名称**：通关学院 — 海关报关新手过渡实训平台
- **GitHub 仓库**：`https://github.com/LiJ152/baoguan`（公开仓库，`main` 分支）
- **核心定位**：极简双入口实训与审单工作台——
  1. **入口一：新手按顺序练单**：8 大阶梯真实外贸单证仿真关 + 实时 22 条海关审单体检 + 海关电子回执与模拟税单；
  2. **入口二：传我的真单子（AI 带着填 & 审单）**：上传真实发票/箱单/提单，AI 识别一键回填、自动联动汇率与 HS 税率/法定单位、规则+AI 双轨复核、草单预览打印与单一窗口 Excel 导出；
  3. **多用户团队版 + 管理员控制台**：支持首次激活管理员无缝继承老数据、开放自助注册、多账号全数据隔离、全员进度看板与管理员托管 DeepSeek API Key（不泄露密钥、可控每日限额）。
- **技术栈与端口**：
  - **Node.js 24+**（使用原生 `node:sqlite`，零 C++ 原生编译依赖）
  - 后端：Express 5 + TypeScript，默认监听 `127.0.0.1:8787`，数据存在 `data/customs.db`（已被 `.gitignore` 忽略）
  - 前端：React 19 + Vite 6 + Tailwind CSS v4，开发端口 `5173`（代理 `/api` 与 `/uploads` 到 `8787`），生产构建输出至 `dist/web` 由后端托管
  - 字体：本地离线打包 `@fontsource/plus-jakarta-sans` + `@fontsource/jetbrains-mono`（中文使用系统高清无衬线字体栈）
  - 桌面一键启动：根目录 `launch.ps1` + `start.bat`（支持端口检测秒开、冷启动自动检查构建并弹出浏览器），用户本机桌面有快捷方式 `D:\桌面\通关学院.lnk`

---

## 2. 已落地核心功能清单（截至当前版本）

### A. 团队版多用户系统、权限隔离与管理后台（最新）
- **安全认证与会话**（`server/db/userStore.ts`、`server/middleware/auth.ts`、`server/routes/auth.ts`）：
  - `scrypt` 随机盐密码哈希 + `timingSafeEqual` 校验；
  - `user_sessions` 仅存 SHA-256 token 哈希，前端走 `HttpOnly; SameSite=Lax` Cookie（支持 7 天 / 30 天免登录，HTTPS 下可配 `COOKIE_SECURE=true`）；
  - 首次启用无用户时，登录页自动进入「创建第一位管理员主账号」，以固定 `DEFAULT_ADMIN_USER_ID = 'user-admin'` 无缝接管原有历史进度、错题本、报关单与 DeepSeek 配置。
- **全库多用户数据严格隔离**（`server/db/database.ts`）：
  - `declarations`、`training_progress`（联合主键 `user_id, lesson_id`）、`training_submissions`、`mistake_book`（联合主键 `user_id, id`）、`hs_quiz_attempts` 全部按 `user_id` 隔离，含老库自动平滑迁移逻辑；
  - `hs_library` 为团队共享常用商品编码库（全员可查可加，仅管理员可删除）。
- **DeepSeek API 密钥托管与防刷配额**：
  - 普通学员调用 `GET /api/settings` 拿到严格脱敏视图（`apiKey` 永远为空），无法读取或修改管理员密钥；
  - 后端所有 AI 接口统一经 `enforceAiQuota` 校验共享开关与每日调用次数上限（默认 30 次/天，管理员不限），调用记录入 `ai_usage_logs`。
- **前端账号闭环**（`AuthPage.tsx`、`ProfilePage.tsx`、`AdminPanel.tsx`、`Settings.tsx`、`App.tsx`）：
  - 紧凑一屏登录/注册/初始化页；
  - 右上角个人头像菜单 + 个人中心（改资料、改密码自动踢其他设备、活跃会话管理、按当前用户导出/导入脱敏学习存档）；
  - 管理员「团队管理」控制台：全局运营统计、开放注册/全员共享 AI/默认日限额策略条、全员通关进度与 AI 用量表、手动开号/编辑/重置密码/停用强踢下线/删除。

### B. 实训核心、真单工作台与辅助工具
- **8 大阶梯实战关卡 + 随机/定向找茬 + DeepSeek 无限行业出题**（`shared/training/lessons.ts`、`faultInjector.ts`、`aiService.ts`、`AiLessonGeneratorModal.tsx`）
- **实操台交互体验**（`TrainingLab.tsx`、`SimulatedDocViewer.tsx`、`docFieldMatcher.ts`）：
  - 右侧聚焦 ↔ 左侧单据自动翻页琥珀金高亮与一键清洗回填（大考禁用）；
  - 实时 22 条硬规则边填边检、底部体检药丸、随附单证自动推导（默认折叠）、交卷自动回顶出电子回执与模拟税单（`customsReceipt.ts`）。
- **真单工作台实战增强**（`Workspace.tsx`、`Dashboard.tsx`、`excelExporter.ts`）：
  - 上传发票/箱单/提单 DeepSeek 真实识单；
  - 一键回填自动联动币制汇率与运保费币制、自动匹配本地 HS 库带出关税率/增值税率/监管条件/法定单位、正则兜底提取 18 位社会信用代码；
  - 草单预览打印、单一窗口 3 工作表 Excel 导出、台账本地北京时间显示。
- **知识库与专项快训**：通关 7 步全景课、52 条外贸英文词典、26 栏位口诀、16 题 HS 归类快训营、10 大口岸突发应急演练（含可复制客户话术）、个人错题本。

### C. 自动化测试与构建基线
- `npm test`：**7 个测试套件，33/33 全部通过**（`core`、`training`、`docFieldMatcher`、`benchmarkFeatures`、`missingPieces`、`authAndUsers`、`businessEfficiency`）。
- `npx tsc --noEmit`：0 报错；`npm run build`：通过（按需拆包后整包仅 **1.14 MB**，首屏 JS **264 KB**）。

---

## 3. 阿里云共存部署架构（已正式上线并公网验收通过）

- **部署方式**：与算力撮合平台同机完全隔离共存，独立目录 `/opt/baoguan-academy`、独立低权限 `www-data` 守护进程 `baoguan-academy.service`（内核级 `ProtectSystem=strict` + `ReadWritePaths=/opt/baoguan-academy/data`）、后端监听 `127.0.0.1:8787`、独立 Nginx 对外监听 `8788` 端口（同时预留 `80` 端口及 `nginx-ssl.conf` 供后续域名备案后一键升 HTTPS）、本机 `ufw` 与阿里云轻量防火墙均已放行 `8788/tcp`、每日自动冷备 `/etc/cron.daily/baoguan-academy-backup`（保留 14 天）。
- **一键发版命令**：在项目根目录执行 `powershell -ExecutionPolicy Bypass -File .\deploy\deploy.ps1 -SkipHttps`（依赖本地被 `.gitignore` 屏蔽的 `.env.deploy`，自动保留线上数据库与附件；后续域名完成备案后去掉 `-SkipHttps` 即可自动签发 HTTPS 并开启 `COOKIE_SECURE=true`）。
- **安全红线**：公开仓库严禁包含真实公网 IP、管理员密码、SSH 私钥、`.env.deploy`、AI API Key 或本地 `data/` 数据库。

---

## 4. 新电脑快速启动

```bash
git clone https://github.com/LiJ152/baoguan.git
cd baoguan
npm install
npm run dev
```

- 前端访问：`http://localhost:5173`（后端自动运行在 `http://127.0.0.1:8787`）；
- Windows 也可直接双击根目录 `start.bat`（或运行 `launch.ps1`）一键拉起并自动打开浏览器；
- 首次打开按引导创建第一位管理员主账号，之后在管理员「系统与 AI 密钥配置」里填入 DeepSeek / Gemini API Key 即可开启在线 AI。

---

## 5. 待办与下一步

- [ ] **线上首次初始化**：用户首次打开服务器 `:8788` 入口创建线上强密码管理员账号、配置 DeepSeek Key，并可按需在「团队管理」中关闭访客自助注册改为纯内部开号。
- [ ] **真实单据深度磨合**：后续拿到真实业务发票/箱单/提单后，持续录入公司常用 HS 编码库并按实测微调提取与审单体验。
- [ ] **可选：域名备案后升 HTTPS**：若未来给 `autoeleclink.com` 办妥阿里云 ICP 备案，直接运行 `.\deploy\deploy.ps1` 即可自动签发 HTTPS 证书切换至 `https://baoguan.autoeleclink.com`。
