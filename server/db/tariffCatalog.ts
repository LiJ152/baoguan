import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  TariffCatalogEntry,
  TariffSearchResponse,
  TariffSectionStat,
} from '../../shared/types/index.js';

interface RawTariffRow {
  c: string; // 8位税则号
  n: string; // 中文品名
  h4: string; // 4位税目说明
  s: string; // 21大类名称
  m: number; // 最惠国关税率(%)
  v: number; // 增值税率(%)
  ct: number; // 消费税率(%)
  er: number | null; // 出口退税率(%)
  u: string; // 法定计量单位
  e: string; // 官方规范申报要素(分号分隔)
  b: string; // 2026税则出处页码
}

interface IndexedTariffItem {
  entry: TariffCatalogEntry;
  code8: string;
  chapter: string;
  nameLower: string;
  hs4Lower: string;
  searchBlob: string;
}

interface SynonymRule {
  aliases: string[]; // 一线外贸口语/俗称
  officialTerms?: string[]; // 税则官方常用关键词
  codePrefixes?: string[]; // 对应官方4/6/8位税目编码前缀
  label: string; // 展示给用户的官方税则说明
}

// 覆盖 90+ 高频外贸俗称 → 2026 中国海关税则官方术语与税目映射
const TARIFF_SYNONYM_RULES: SynonymRule[] = [
  // 酒水与食品农产品
  { aliases: ['红酒', '葡萄酒', '干红', '干白', '起泡酒', '香槟'], officialTerms: ['鲜葡萄酿造的酒'], codePrefixes: ['2204'], label: '鲜葡萄酿造的酒（税目 2204）' },
  { aliases: ['白酒', '茅台', '威士忌', '伏特加', '白兰地', '朗姆酒', '洋酒', '烈酒'], codePrefixes: ['2208'], label: '蒸馏酒及烈性酒（税目 2208）' },
  { aliases: ['啤酒'], codePrefixes: ['2203'], label: '麦芽酿造的啤酒（税目 2203）' },
  { aliases: ['咖啡豆', '咖啡粉', '速溶咖啡'], codePrefixes: ['0901', '21011'], label: '咖啡及咖啡制品（税目 0901/2101）' },
  { aliases: ['茶叶', '绿茶', '红茶', '乌龙茶', '普洱茶'], codePrefixes: ['0902'], label: '茶叶（税目 0902）' },
  { aliases: ['奶粉', '婴儿奶粉', '配方奶粉'], codePrefixes: ['0402', '190110'], label: '乳粉及婴幼儿配方食品（税目 0402/1901）' },
  { aliases: ['蜂蜜'], codePrefixes: ['0409'], label: '天然蜂蜜（税目 0409）' },
  { aliases: ['橄榄油'], codePrefixes: ['1509'], label: '橄榄油（税目 1509）' },
  { aliases: ['巧克力'], codePrefixes: ['1806'], label: '巧克力及含可可食品（税目 1806）' },
  { aliases: ['宠物粮', '猫粮', '狗粮', '宠物食品'], codePrefixes: ['230910'], label: '零售包装的狗食或猫食（税目 2309.10）' },
  { aliases: ['保健品', '膳食补充剂', '鱼油', '钙片'], codePrefixes: ['210690', '2936'], label: '未列名保健/营养食品与维生素（税目 2106/2936）' },
  { aliases: ['维生素', '维C', '维D'], codePrefixes: ['2936'], label: '维生素及其衍生物（税目 2936）' },
  // 新能源与电子数码
  { aliases: ['无人机', '航拍机', '多旋翼无人机', '植保无人机'], officialTerms: ['无人驾驶航空器'], codePrefixes: ['8806'], label: '无人驾驶航空器（税目 8806）' },
  { aliases: ['充电宝', '移动电源', '锂电池', '储能电池', '动力电池', '电芯'], codePrefixes: ['850760'], label: '锂离子蓄电池（税目 8507.60）' },
  { aliases: ['光伏板', '太阳能板', '光伏组件', '太阳能电池'], codePrefixes: ['854142', '854143'], label: '光电池及光伏组件（税目 8541.42/8541.43）' },
  { aliases: ['逆变器', '光伏逆变器', '储能逆变器', '电源适配器', '充电头', '开关电源'], codePrefixes: ['850440'], label: '静止式变流器/逆变器及电源（税目 8504.40）' },
  { aliases: ['充电桩', '汽车充电桩'], codePrefixes: ['850440', '853710'], label: '充电桩与电力控制配电装置（税目 8504.40/8537.10）' },
  { aliases: ['储能柜', '储能系统'], codePrefixes: ['850760', '850440'], label: '锂电储能系统与变流装置（税目 8507.60/8504.40）' },
  { aliases: ['芯片', '集成电路', 'IC', 'MCU', 'GPU', 'CPU', '处理器', '存储芯片'], codePrefixes: ['8542'], label: '集成电路（税目 8542）' },
  { aliases: ['手机', '智能手机'], codePrefixes: ['851713', '851714'], label: '智能手机及其他移动电话机（税目 8517.13/8517.14）' },
  { aliases: ['笔记本', '笔记本电脑', '平板电脑', '电脑', '台式机', '服务器', '显卡'], codePrefixes: ['8471', '847330'], label: '自动数据处理设备及部件（税目 8471/8473）' },
  { aliases: ['显示器', '显示屏', '液晶屏', 'LED屏', '电视机'], codePrefixes: ['8528'], label: '监视器、投影机及电视接收装置（税目 8528）' },
  { aliases: ['耳机', '蓝牙耳机', '耳塞', '头戴耳机'], codePrefixes: ['851830'], label: '耳机、耳塞机（税目 8518.30）' },
  { aliases: ['音箱', '蓝牙音箱', '喇叭', '扬声器'], codePrefixes: ['85182'], label: '扬声器/音箱（税目 8518.2）' },
  { aliases: ['摄像头', '监控摄像头', '行车记录仪', '运动相机', '数码相机'], codePrefixes: ['85258'], label: '电视摄像机、数字照相机及视频摄录一体机（税目 8525.8）' },
  { aliases: ['路由器', '交换机', '光猫', '基站'], codePrefixes: ['851762'], label: '通信路由与数据收发转换设备（税目 8517.62）' },
  { aliases: ['数据线', '充电线', '电缆', '电线', '线束'], codePrefixes: ['8544'], label: '绝缘电线、电缆及线束（税目 8544）' },
  { aliases: ['电路板', 'PCB', '线路板', 'PCBA'], codePrefixes: ['8534', '8537'], label: '印刷电路（税目 8534）' },
  { aliases: ['智能手表', '运动手环', '手环'], codePrefixes: ['851762', '9102'], label: '可穿戴通信设备与电子表（税目 8517.62/9102）' },
  // 机电与工业装备
  { aliases: ['伺服电机', '步进电机', '电机', '马达', '电动机'], codePrefixes: ['8501'], label: '电动机及发电机（税目 8501）' },
  { aliases: ['变频器'], codePrefixes: ['850440'], label: '静止式变流器/变频器（税目 8504.40）' },
  { aliases: ['减速机', '齿轮箱', '变速箱'], codePrefixes: ['848340'], label: '齿轮及齿轮传动装置/减速机（税目 8483.40）' },
  { aliases: ['PLC', '控制器', '控制柜', '配电柜', '配电箱'], codePrefixes: ['8537'], label: '电气控制与配电盘/柜（税目 8537）' },
  { aliases: ['传感器', '光电传感器', '温度传感器', '压力传感器'], codePrefixes: ['9025', '9026', '9031', '8541'], label: '测量/检验传感器与仪表（税目 9025/9026/9031）' },
  { aliases: ['激光切割机', '激光打标机', '激光焊接机'], codePrefixes: ['845611', '8515'], label: '激光加工机床及焊接设备（税目 8456.11/8515）' },
  { aliases: ['3D打印机', '3d打印机', '增材制造'], codePrefixes: ['8485'], label: '增材制造机器/3D打印机（税目 8485）' },
  { aliases: ['注塑机', '挤出机', '吹塑机'], codePrefixes: ['8477'], label: '橡胶或塑料加工机器（税目 8477）' },
  { aliases: ['数控机床', '加工中心', '车床', '铣床', 'CNC'], codePrefixes: ['8457', '8458', '8459'], label: '金属切削加工中心、车床与铣床（税目 8457-8459）' },
  { aliases: ['工业机器人', '机械臂', '机械手'], codePrefixes: ['847950', '842890'], label: '未列名工业机器人及搬运机械（税目 8479.50/8428.90）' },
  { aliases: ['挖掘机', '铲车', '装载机', '推土机'], codePrefixes: ['8429'], label: '推土机、装载机及挖掘机（税目 8429）' },
  { aliases: ['叉车'], codePrefixes: ['8427'], label: '叉车及装有升降装置的工作车（税目 8427）' },
  { aliases: ['空压机', '压缩机'], codePrefixes: ['8414'], label: '空气泵及气体压缩机（税目 8414）' },
  { aliases: ['水泵', '离心泵', '液压泵', '计量泵'], codePrefixes: ['8413'], label: '液体泵（税目 8413）' },
  { aliases: ['阀门', '电磁阀', '球阀', '截止阀', '安全阀'], codePrefixes: ['8481'], label: '龙头、旋塞、阀门及类似装置（税目 8481）' },
  { aliases: ['轴承', '滚珠轴承', '滚子轴承'], codePrefixes: ['8482'], label: '滚动轴承（税目 8482）' },
  { aliases: ['螺丝', '螺栓', '螺母', '垫圈', '紧固件'], codePrefixes: ['7318'], label: '钢铁制螺钉、螺栓、螺母及垫圈（税目 7318）' },
  { aliases: ['模具', '注塑模', '冲压模'], codePrefixes: ['8480', '8207'], label: '型模及冲压模具（税目 8480/8207）' },
  // 汽车及交通工具
  { aliases: ['新能源车', '电动车', '纯电动汽车', '电车'], codePrefixes: ['870380', '870360'], label: '仅装有驱动电动机/插电混动载人车辆（税目 8703.80/8703.60）' },
  { aliases: ['汽车', '小汽车', '越野车', 'SUV'], codePrefixes: ['8703'], label: '载人机动车辆（税目 8703）' },
  { aliases: ['轮胎', '汽车轮胎', '橡胶轮胎'], codePrefixes: ['4011'], label: '新的充气橡胶轮胎（税目 4011）' },
  { aliases: ['刹车片', '制动器', '轮毂', '减震器', '汽车配件', '汽配'], codePrefixes: ['8708'], label: '机动车辆零件、附件（税目 8708）' },
  { aliases: ['自行车', '山地车', '公路车', '电动自行车'], codePrefixes: ['8712', '871160'], label: '非机动脚踏车及电动两轮车（税目 8712/8711.60）' },
  // 纺织鞋服、箱包与家居小家电
  { aliases: ['羽绒服', '棉服', '外套', '夹克', '冲锋衣'], codePrefixes: ['6201', '6202', '6101', '6102'], label: '大衣、防风衣及羽绒服装（税目 6201/6202）' },
  { aliases: ['T恤', 't恤', '短袖', '文化衫'], codePrefixes: ['6109'], label: '针织或钩编T恤衫、汗衫（税目 6109）' },
  { aliases: ['牛仔裤', '长裤', '西裤', '短裤'], codePrefixes: ['62034', '62046'], label: '男式/女式长裤及工装裤（税目 6203.4/6204.6）' },
  { aliases: ['运动鞋', '跑鞋', '篮球鞋', '皮鞋', '靴子', '拖鞋', '凉鞋'], codePrefixes: ['6402', '6403', '6404'], label: '鞋靴（税目 6402-6404）' },
  { aliases: ['行李箱', '拉杆箱', '箱包', '双肩包', '手提包', '钱包'], codePrefixes: ['4202'], label: '衣箱、提箱、背包及手提包（税目 4202）' },
  { aliases: ['太阳镜', '墨镜', '眼镜', '老花镜', '近视镜'], codePrefixes: ['9004'], label: '矫正视力、护目或其他用途眼镜（税目 9004）' },
  { aliases: ['手表', '机械表', '石英表'], codePrefixes: ['9101', '9102'], label: '手表（税目 9101/9102）' },
  { aliases: ['扫地机', '扫地机器人', '吸尘器', '洗地机'], codePrefixes: ['8508'], label: '真空吸尘器及清扫器具（税目 8508）' },
  { aliases: ['空气炸锅', '烤箱', '微波炉', '电饭煲', '咖啡机', '电热水壶', '吹风机', '电熨斗'], codePrefixes: ['8516'], label: '家用电热器具（税目 8516）' },
  { aliases: ['空调'], codePrefixes: ['8415'], label: '空气调节器（税目 8415）' },
  { aliases: ['冰箱', '冷柜'], codePrefixes: ['8418'], label: '冷藏箱、冷冻箱及制冷设备（税目 8418）' },
  { aliases: ['洗衣机'], codePrefixes: ['8450'], label: '家用或洗衣房用洗衣机（税目 8450）' },
  { aliases: ['加湿器', '空气净化器', '净水器', '滤芯'], codePrefixes: ['8421', '8509'], label: '液体/气体过滤净化及家用电动器具（税目 8421/8509）' },
  { aliases: ['保温杯', '水杯'], codePrefixes: ['9617', '7323'], label: '真空保温瓶/杯及餐厨器具（税目 9617/7323）' },
  { aliases: ['沙发', '座椅', '办公椅', '电竞椅'], codePrefixes: ['9401'], label: '坐具及其零件（税目 9401）' },
  { aliases: ['床垫', '枕头', '被子', '床上用品'], codePrefixes: ['9404'], label: '弹簧床垫及寝具用品（税目 9404）' },
  { aliases: ['家具', '书桌', '衣柜', '餐桌'], codePrefixes: ['9403'], label: '其他家具及其零件（税目 9403）' },
  { aliases: ['玩具', '积木', '毛绒玩具', '玩偶', '遥控车'], codePrefixes: ['9503'], label: '玩具、智力玩具及微缩模型（税目 9503）' },
  { aliases: ['纸尿裤', '尿不湿', '卫生巾'], codePrefixes: ['9619'], label: '卫生巾、婴儿尿布及类似卫生用品（税目 9619）' },
  // 医疗美妆与化工材料
  { aliases: ['口罩', '医用口罩', 'N95', 'KN95'], codePrefixes: ['630790'], label: '其他纺织材料制成品/口罩（税目 6307.90）' },
  { aliases: ['B超', 'b超', '超声仪', '彩超', '心电图机', '血压计', '呼吸机', '医疗器械'], codePrefixes: ['9018', '9019'], label: '医疗、外科、牙科或兽医用仪器器具（税目 9018/9019）' },
  { aliases: ['体温计', '额温枪'], codePrefixes: ['90251'], label: '温度计及高温计（税目 9025.1）' },
  { aliases: ['化妆品', '护肤品', '面膜', '面霜', '精华液', '防晒霜', '口红', '唇膏', '粉底', '眼影'], codePrefixes: ['3304'], label: '美容品、化妆品及护肤品（税目 3304）' },
  { aliases: ['香水', '花露水'], codePrefixes: ['3303'], label: '香水及花露水（税目 3303）' },
  { aliases: ['洗发水', '护发素', '沐浴露', '洗面奶', '香皂'], codePrefixes: ['3305', '3401'], label: '护发品及洁肤皂液（税目 3305/3401）' },
  { aliases: ['牙膏', '漱口水'], codePrefixes: ['3306'], label: '口腔及牙齿清洁剂（税目 3306）' },
  { aliases: ['塑料颗粒', '聚乙烯', 'PE', '聚丙烯', 'PP', 'ABS', 'PVC'], codePrefixes: ['3901', '3902', '3903', '3904'], label: '初级形状塑料聚合物（税目 3901-3904）' },
  { aliases: ['胶水', '粘合剂', '结构胶', '热熔胶'], codePrefixes: ['3506'], label: '调制胶及粘合剂（税目 3506）' },
  { aliases: ['油漆', '涂料', '清漆'], codePrefixes: ['3208', '3209'], label: '油漆及清漆（税目 3208/3209）' },
  { aliases: ['润滑油', '机油', '齿轮油'], codePrefixes: ['271019'], label: '润滑油及重油制品（税目 2710.19）' },
];

