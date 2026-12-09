# 项目交接与记忆清单（HANDOFF）

> 给另一台电脑或新会话的 AI 助手：开始干活前先读完本文件与根目录的 `AGENTS.md`。**当用户说「同步记忆」时，必须先用大白话直接复述下面第 0 节的「当前断点快照」，告诉用户上次做到哪一步以及下一步直接做什么。**

---

## 0. 当前断点快照（最新进度 · 2026-12-09）

- **刚刚全部完成（「熟手陆运实战工作台」全面重构：收起新手教学味 + 杂货一键洗单/拆单 + 历史真单沉淀私库 + 熟手隐性审价防雷 + 工厂开票通知单/微信交接摘要/月度对账）**：
  1. **默认首屏与菜单切换为「熟手实战工作台」（零教学干扰）**：
     - 登录后默认直接进入 **「实战单证台账」**；左侧导航精简为干活核心入口（`实战单证台账`、`公司品名与税则库`、`税费秒算器`、`团队管理`、`AI 与系统设置`），熟手模式下自动隐藏工作台顶部占空间的「4 步新手引导条」；
     - 所有原有新人实训模块（陆运/海运/空运 6 套全流程沙盘、8 关实训、HS 快训营、12 大口岸应急演练、查词错题本）完整折叠进侧栏左下角 **「切到新人培训区 / 返回熟手工作台」** 一键开关，老数据 100% 零丢失。
  2. **杂货清单一键洗单与超 50 项拆单工具箱**（`shared/utils/itemTools.ts` + `Workspace.tsx`）：
     - 商品明细上方新增「快捷洗单」工具条：**合并同类项**（重算加权单价）、**按货值精准分摊总净重**（尾差兜底 0.00 KG 误差并联动法定千克数）、**一键拉平金额 0.01 尾差**、**同步币制国别**、**Excel/WPS 多行直接粘贴导入**（自动跳过表头/合计行并匹配公司私库）、以及单票超 50 项时自动亮起的 **超 50 项一键拆单**（自动拆分主单 `-P1` 与续单 `-P2` 并自动保存至台账）。
  3. **历史真单沉淀公司私库 + 熟手隐性防雷**（`database.ts` + `declarationMerger.ts` + `auditEngine.ts`）：
     - `hs_library` 幂等扩充 `default_spec_model`、`last_unit_price`、`last_currency`、`export_rebate_rate`、`customer_tag`，新增 `POST /api/declarations/:id/archive-to-library` 一键把审好的真单品名、10 位码、规范申报要素与单价归档沉淀进公司共享库；
     - 识单合并优先 100% 命中本公司同客户/同品名历史归档记录（直接原样带出 10 位编码与整串规范要素）；
     - 审单引擎新增 3 条熟手暗坑预警：`OVER_50_ITEMS`（超 50 项单一窗口拒收红灯）、`ABNORMAL_KG_PRICE`（公斤单价极端离谱防错位黄灯）、`PRICE_DEVIATION_WARN`（对比本公司历史单价波动超 ±25% 防海关审价黄灯）。
  4. **一线陆运交接 4 件套 + 月度台账对账**：
     - 工作台新增 **「复制发车行/报关行微信交接摘要」**（自动拼装口岸、车牌、公路舱单/六联单/CMR、件重、货值与木箱/电池查验提醒）；
     - 新增 `POST /api/declarations/export/invoice-notice` 单独导出 **《工厂增值税开票通知单（出口退税核对）》Excel**；
     - 台账新增 **月份筛选 + 列表行内 1 秒快捷改状态 + `GET /api/declarations/export/monthly-ledger` 一键导出《月度报关对账汇总表》Excel**（逐票明细 + 按客户汇总双表），同时修复台账行内公路陆运显示卡车图标与舱单/运单号。
  5. **质量基线、两轮真机浏览器复测与清场**：云端 `npx tsc --noEmit` + **9 套件 51/51 自动化测试** + 前后端生产构建并无损原子上线；并在真实浏览器 `1440×900` 桌面 + `390×844` 手机端按老报关员全流程完成两轮模拟与精准修补（修掉登录后仍跳旧闯关地图、台账虚线框桌面端挤字、手机端单号末尾截断、新建提示残留「自由练习单」、Excel 粘贴异步关闭偏慢及接口 30 秒超时与幂等 GET 自动重试保护）；复测登录后直进台账、虚线框横排舒展、Excel 粘贴秒关、归档私库并实时触发偏低 50% 审价黄灯预警、手机端单号完整显示全部通过；临时测试账号与测试品名已精准清场（保留线上 2 个真实用户零干扰），同机算力撮合平台（`3080` 端口）零干扰。
- **目前正好停在这一步（下一步直接从这里接续）**：
  - **熟手陆运实战工作台重构版**已全面上线运行，下一步可直接用于日常陆运制单、退税开票核对与月底对账：
    1. 如用户提供合作口岸报关行现成导入 Excel 模板或客户常发的乱表格脱敏样例，可直接做列序 1:1 贴合微调；
    2. 本机继续保持零多余文件（不留 `node_modules` / `dist` / `.env.deploy` / `data`），全部代码与记忆保持在 Git 上。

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

- [x] **线上首次初始化与全流程仿真验收**：已完成管理员创建与 DeepSeek 实测打通，完成浏览器端到端仿真验收并修复发版 4 处细节问题（34/34 测试通过）。
- [ ] **真实单据深度磨合**：邀请同事试跑并用真实业务发票/箱单/提单检验识单与审单，批量导入公司常用 HS 编码库、沉淀常用客户复单模板；正式纯内部使用时按需在「团队管理」中关闭自助注册。
- [ ] **可选：视觉模型与域名备案升 HTTPS**：如同事常传拍图/纯扫描件可补配视觉模型密钥；未来给 `autoeleclink.com` 办妥阿里云 ICP 备案后可 1 分钟切换至 `https://baoguan.autoeleclink.com`。
