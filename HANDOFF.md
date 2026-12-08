# 项目交接与记忆清单（HANDOFF）

> 给另一台电脑或新会话的 AI 助手：开始干活前先读完本文件与根目录的 `AGENTS.md`。**当用户说「同步记忆」时，必须先用大白话直接复述下面第 0 节的「当前断点快照」，告诉用户上次做到哪一步以及下一步直接做什么。**

---

## 0. 当前断点快照（最新进度 · 2026-12-08）

- **刚刚全部完成（全站 UI 精修 + 审单去重/AI 反误判/红黄蓝筛选按钮/卡片一键修错/防遮挡全链路真机复核通过）**：
  1. **审单中心与 AI 复核深度修复（`shared/rules/auditEngine.ts` + `server/services/ai/aiService.ts` + `web/src/pages/Workspace.tsx`）**：
     - **消除 1 个错误报 2 次**：规则引擎将单单交叉核对（毛重、净重、件数、提运单号、币制）按字段聚合成 1 条清晰红灯（如「毛重与装箱单、提运单不一致」），不再重复轰炸与重复扣分；
     - **AI 深度复核去重与反幻觉纠偏**：调用 DeepSeek 前注入本地规则已发现问题清单严禁重复，并在 Prompt 与后端 `filterAndDedupAiIssues` 双重兜底拦截「把进口单标准要素 `3:不适用于进口报关单` 误判成红灯假错」的致命幻觉、滤掉与本地规则重复的 FOB 保费/IPPC/毛重等提醒、自动推导 `header.marksAndRemarks` 精准定位；
     - **红/黄/蓝三色统计块升级为交互筛选按钮**：点击「红灯必改 / 黄灯预警 / 蓝灯建议」即刻只看对应级别，再点或点「显示全部」恢复；所有审单条目统一按红→黄→蓝排序，不再把 AI 红灯埋在底部；
     - **卡片内一键修复 & 过期提醒 & 定位补全**：对天然木箱缺 IPPC、FOB/CFR 缺保费、单价×数量误差、明细净重与表头不符 4 类高频问题提供卡片内「一键修复」按钮；修改单据后若存在旧 AI 建议立即给出「重新复核 / 清空」提示条；补全 `entryPort` / `containerNo` / `marksAndRemarks` 定位属性；右侧审单区底部增加 `pb-20` 安全留白并优化「问老师傅」悬浮球位置，彻底消除遮挡；
  2. **口岸应急演练与全站页面 UI 精修（`CrisisDrillLab.tsx` + `HsQuizLab.tsx` + `LearningMap.tsx` + `TrainingLab.tsx`）**：
     - 重构「口岸突发应急情景演练」：扩宽画布至 `max-w-6xl`、去掉侧栏下多余的「返回学习地图」按钮、左侧 10 场景完整一屏平铺彻底消灭丑陋内部滚动条、右侧等高对齐并增加演练提示与底部「上一场景 / 下一场景」导航栏消灭惨白空洞；
     - 同步优化「HS 归类快训营」画布宽度与顶栏、更新首页路径二卡片三步文案、加固全站深色按钮 `text-white!` 高对比；
  3. **此前同日落地底座**：智能自动折叠侧边栏（常规页 224px 一级直达 / 工作台与练单台自动折叠 64px 图标条）、台账顶部「一步直出照抄底稿」极速拖放区、免费本地 RapidOCR + DeepSeek 三单合一、全站 HTTP 剪贴板兜底、8,972 条 2026 全量中国海关税则库；
  4. **质量基线与清场**：云端 `npx tsc --noEmit` + **7 套件 38/38 自动化测试** + 生产前后端构建 + 线上真实浏览器全页面及真实 DeepSeek AI 复核实测全绿（0 报错、0 异常请求、0 横向溢出、0 遮挡），临时测试账号与测试单据已全部清场，同机算力撮合平台（`3080` 端口）零干扰。
- **目前正好停在这一步（下一步直接从这里接续）**：
  - **界面排版、智能侧栏、审单去重/AI 反误判与真单一条直线工作流已全部打磨成型**，下一步直接投入真实业务：
    1. 用公司真实收到的发票、箱单、提单（拍照图/扫描 PDF/Excel 均可）在左侧「真单台账 · 识单」顶部极速区直接拖入实跑；
    2. 首次申报的新商品点「查 10 位/监管」核对后一键收录进公司 10 位库；
    3. 正式纯内部使用时按需在左侧「团队管理」中关闭「开放访客自助注册」；未来域名办妥阿里云备案后 1 分钟升 HTTPS；
    4. 本机继续保持零多余文件（不留 `node_modules` / `dist` / `.env.deploy`），全部代码与记忆保持在 Git 上。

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