let cachedItems: IndexedTariffItem[] | null = null;
let cachedByCode8: Map<string, TariffCatalogEntry> | null = null;
let cachedSections: TariffSectionStat[] | null = null;

function resolveDataFilePath(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(currentDir, 'tariff2026.json.gz'),
    path.resolve(process.cwd(), 'server/db/tariff2026.json.gz'),
    path.resolve(process.cwd(), 'dist/server/db/tariff2026.json.gz'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未找到 2026 全量海关税则数据包 tariff2026.json.gz');
}

function parseElements(raw: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[;；\n]+/)
    .map((s) => s.replace(/^\d+[.、:：\s]*/, '').trim())
    .filter(Boolean);
}

function ensureLoaded(): {
  items: IndexedTariffItem[];
  byCode8: Map<string, TariffCatalogEntry>;
  sections: TariffSectionStat[];
} {
  if (cachedItems && cachedByCode8 && cachedSections) {
    return { items: cachedItems, byCode8: cachedByCode8, sections: cachedSections };
  }

  const filePath = resolveDataFilePath();
  const gz = fs.readFileSync(filePath);
  const rawList = JSON.parse(zlib.gunzipSync(gz).toString('utf8')) as RawTariffRow[];

  const items: IndexedTariffItem[] = [];
  const byCode8 = new Map<string, TariffCatalogEntry>();
  const sectionCounts = new Map<string, number>();

  for (const row of rawList) {
    const code8 = String(row.c || '').replace(/\D/g, '');
    if (code8.length !== 8) continue;
    const chapter = code8.slice(0, 2);
    const section = row.s || '其他税则分类';
    const entry: TariffCatalogEntry = {
      code8,
      formattedCode: `${code8.slice(0, 4)}.${code8.slice(4)}`,
      baseHsCode10: `${code8}00`,
      chapter,
      section,
      name: row.n || '',
      hs4Description: row.h4 || '',
      mfnDutyRate: Number(row.m) || 0,
      vatRate: Number(row.v) || 13,
      consumptionTaxRate: Number(row.ct) || 0,
      exportRebateRate: row.er === null || row.er === undefined ? null : Number(row.er),
      legalUnit1: row.u || '千克',
      declarationElements: parseElements(row.e || ''),
      basis: row.b || '2026年进出口税则',
    };

    const nameLower = entry.name.toLowerCase();
    const hs4Lower = entry.hs4Description.toLowerCase();
    const elementsText = entry.declarationElements.join(' ').toLowerCase();
    items.push({
      entry,
      code8,
      chapter,
      nameLower,
      hs4Lower,
      searchBlob: `${code8} ${entry.formattedCode} ${nameLower} ${hs4Lower} ${section.toLowerCase()} ${elementsText}`,
    });
    byCode8.set(code8, entry);
    sectionCounts.set(section, (sectionCounts.get(section) || 0) + 1);
  }

  const sections: TariffSectionStat[] = Array.from(sectionCounts.entries()).map(([section, count]) => ({
    section,
    count,
  }));

  cachedItems = items;
  cachedByCode8 = byCode8;
  cachedSections = sections;
  return { items, byCode8, sections };
}

