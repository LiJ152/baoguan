# 项目交接与记忆清单（HANDOFF）

> 给另一台电脑或新会话的 AI 助手：开始干活前先读完本文件与根目录的 `AGENTS.md`。**当用户说「同步记忆」时，必须先用大白话直接复述下面第 0 节的「当前断点快照」，告诉用户上次做到哪一步以及下一步直接做什么。**

---

## 0. 当前断点快照（最新进度 · 2026-12-09）

- **刚刚全部完成（3 大一线陆运实用化升级：全站彻底陆运化 + 真单强制自动补 HS 码与出口退税率 + 一键导出单一窗口 XML 与 5 合 1 成套口岸单证包）**：
  1. **全站彻底「陆运化」（消灭全部 7 处海运硬编码与缺陆运选项死角）**：
     - 后端建单与全站运输方式默认首选 **「公路运输」**，`TRADE_MODES` 补齐陆路口岸高频监管方式 **「边境小额贸易(0139)」「市场采购贸易(1039)」「跨境电商零售出口(9610)」**；
     - 真单台账顶部极速拖放区新增「出口单 / 进口单」+「陆运 / 海运 / 空运」一键切换（默认「出口单 + 陆运」）；
     - 工作台左栏三单核对、随附单证清单、单一窗口照抄底稿、草单预览打印全部按陆运自动切换为「车牌号 / 跨境车次」「公路舱单 / 载货清单（六联单 / CMR）」「境外口岸」「挂车号 / 厢号」；
     - 税费秒算器新增运输方式选择（默认公路运输）并加入「仅计境外段运费、境内段拖车费不计入完税价格」陆运规则提醒；
     - AI 定制出题官新增 4 种运输方式选择（默认公路陆运）与 3 个陆运预设案例（中越友谊关出口、中港皇岗/莲塘进口、中亚霍尔果斯出口）；
     - 外贸词典扩充至 60 条（新增六联单/载货清单、CMR、TIR、H986 机检、压车费、过驳换装、0139 边境小额、SMGS 铁路运单）；口岸突发应急演练扩充至 **12 大高频雷区**（新增陆运临时换车牌卡卡口与陆运拼车连坐查验 2 个陆运专场）。
  2. **真单识单自动补全 10 位 HS 编码与出口退税率**：
     - 升级 `server/services/ai/aiService.ts`：增强陆运单据关键词自动纠偏（防 AI 把陆运标成海运），并新增后端兜底引擎 `enrichExtractedItemsWithCatalog`，当 AI 未输出或不足 10 位编码时自动拿中文/英文品名及核心词检索 **2026 全量 8,972 条中国海关税则库**，自动回填 10 位参考码、法定单位、税率及 **`exportRebateRate`（出口退税率）**；
     - 工作台出口底部汇总区升级为展示出口货值、人民币离岸参考、**预计出口退税参考（CNY）** 与工厂增值税专票开票核对提醒。
  3. **告别纯手工照抄：一键导出「单一窗口标准导入 XML」+「5 合 1 成套口岸单证包 Excel」**：
     - 新增 `server/services/exporter/singleWindowXmlExporter.ts` 与 `POST /api/declarations/export/xml`：一键生成中国国际贸易单一窗口标准货物申报导入 `.xml`（自动将公路=4/铁路=3/水路=2/航空=5、0110/0139/1039/9610、CIF/FOB/CFR/EXW、币制与包装转为标准海关代码）；
     - 升级 `server/services/exporter/excelExporter.ts` 为 **5 合 1 成套口岸单证包**：`报关单表头` + `商品明细（单一窗口导入，含出口退税率与预计退税额）` + `商业发票 (Invoice)` + `装箱单 (Packing List)` + `审单与税费核对报告`，可直接发给陆路口岸报关行和车队；
     - 工作台「导出 / 更多」下拉菜单与「单一窗口照抄底稿」弹窗底部均已直出这两大导出入口。
  4. **质量基线与清场**：云端 `npx tsc --noEmit` + **8 套件 42/42 自动化测试** + 生产前后端构建并无损原子上线；实测线上接口默认公路建单、XML 导出（`TrafMode=4`/`TradeMode=0139`）、5 表成套单证 Excel 导出与 Nginx `:8788` 均 200 OK；临时测试账号已精准清场（保留线上真实用户零干扰），同机算力撮合平台（`3080` 端口）零干扰。
- **目前正好停在这一步（下一步直接从这里接续）**：
  - **陆运主力全流程 + 全站陆运选项补齐 + 2026 税则库自动补 HS 码与退税率 + 单一窗口 XML 与 5 合 1 成套口岸单证包导出** 均已上线，团队可直接用真出口/进口陆运单实战提效：
    1. 拖入一套客户发票/箱单/运单 → 自动补 10 位 HS 编码与出口退税率 → 核对后直接点「导出单一窗口标准 XML」喂进单一窗口，或点「导出成套口岸单证包 Excel」打包发给口岸报关行/车队；
    2. 如需把公司常走的 1~2 个陆路口岸默认参数或 3~5 票脱敏真实陆运单做成公司专属题库/HS 模板，随时提供口岸名或样单即可快速接入；
    3. 本机继续保持零多余文件（不留 `node_modules` / `dist` / `.env.deploy` / `data`），全部代码与记忆保持在 Git 上。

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
