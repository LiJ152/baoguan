import React from 'react';
import { X, Printer, FileSpreadsheet } from 'lucide-react';
import { Declaration } from '@shared/types/index.js';
import { calculateDeclarationTaxes } from '@shared/tax/taxCalculator.js';

interface DraftPreviewModalProps {
  open: boolean;
  declaration: Declaration;
  onClose: () => void;
  onExportExcel: () => void;
}

export const DraftPreviewModal: React.FC<DraftPreviewModalProps> = ({
  open,
  declaration,
  onClose,
  onExportExcel,
}) => {
  if (!open) return null;

  const isImport = declaration.direction === 'import';
  const isRoad = (declaration.transportMode || '').includes('公路');
  const isRail = (declaration.transportMode || '').includes('铁路');
  const tax = calculateDeclarationTaxes(declaration, { autoEstimateInsurance: true });
  const totalForeign = declaration.items.reduce((s, it) => s + (Number(it.totalPrice) || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <div className="w-full max-w-6xl bg-white rounded-xl shadow-2xl border border-slate-200 flex flex-col max-h-[94vh]">
        {/* 弹窗顶栏（不参与打印） */}
        <div className="no-print flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 rounded-t-xl">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              海关{isImport ? '进口' : '出口'}货物报关单（核对草单）
            </h3>
            <p className="text-xs text-slate-700">
              可直接打印或选择浏览器打印里的「另存为 PDF」，发给客户确认签字
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
            >
              <FileSpreadsheet className="w-4 h-4" /> 导出成套口岸单证包 Excel
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm"
            >
              <Printer className="w-4 h-4" /> 打印 / 另存 PDF
            </button>
            <button
              onClick={onClose}
              aria-label="关闭草单预览"
              className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-200/70 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 正式海关报关单标准表格排版区域 */}
        <div className="p-6 overflow-y-auto flex-1 bg-slate-100/70">
          <div
            id="customs-draft-printable"
            className="bg-white mx-auto p-6 shadow-sm border border-slate-300 text-slate-900 text-xs leading-snug"
          >
            <div className="text-center mb-3">
              <h1 className="text-lg font-bold tracking-widest">
                中华人民共和国海关{isImport ? '进口' : '出口'}货物报关单（草单）
              </h1>
              <div className="flex justify-between text-xs text-slate-600 mt-1.5 px-1">
                <span>内部业务编号：{declaration.internalNo || '-'}</span>
                <span>预录入编号：草单核对版（非正式申报回执）</span>
                <span>申报日期：{declaration.declareDate || '-'}</span>
              </div>
            </div>

            {/* 表头网格 */}
            <table className="w-full border-collapse border border-slate-800 table-fixed">
              <tbody>
                <tr>
                  <td className="border border-slate-700 p-1.5 w-1/4">
                    <div className="text-xs text-slate-700">境内收发货人</div>
                    <div className="font-semibold mt-0.5">{declaration.domesticConsignee || '-'}</div>
                    <div className="text-xs font-mono text-slate-600">
                      信用代码：{declaration.domesticCreditCode || '-'}
                    </div>
                  </td>
                  <td className="border border-slate-700 p-1.5 w-1/4">
                    <div className="text-xs text-slate-700">{isImport ? '进境关别' : '出境关别'}</div>
                    <div className="font-medium mt-0.5">{declaration.entryPort || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5 w-1/4">
                    <div className="text-xs text-slate-700">{isImport ? '进口日期' : '出口日期'}</div>
                    <div className="font-medium mt-0.5">{declaration.importExportDate || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5 w-1/4">
                    <div className="text-xs text-slate-700">申报地海关</div>
                    <div className="font-medium mt-0.5">{declaration.declarePort || '-'}</div>
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">境外收发货人</div>
                    <div className="font-medium mt-0.5 break-words">{declaration.overseasConsignor || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">运输方式</div>
                    <div className="font-medium mt-0.5">{declaration.transportMode || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">
                      {isRoad ? '车牌号 / 跨境车次' : isRail ? '班列车次 / 车皮号' : '运输工具名称及航次号'}
                    </div>
                    <div className="font-medium mt-0.5">{declaration.vesselName || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">
                      {isRoad ? '公路舱单 / 载货清单号 / CMR' : isRail ? '铁路运单号' : '提运单号'}
                    </div>
                    <div className="font-semibold font-mono mt-0.5">{declaration.blNo || '-'}</div>
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">
                      {isImport ? '消费使用单位' : '生产销售单位'}
                    </div>
                    <div className="font-medium mt-0.5">
                      {declaration.consumptionUnit || declaration.domesticConsignee || '-'}
                    </div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">监管方式</div>
                    <div className="font-medium mt-0.5">{declaration.tradeMode || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">征免性质</div>
                    <div className="font-medium mt-0.5">{declaration.levyNature || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">合同协议号</div>
                    <div className="font-medium font-mono mt-0.5">{declaration.contractNo || '-'}</div>
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">贸易国（地区）</div>
                    <div className="font-medium mt-0.5">{declaration.tradeCountry || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">
                      {isImport ? '启运国（地区）' : '运抵国（地区）'}
                    </div>
                    <div className="font-medium mt-0.5">{declaration.originOrDestCountry || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">
                      {isImport ? (isRoad ? '境外起运口岸' : '经停港/装货港') : isRoad ? '境外目的地/口岸' : '指运港'}
                    </div>
                    <div className="font-medium mt-0.5">{declaration.portOfLoadingOrDest || '-'}</div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">{isRoad ? '挂车号 / 柜号' : '集装箱号'}</div>
                    <div className="font-medium font-mono mt-0.5">{declaration.containerNo || '-'}</div>
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">包装种类 / 件数</div>
                    <div className="font-medium mt-0.5">
                      {declaration.packageType || '-'} / <strong>{declaration.packages}</strong> 件
                    </div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">毛重(千克) / 净重(千克)</div>
                    <div className="font-medium mt-0.5">
                      毛重 <strong>{declaration.grossWeight}</strong> / 净重 <strong>{declaration.netWeight}</strong>
                    </div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">成交方式 / 币制</div>
                    <div className="font-semibold mt-0.5">
                      {declaration.incoterm} · {declaration.currency}（汇率 {declaration.exchangeRate}）
                    </div>
                  </td>
                  <td className="border border-slate-700 p-1.5">
                    <div className="text-xs text-slate-700">运费 / 保费 / 杂费</div>
                    <div className="font-medium mt-0.5">
                      运:{declaration.freight || 0} / 保:{declaration.insurance || 0} / 杂:{declaration.otherFee || 0}
                    </div>
                  </td>
                </tr>
                <tr>
                  <td colSpan={4} className="border border-slate-700 p-1.5">
                    <span className="text-xs text-slate-700 mr-2">标记唛码及备注：</span>
                    <span>{declaration.marksAndRemarks || 'N/M'}</span>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* 商品明细表 */}
            <table className="w-full border-collapse border-x border-b border-slate-800 mt-0">
              <thead>
                <tr className="bg-slate-100 text-xs">
                  <th className="border border-slate-700 p-1.5 w-10">项号</th>
                  <th className="border border-slate-700 p-1.5 w-24">商品编号</th>
                  <th className="border border-slate-700 p-1.5">商品名称及规格型号（规范申报要素）</th>
                  <th className="border border-slate-700 p-1.5 w-24">数量及单位</th>
                  <th className="border border-slate-700 p-1.5 w-24">单价 / 总价</th>
                  <th className="border border-slate-700 p-1.5 w-20">原产国</th>
                  <th className="border border-slate-700 p-1.5 w-20">最终目的国</th>
                  <th className="border border-slate-700 p-1.5 w-16">征免</th>
                </tr>
              </thead>
              <tbody>
                {declaration.items.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="border border-slate-700 p-1.5 text-center font-mono">{item.itemNo}</td>
                    <td className="border border-slate-700 p-1.5 font-mono font-semibold">
                      {item.hsCode || '-'}
                      {item.regulatoryConditions && (
                        <div className="text-xs text-amber-700 mt-0.5">监管:{item.regulatoryConditions}</div>
                      )}
                    </td>
                    <td className="border border-slate-700 p-1.5">
                      <div className="font-semibold">{item.name}</div>
                      <div className="text-xs text-slate-700 break-all mt-0.5">{item.specModel || '-'}</div>
                    </td>
                    <td className="border border-slate-700 p-1.5">
                      <div>
                        {item.qty} {item.unit}
                      </div>
                      <div className="text-xs text-slate-600">
                        法1: {item.legalQty1} {item.legalUnit1}
                      </div>
                      {item.legalQty2 ? (
                        <div className="text-xs text-slate-600">
                          法2: {item.legalQty2} {item.legalUnit2}
                        </div>
                      ) : null}
                    </td>
                    <td className="border border-slate-700 p-1.5 font-mono text-right">
                      <div>单: {Number(item.unitPrice).toFixed(2)}</div>
                      <div className="font-semibold">
                        总: {Number(item.totalPrice).toFixed(2)} {item.currency || declaration.currency}
                      </div>
                    </td>
                    <td className="border border-slate-700 p-1.5 text-center">{item.originCountry || '-'}</td>
                    <td className="border border-slate-700 p-1.5 text-center">{item.destinationCountry || '-'}</td>
                    <td className="border border-slate-700 p-1.5 text-center">{item.dutyMode || '照章征税'}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td colSpan={4} className="border border-slate-700 p-1.5 text-right">
                    商品合计总额（{declaration.currency}）：
                  </td>
                  <td className="border border-slate-700 p-1.5 font-mono text-right">
                    {totalForeign.toFixed(2)}
                  </td>
                  <td colSpan={3} className="border border-slate-700 p-1.5 text-xs font-normal">
                    {isImport
                      ? `参考税费合计：¥${tax.totalTax.toFixed(2)}（关 ¥${tax.totalDuty.toFixed(2)} + 增 ¥${tax.totalVat.toFixed(2)}${tax.totalConsumptionTax > 0 ? ` + 消 ¥${tax.totalConsumptionTax.toFixed(2)}` : ''}）`
                      : `参考离岸折合人民币：¥${tax.totalDutiableValueCny.toFixed(2)}`}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* 底部三项确认与签字栏 */}
            <div className="border-x border-b border-slate-800 p-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex gap-5">
                <span>特殊关系确认：{declaration.specialRelationshipConfirm ? '☑ 是' : '☐ 否'}</span>
                <span>价格影响确认：{declaration.priceImpactConfirm ? '☑ 是' : '☐ 否'}</span>
                <span>支付特许权使用费确认：{declaration.royaltyConfirm ? '☑ 是' : '☐ 否'}</span>
              </div>
              <div className="text-slate-600">
                客户核对签字/盖章：____________________　　日期：____年__月__日
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
