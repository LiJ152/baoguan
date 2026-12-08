import { AppSettings, Declaration } from '@shared/types/index.js';

export interface DefaultCompanyProfile {
  domesticConsignee: string;
  domesticCreditCode: string;
  entryPort: string;
  transportMode?: string;
}

const STORAGE_PREFIX = 'tg_my_company_defaults_v1_';

export function loadMyDefaultCompany(
  userId?: string,
  settings?: AppSettings | null
): DefaultCompanyProfile {
  if (userId) {
    try {
      const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DefaultCompanyProfile>;
        if (parsed.domesticConsignee || parsed.domesticCreditCode || parsed.entryPort || parsed.transportMode) {
          return {
            domesticConsignee: String(parsed.domesticConsignee || '').trim(),
            domesticCreditCode: String(parsed.domesticCreditCode || '').trim().toUpperCase(),
            entryPort: String(parsed.entryPort || settings?.defaultEntryPort || '2200 上海海关').trim(),
            transportMode: String(parsed.transportMode || '公路运输').trim(),
          };
        }
      }
    } catch {
      // ignore
    }
  }

  const firstDomestic = settings?.companyProfiles?.find(
    (c) => c.role === 'domestic' && c.name?.trim()
  );
  return {
    domesticConsignee: firstDomestic?.name?.trim() || '',
    domesticCreditCode: firstDomestic?.creditCode?.trim().toUpperCase() || '',
    entryPort: settings?.defaultEntryPort || '2200 上海海关',
    transportMode: '公路运输',
  };
}

export function saveMyDefaultCompany(userId: string, profile: DefaultCompanyProfile): void {
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${userId}`,
      JSON.stringify({
        domesticConsignee: profile.domesticConsignee.trim(),
        domesticCreditCode: profile.domesticCreditCode.trim().toUpperCase(),
        entryPort: profile.entryPort.trim(),
        transportMode: (profile.transportMode || '公路运输').trim(),
      })
    );
  } catch {
    // ignore
  }
}

export function hasSavedPersonalCompany(userId?: string): boolean {
  if (!userId) return false;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<DefaultCompanyProfile>;
    return Boolean(parsed.domesticConsignee?.trim());
  } catch {
    return false;
  }
}

/**
 * 为第一次打开真单台账的新人生成 1 票完整仿真体验样单（含三单核对基准和 3 个经典小错），
 * 方便 30 秒上手体验「4 步导航条 → 一键修错 → 老师傅教改 → 单一窗口照抄底稿」。
 */
export function buildDemoSampleDeclarationPayload(
  defaults: DefaultCompanyProfile
): Partial<Declaration> {
  const today = new Date().toISOString().slice(0, 10);
  const domesticName = defaults.domesticConsignee || '上海启航精密机电有限公司（体验示例）';
  const domesticCode = defaults.domesticCreditCode || '91310115MA1K48921X';
  const entryPort = defaults.entryPort || '2200 上海海关';

  return {
    direction: 'import',
    status: 'auditing',
    entryPort,
    declarePort: entryPort,
    importExportDate: today,
    declareDate: today,
    domesticConsignee: domesticName,
    domesticCreditCode: domesticCode,
    consumptionUnit: domesticName,
    overseasConsignor: 'SIEMENS INDUSTRIAL AUTOMATION GMBH',
    tradeMode: '一般贸易',
    levyNature: '一般征税',
    transportMode: '水路运输',
    vesselName: 'COSCO SHIPPING UNIVERSE / 052E',
    blNo: 'COSU6398210450',
    contractNo: 'PO-2026-DE089',
    tradeCountry: '德国',
    originOrDestCountry: '德国',
    portOfLoadingOrDest: '汉堡港 (HAMBURG)',
    incoterm: 'FOB',
    currency: 'EUR',
    exchangeRate: 7.82,
    freightMark: '3',
    freight: 1180,
    freightCurrency: 'EUR',
    insuranceMark: '1',
    insurance: 0,
    insuranceCurrency: 'EUR',
    otherFeeMark: '3',
    otherFee: 0,
    otherFeeCurrency: 'EUR',
    packages: 5,
    packageType: '天然木箱',
    grossWeight: 685,
    netWeight: 620,
    containerNo: 'CSNU7124890',
    marksAndRemarks: 'N/M',
    crossCheck: {
      invoice: {
        totalAmount: 22700,
        currency: 'EUR',
        packages: 5,
        grossWeight: 690,
        netWeight: 620,
      },
      packingList: {
        packages: 5,
        grossWeight: 690,
        netWeight: 620,
      },
      billOfLading: {
        blNo: 'COSU6398210450',
        packages: 5,
        grossWeight: 690,
      },
    },
    items: [
      {
        id: 'demo-item-1',
        itemNo: 1,
        hsCode: '8501520000',
        name: '工业交流伺服电机',
        enName: 'INDUSTRIAL AC SERVO MOTOR',
        specModel:
          '4:境外品牌(其他)|3:不适用于进口报关单|工业自动化驱动用|交流多相伺服电动机|3.5KW|SIEMENS|1FK7083-2AF71',
        qty: 10,
        unit: '台',
        legalQty1: 10,
        legalUnit1: '台',
        unitPrice: 1640,
        totalPrice: 16400,
        currency: 'EUR',
        netWeight: 380,
        originCountry: '德国',
        destinationCountry: '中国',
        dutyMode: '照章征税',
        mfnDutyRate: 5,
        vatRate: 13,
        consumptionTaxMode: 'none',
        consumptionTaxRate: 0,
        regulatoryConditions: 'A',
        quarantineCategories: 'M',
      },
      {
        id: 'demo-item-2',
        itemNo: 2,
        hsCode: '8483409000',
        name: '精密行星减速机',
        enName: 'PRECISION PLANETARY GEARBOX',
        specModel:
          '4:境外品牌(其他)|3:不适用于进口报关单|伺服电机配套减速用|行星齿轮减速机|NEUGART|PLE080-010',
        qty: 20,
        unit: '台',
        legalQty1: 240,
        legalUnit1: '千克',
        unitPrice: 315,
        totalPrice: 6350,
        currency: 'EUR',
        netWeight: 240,
        originCountry: '德国',
        destinationCountry: '中国',
        dutyMode: '照章征税',
        mfnDutyRate: 8,
        vatRate: 13,
        consumptionTaxMode: 'none',
        consumptionTaxRate: 0,
        regulatoryConditions: '',
        quarantineCategories: '',
      },
    ],
  };
}
