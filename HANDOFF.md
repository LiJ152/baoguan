# 项目交接与记忆清单（HANDOFF）

> 给另一台电脑或新会话的 AI 助手：开始干活前先读完本文件与根目录的 `AGENTS.md`。**当用户说「同步记忆」时，必须先用大白话直接复述下面第 0 节的「当前断点快照」，告诉用户上次做到哪一步以及下一步直接做什么。**

---

## 0. 当前断点快照（最新进度 · 2026-12-05）

- **刚刚全部完成**：
  1. **全盘瘦身减法 + 上云前安全加固 + 首屏按需拆包**（6 项全部落地，通过 **32/32 全量单测**与浏览器实机验收 0 报错）：
     - **包体暴瘦 95%**：移除臃肿的 4 套离线中文字重分片（改用系统高清黑体 + 轻量离线英数等宽字），构建产物从 **22.82 MB（835 个字体分片）降至 1.14 MB（36 个分片）**，CSS 从 **607 KB 降至 114 KB**；
     - **首屏按需拆包提速**：全站非首屏重型页面改 `React.lazy` 按需加载，首屏主 JS 从 **687 KB 单包降至 264 KB（gzip 81 KB，0 警告）**；
     - **页面精准做减法**：删掉「系统设置」页与「个人中心」重复的学习存档卡片；在「团队管理 / 个人中心 / 系统设置」页自动隐藏右下角老师傅悬浮球防遮挡；
     - **上云前双安全补丁**：`/uploads/:filename` 改为登录 + 单据归属/管理员鉴权读取（未登录拦 401，删单自动清孤立附件）；登录（单 IP 15 分钟 20 次）与注册（单 IP 每小时 8 次）加上轻量内存滑窗限流防撞库防刷号。
  2. **HS 编码批量导入导出 & 常用客户模板 30 秒复单**与 **4 项前置实战收口**均已完成，SQLite 已启用 `WAL` 与 `busy_timeout = 5000` 并发加固。
  3. **验收临时数据已精确清理**（用户本机管理员账号、3 份报关单、16 条 HS 库与 DeepSeek 配置均完整保留）；本地生产服务正运行在 `http://127.0.0.1:8787`。
  4. **阿里云同机共存只读体检**已完成（全绿灯，未改动线上任何配置）：2 核 CPU、可用内存 2.5 GB、硬盘剩余 9.5 GB、线上已是 **Node v24.19.0**、`8787` 端口空闲、Nginx 与 `certbot` 均已就绪（线上已有 `autoeleclink.com` / `autoeleclink.net` 站点）。
- **目前正好停在这一步（下一步直接从这里接续）**：
  - **主线任务：把「通关学院」以独立子域名 + Nginx + HTTPS 方式部署到阿里云（与撮合平台同机隔离运行，绝对不碰撮合平台代码、端口和数据库）**。
  - **只差用户拍板 1 件事即可立刻动手上线**：
    1. 确定分配给「通关学院」的二级域名（如 `baoguan.autoeleclink.com` 或 `baoguan.autoeleclink.net`）；
    2. 确认域名解析后台是否已为该子域名加上指向这台服务器的 A 记录（加上后即可一步配齐部署脚本、`/opt/baoguan-academy` 守护进程、独立 Nginx 转发和 HTTPS 证书）。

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
  - 字体：本地离线打包 `@fontsource/plus-jakarta-sans` + `@fontsource/noto-sans-sc` + `@fontsource/jetbrains-mono`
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

### C. 自动化测试基线
- `npm test`：**6 个测试套件，27/27 全部通过**（`core`、`training`、`docFieldMatcher`、`benchmarkFeatures`、`missingPieces`、`authAndUsers`）。
- `npx tsc --noEmit`：0 报错；`npm run build`：通过。

---

## 3. 阿里云共存部署只读体检结论（已完成调研，尚未上线）

- 用户已确认后续打算将「通关学院」与「算力撮合平台」挂在同一台阿里云 Ubuntu 22.04 服务器上，使用**独立子域名 + Nginx 转发 + 自动 HTTPS**，绝对不碰撮合平台任何代码、端口和数据库。
- 只读体检结果（全绿灯）：
  - 服务器余量充裕（2 核，可用内存 2.5 GB，剩余硬盘 9.5 GB）；
  - 线上已安装 **Node v24.19.0**（直接原生支持 `node:sqlite`，无需升级 Node）；
  - 撮合平台运行在独立目录与 `3080` 端口；**`8787` 端口空闲**；
  - 线上 Nginx 正在运行（已有 `autoeleclink.com` / `autoeleclink.net` 站点），且已装 `certbot` 与 `acme.sh`。
- 规划上线落点：独立目录 `/opt/baoguan-academy`、独立服务 `baoguan-academy.service`、监听 `127.0.0.1:8787`、独立 Nginx 站点配置 + `certbot` 证书 + `COOKIE_SECURE=true`。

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

- [ ] **阿里云正式上线**：待用户确定具体二级域名（如 `baoguan.autoeleclink.com`）并配好 DNS A 记录后，补齐本项目 `deploy/` 一键部署脚本并上线（绝不提交 `.env.deploy` 或任何密钥/IP）。
- [ ] **真实单据深度磨合**：后续拿到真实业务发票/箱单/提单后，持续录入公司常用 HS 编码库并按实测微调提取与审单体验。
