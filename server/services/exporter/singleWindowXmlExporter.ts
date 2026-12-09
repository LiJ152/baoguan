import { Declaration, FeeMark, Incoterm } from '../../../shared/types/index.js';

function escapeXml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function tag(name: string, val: unknown, indent = '    '): string {
  return `${indent}<${name}>${escapeXml(val)}</${name}>`;
}

function mapTransportModeCode(mode: string): string {
  const m = (mode || '').trim();
  if (m.includes('公路') || m.includes('汽车') || m.includes('陆运')) return '4';
  if (m.includes('铁路')) return '3';
  if (m.includes('水路') || m.includes('海运')) return '2';
  if (m.includes('航空') || m.includes('空运')) return '5';
  if (m.includes('邮件')) return '6';
  return '9';
}

function mapTradeModeCode(tradeMode: string): string {
  const match = (tradeMode || '').match(/(\d{4})/);
  if (match) return match[1];
  if ((tradeMode || '').includes('边境小额')) return '0139';
  if ((tradeMode || '').includes('市场采购')) return '1039';
  if ((tradeMode || '').includes('9610')) return '9610';
  if ((tradeMode || '').includes('9710')) return '9710';
  if ((tradeMode || '').includes('9810')) return '9810';
  if ((tradeMode || '').includes('进料')) return '0615';
  if ((tradeMode || '').includes('来料')) return '0214';
  return '0110';
}

function mapIncotermCode(incoterm: Incoterm | string): string {
  switch ((incoterm || '').toUpperCase()) {
    case 'CIF':
      return '1';
    case 'CFR':
      return '2';
    case 'FOB':
      return '3';
    case 'EXW':
      return '7';
    case 'FCA':
      return '3';
    case 'DDP':
    case 'DAP':
      return '1';
    default:
      return '3';
  }
}

function mapCurrencyCode(currency: string): string {
  const map: Record<string, string> = {
    USD: '502',
    CNY: '142',
    RMB: '142',
    EUR: '300',
    HKD: '110',
    JPY: '116',
    GBP: '303',
    AUD: '601',
    CAD: '501',
    KRW: '133',
    SGD: '132',
    TWD: '143',
    RUB: '344',
    VND: '141',
    THB: '136',
    MYR: '122',
  };
  return map[(currency || 'USD').toUpperCase()] || '502';
}

function mapPackageTypeCode(pkg: string): string {
  const p = (pkg || '').trim();
  if (p.includes('纸') || p.includes('纤维')) return '22';
  if (p.includes('天然木箱') || p.includes('实木箱')) return '23';
  if (p.includes('胶合板') || p.includes('再生木')) return '29';
  if (p.includes('托盘') || p.includes('栈板')) return '92';
  if (p.includes('袋')) return '06';
  if (p.includes('桶')) return '32';
  if (p.includes('散装')) return '00';
  if (p.includes('裸装')) return '01';
  return '99';
}

function mapDutyModeCode(dutyMode: string): string {
  const d = (dutyMode || '').trim();
  if (d.includes('全免')) return '3';
  if (d.includes('保税') || d.includes('特案')) return '4';
  if (d.includes('协定') || d.includes('特惠')) return '1';
  return '1'; // 照章征税
}