export function getTariffCatalogTotal(): number {
  return ensureLoaded().items.length;
}

export function lookupTariffByHsCode(hsCode: string): TariffCatalogEntry | null {
  const digits = String(hsCode || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  const code8 = digits.slice(0, 8);
  return ensureLoaded().byCode8.get(code8) || null;
}

function matchSynonymRules(rawQ: string): {
  rules: SynonymRule[];
  matchedAlias: string;
} {
  const qLower = rawQ.toLowerCase().trim();
  if (!qLower) return { rules: [], matchedAlias: '' };
  const hitRules: SynonymRule[] = [];
  let firstAlias = '';

  for (const rule of TARIFF_SYNONYM_RULES) {
    for (const alias of rule.aliases) {
      const aLower = alias.toLowerCase();
      if (qLower === aLower || (aLower.length >= 2 && qLower.includes(aLower))) {
        hitRules.push(rule);
        if (!firstAlias) firstAlias = alias;
        break;
      }
    }
  }
  return { rules: hitRules, matchedAlias: firstAlias };
}

export function searchTariffCatalog(params: {
  q?: string;
  section?: string;
  chapter?: string;
  page?: number;
  pageSize?: number;
}): TariffSearchResponse {
  const { items, sections } = ensureLoaded();
  const rawQ = (params.q || '').trim();
  const section = (params.section || '').trim();
  const chapter = (params.chapter || '').replace(/\D/g, '').slice(0, 2);
  const pageSize = Math.min(Math.max(Number(params.pageSize) || 24, 1), 60);
  const requestedPage = Math.max(Number(params.page) || 1, 1);

  const digitsOnly = rawQ.replace(/[\s.-]/g, '');
  const isCodeQuery = /^\d{2,10}$/.test(digitsOnly);
  const normalizedCodePrefix = isCodeQuery ? digitsOnly.slice(0, 8) : '';
  const tokens = !isCodeQuery
    ? rawQ
        .toLowerCase()
        .split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  const { rules: synonymRules, matchedAlias } = !isCodeQuery
    ? matchSynonymRules(rawQ)
    : { rules: [], matchedAlias: '' };

  const synonymCodePrefixes = Array.from(
    new Set(synonymRules.flatMap((r) => r.codePrefixes || []))
  );
  const synonymTerms = Array.from(
    new Set(synonymRules.flatMap((r) => (r.officialTerms || []).map((t) => t.toLowerCase())))
  );

  const matched: Array<{ item: IndexedTariffItem; score: number }> = [];
  let hitBySynonym = false;

  for (const item of items) {
    if (section && section !== 'all' && item.entry.section !== section) continue;
    if (chapter && item.chapter !== chapter) continue;

    if (isCodeQuery) {
      if (item.code8 === normalizedCodePrefix) {
        matched.push({ item, score: 100 });
      } else if (item.code8.startsWith(normalizedCodePrefix)) {
        matched.push({ item, score: 80 });
      }
      continue;
    }

    if (tokens.length === 0) {
      matched.push({ item, score: 1 });
      continue;
    }

    let directMatch = true;
    for (const tk of tokens) {
      if (!item.searchBlob.includes(tk)) {
        directMatch = false;
        break;
      }
    }

    let synScore = 0;
    if (synonymCodePrefixes.some((p) => item.code8.startsWith(p))) {
      synScore = Math.max(synScore, 78);
    }
    if (synonymTerms.some((t) => item.searchBlob.includes(t))) {
      synScore = Math.max(synScore, 55);
    }

    if (!directMatch && synScore === 0) continue;

    const fullLower = rawQ.toLowerCase();
    let score = synScore;
    if (directMatch) {
      if (item.nameLower === fullLower) score = Math.max(score, 100);
      else if (item.nameLower.startsWith(fullLower)) score = Math.max(score, 85);
      else if (item.nameLower.includes(fullLower)) score = Math.max(score, 72);
      else if (tokens.every((tk) => item.nameLower.includes(tk))) score = Math.max(score, 58);
      else if (item.hs4Lower.includes(fullLower)) score = Math.max(score, 45);
      else score = Math.max(score, 25);
    } else {
      hitBySynonym = true;
    }

    matched.push({ item, score });
  }

  if (rawQ) {
    matched.sort((a, b) => b.score - a.score || a.item.code8.localeCompare(b.item.code8));
  }

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const start = (page - 1) * pageSize;
  const slice = matched.slice(start, start + pageSize).map((m) => m.item.entry);

  const matchedHint =
    synonymRules.length > 0 && (hitBySynonym || total > 0)
      ? `已按外贸俗称「${matchedAlias}」自动关联官方税则：${synonymRules
          .slice(0, 2)
          .map((r) => r.label)
          .join('、')}`
      : undefined;

  return {
    total,
    catalogTotal: items.length,
    page,
    pageSize,
    totalPages,
    sections,
    items: slice,
    matchedHint,
  };
}
