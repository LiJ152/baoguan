# 项目交接与记忆清单（HANDOFF）

> 给另一台电脑或新会话的 AI 助手：开始干活前先读完本文件与根目录的 `AGENTS.md`。**当用户说「同步记忆」时，必须先用大白话直接复述下面第 0 节的「当前断点快照」，告诉用户上次做到哪一步以及下一步直接做什么。**

---

## 0. 当前断点快照（最新进度 · 2026-12-06）

- **刚刚全部完成（已成功部署到阿里云生产服务器）**：
  1. **「通关学院」已独立上线部署至阿里云服务器（与同机算力撮合平台完全隔离，零影响）**：
     - 分配二级域名：`baoguan.autoeleclink.com`；
     - 后端已新增纯 JS 生产编译（`tsconfig.server.json` → `dist/server/index.js`），由线上原生 **Node v24.19.0** 直接运行，无开发依赖；
     - 已建立独立部署套件（`deploy/deploy.ps1`、`deploy/baoguan-academy.service`、`deploy/nginx.conf`、`deploy/.env.deploy.example`、`deploy/README.md`），后续更新只需在本地跑一行 `deploy\deploy.ps1`（自动保留线上数据库与附件）；
     - 线上独立目录 `/opt/baoguan-academy`、独立低权限 `www-data` 沙箱守护进程 `baoguan-academy.service`（仅允许读写 `data/`）、独立本机端口 `127.0.0.1:8787`、独立 Nginx 站点与每日自动冷备脚本（保留 14 天）；
     - 远端验收全部通过：原撮合平台 `suanli-platform.service`（3080 端口）维持 HTTP 200 零影响；通关学院经 Nginx 转发健康检查、首页、JS/CSS 静态资源、SPA 路由均返回 200，未登录访问 `/uploads/` 返回 401，全新线上库已灌入 **104 条** 10 大主流行业高频 HS 编码（`users` 为 0，等管理员首登设强密码）。
  2. **此前已完成的功能基线**：104 条主流行业 HS 库 + 批量导入导出 + 常用客户模板 30 秒复单 + 团队多用户权限隔离 + 全盘瘦身（整包 1.14 MB，首屏 JS 264 KB）+ 7 套件 **33/33** 自动化测试全绿。
- **目前正好停在这一步（下一步直接从这里接续）**：
  - **DNS 已完成，但卡在域名 ICP 备案**：已通过阿里云控制台成功为 `baoguan.autoeleclink.com` 添加并启用了 `A` 记录（公网解析已生效），但公网实测 `autoeleclink.com` 尚未在阿里云完成 ICP 备案，阿里云大陆机房网关（`Server: Beaver`）直接拦截了 80/443 端口（返回 403 `Non-compliance ICP Filing`），因此暂无法通过 80/443 签发 HTTPS 或用该域名公网直访；
  - **等待用户拍板二选一**：
    1. **正式路线**：在阿里云给 `autoeleclink.com` 补办 ICP 备案（或改用另一个已在阿里云完成备案的域名），备案通过后重跑 `.\deploy\deploy.ps1` 即可 1 分钟自动签发 HTTPS 并用公网域名验收；
    2. **临时先用路线**：若需立刻给团队试用，在阿里云安全组开放独立端口按 IP+端口访问（与同机撮合平台方式一致），或迁移到免大陆备案的香港/海外服务器。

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

## 3. 阿里云共存部署架构（已上线，待补 DNS A 记录后自动签 HTTPS）

- **部署方式**：与算力撮合平台同机完全隔离共存，独立目录 `/opt/baoguan-academy`、独立低权限 `www-data` 守护进程 `baoguan-academy.service`（内核级 `ProtectSystem=strict` + `ReadWritePaths=/opt/baoguan-academy/data`）、独立本机端口 `127.0.0.1:8787`、独立 Nginx 站点 `/etc/nginx/sites-available/baoguan-academy`、每日自动冷备 `/etc/cron.daily/baoguan-academy-backup`（保留 14 天）。
- **一键发版命令**：在项目根目录执行 `powershell -ExecutionPolicy Bypass -File .\deploy\deploy.ps1`（依赖本地被 `.gitignore` 屏蔽的 `.env.deploy`，自动保留线上数据库与附件，并在 DNS 解析就绪后自动通过 `certbot` 签发 HTTPS 并开启 `COOKIE_SECURE=true`）。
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

- [ ] **补配 DNS A 记录并签发 HTTPS**：用户在域名解析后台给 `baoguan.autoeleclink.com` 添加指向阿里云服务器的 `A` 记录后，重跑 `.\deploy\deploy.ps1` 自动签发 HTTPS 并开启 `COOKIE_SECURE=true`，再用浏览器完成公网首屏验收。
- [ ] **线上首次初始化**：用户首次打开 `https://baoguan.autoeleclink.com` 创建线上强密码管理员账号并配置 DeepSeek Key。
- [ ] **真实单据深度磨合**：后续拿到真实业务发票/箱单/提单后，持续录入公司常用 HS 编码库并按实测微调提取与审单体验。