function formatCustomsDate(dateStr?: string): string {
  const digits = (dateStr || '').replace(/\D/g, '');
  if (digits.length >= 8) return digits.slice(0, 8);
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

function formatFeeMark(mark?: FeeMark): string {
  return mark === '1' || mark === '2' || mark === '3' ? mark : '3';
}

/**
 * 生成中国国际贸易单一窗口标准货物申报导入 XML 报文（UTF-8）。
 * 可直接在单一窗口客户端「货物申报 -> 报关单导入」或口岸报关行预录入系统导入，避免逐格手工照抄。
 */
export function exportSingleWindowXml(declaration: Declaration): string {
  const isExport = declaration.direction === 'export';
  const ieFlag = isExport ? 'E' : 'I';
  const trafModeCode = mapTransportModeCode(declaration.transportMode);
  const tradeModeCode = mapTradeModeCode(declaration.tradeMode);
  const transModeCode = mapIncotermCode(declaration.incoterm);
  const wrapTypeCode = mapPackageTypeCode(declaration.packageType);
  const declCurrencyCode = mapCurrencyCode(declaration.currency);
  const promiseItmes = `${declaration.specialRelationshipConfirm ? '1' : '0'}${declaration.priceImpactConfirm ? '1' : '0'}${declaration.royaltyConfirm ? '1' : '0'}`;

  const decHeadLines = [
    tag('SeqNo', declaration.internalNo || declaration.id),
    tag('IEFlag', ieFlag),
    tag('Type', 'M'),
    tag('CustomMaster', declaration.declarePort || declaration.entryPort),
    tag('IEPort', declaration.entryPort || declaration.declarePort),
    tag('IEDate', formatCustomsDate(declaration.importExportDate)),
    tag('DDate', formatCustomsDate(declaration.declareDate)),
    tag('TradeCoScc', declaration.domesticCreditCode),
    tag('TradeName', declaration.domesticConsignee),
    tag('OwnerName', declaration.consumptionUnit || declaration.domesticConsignee),
    tag('OverseasConsignorEname', declaration.overseasConsignor),
    tag('TrafMode', trafModeCode),
    tag('TrafModeName', declaration.transportMode),
    tag('TrafName', declaration.vesselName),
    tag('BillNo', declaration.blNo),
    tag('TradeMode', tradeModeCode),
    tag('TradeModeName', declaration.tradeMode),
    tag('CutMode', declaration.levyNature || '一般征税'),
    tag('ContrNo', declaration.contractNo),
    tag('TradeAreaCode', declaration.tradeCountry),
    tag('TradeCountry', declaration.originOrDestCountry),
    tag('DistinatePort', declaration.portOfLoadingOrDest),
    tag('TransMode', transModeCode),
    tag('FeeMark', declaration.freight > 0 ? formatFeeMark(declaration.freightMark) : ''),
    tag('FeeRate', declaration.freight > 0 ? declaration.freight : ''),
    tag('FeeCurr', declaration.freight > 0 ? mapCurrencyCode(declaration.freightCurrency || declaration.currency) : ''),
    tag('InsurMark', declaration.insurance > 0 ? formatFeeMark(declaration.insuranceMark) : ''),
    tag('InsurRate', declaration.insurance > 0 ? declaration.insurance : ''),
    tag('InsurCurr', declaration.insurance > 0 ? mapCurrencyCode(declaration.insuranceCurrency || declaration.currency) : ''),
    tag('OtherMark', declaration.otherFee > 0 ? formatFeeMark(declaration.otherFeeMark) : ''),
    tag('OtherRate', declaration.otherFee > 0 ? declaration.otherFee : ''),
    tag('OtherCurr', declaration.otherFee > 0 ? mapCurrencyCode(declaration.otherFeeCurrency || declaration.currency) : ''),
    tag('PackNo', declaration.packages),
    tag('WrapType', wrapTypeCode),
    tag('WrapTypeName', declaration.packageType),
    tag('GrossWet', Number(declaration.grossWeight || 0).toFixed(4)),
    tag('NetWt', Number(declaration.netWeight || 0).toFixed(4)),
    tag('PromiseItmes', promiseItmes),
    tag('MarkNo', declaration.marksAndRemarks || 'N/M'),
    tag('NoteS', declaration.containerNo ? `集装箱/挂车号:${declaration.containerNo}` : ''),
  ];

  const decListsXml = (declaration.items || [])
    .map((item, idx) => {
      const cleanHs = String(item.hsCode || '').replace(/\D/g, '');
      const itemCurrCode = mapCurrencyCode(item.currency || declaration.currency);
      const itemLines = [
        tag('GNo', item.itemNo || idx + 1, '      '),
        tag('CodeTS', cleanHs, '      '),
        tag('GName', item.name, '      '),
        tag('GModel', item.specModel, '      '),
        tag('GQty', Number(item.qty || 0), '      '),
        tag('GUnit', item.unit, '      '),
        tag('DeclPrice', Number(item.unitPrice || 0).toFixed(4), '      '),
        tag('DeclTotal', Number(item.totalPrice || 0).toFixed(2), '      '),
        tag('TradeCurr', itemCurrCode || declCurrencyCode, '      '),
        tag('TradeCurrName', item.currency || declaration.currency, '      '),
        tag('FirstQty', Number(item.legalQty1 || item.qty || 0), '      '),
        tag('FirstUnit', item.legalUnit1 || item.unit, '      '),
        tag('SecondQty', item.legalQty2 ? Number(item.legalQty2) : '', '      '),
        tag('SecondUnit', item.legalUnit2 || '', '      '),
        tag('OriginCountry', item.originCountry || (isExport ? '中国' : declaration.originOrDestCountry), '      '),
        tag('DestinationCountry', item.destinationCountry || (isExport ? declaration.originOrDestCountry : '中国'), '      '),
        tag('DutyMode', mapDutyModeCode(item.dutyMode), '      '),
        tag('DutyModeName', item.dutyMode || '照章征税', '      '),
      ];
      return `    <DecList>\n${itemLines.join('\n')}\n    </DecList>`;
    })
    .join('\n');

  const containerBlock = declaration.containerNo?.trim()
    ? `  <DecContainers>\n    <DecContainer>\n${tag('ContainerId', declaration.containerNo.trim(), '      ')}\n    </DecContainer>\n  </DecContainers>\n`
    : '';

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<DecMessage version="1.0" generator="TongguanAcademy-SingleWindow-XML">',
    '  <DecHead>',
    ...decHeadLines,
    '  </DecHead>',
    '  <DecLists>',
    decListsXml,
    '  </DecLists>',
    `${containerBlock}</DecMessage>`,
    '',
  ].join('\n');
}
