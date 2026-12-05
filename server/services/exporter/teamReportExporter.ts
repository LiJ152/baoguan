import ExcelJS from 'exceljs';
import { TRAINING_LESSONS } from '../../../shared/training/lessons.js';
import { getLessonProgress } from '../../db/database.js';
import { adminListUsersWithStats } from '../../db/userStore.js';

function formatLocalTime(iso?: string): string {
  if (!iso) return '从未登录';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', { hour12: false });
}

export async function exportTeamTrainingExcel(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = '通关学院';
  wb.created = new Date();

  const users = adminListUsersWithStats();

  // Sheet 1: 团队全员实训成绩汇总
  const summarySheet = wb.addWorksheet('全员实训成绩汇总');
  summarySheet.columns = [
    { header: '序号', key: 'idx', width: 7 },
    { header: '姓名', key: 'displayName', width: 14 },
    { header: '账号', key: 'username', width: 16 },
    { header: '部门/岗位', key: 'department', width: 16 },
    { header: '角色', key: 'role', width: 10 },
    { header: '状态', key: 'status', width: 10 },
    { header: '已通关关数', key: 'passed', width: 13 },
    { header: '通关率', key: 'passRate', width: 11 },
    { header: '历史平均分', key: 'avgScore', width: 13 },
    { header: '累计交卷', key: 'submissions', width: 11 },
    { header: '待巩固错题', key: 'mistakes', width: 12 },
    { header: '真单草稿数', key: 'declarations', width: 12 },
    { header: '今日 AI 调用', key: 'aiToday', width: 13 },
    { header: '累计 AI 调用', key: 'aiTotal', width: 13 },
    { header: '最近登录时间', key: 'lastLogin', width: 22 },
  ];

  const headerRow = summarySheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F294A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  users.forEach((u, i) => {
    const passRate = u.totalLessons > 0 ? Math.round((u.passedLessons / u.totalLessons) * 100) : 0;
    const row = summarySheet.addRow({
      idx: i + 1,
      displayName: u.displayName,
      username: u.username,
      department: u.department || '—',
      role: u.role === 'admin' ? '管理员' : '学员',
      status: u.status === 'active' ? '正常' : '已停用',
      passed: `${u.passedLessons}/${u.totalLessons}`,
      passRate: `${passRate}%`,
      avgScore: u.totalSubmissions > 0 ? u.averageScore : '—',
      submissions: u.totalSubmissions,
      mistakes: u.unmasteredMistakes,
      declarations: u.declarationsCount,
      aiToday: u.aiUsageToday,
      aiTotal: u.aiUsageTotal,
      lastLogin: formatLocalTime(u.lastLoginAt),
    });
    row.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // Sheet 2: 8 大关卡逐关得分明细
  const detailSheet = wb.addWorksheet('逐关得分明细');
  const lessonCols = TRAINING_LESSONS.map((l) => ({
    header: `第${l.order}关`,
    key: l.id,
    width: 14,
  }));
  detailSheet.columns = [
    { header: '姓名', key: 'displayName', width: 14 },
    { header: '账号', key: 'username', width: 16 },
    { header: '部门', key: 'department', width: 15 },
    ...lessonCols,
  ];
  const dHeader = detailSheet.getRow(1);
  dHeader.height = 26;
  dHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  for (const u of users) {
    const record: Record<string, string> = {
      displayName: u.displayName,
      username: u.username,
      department: u.department || '—',
    };
    for (const l of TRAINING_LESSONS) {
      const p = getLessonProgress(l.id, u.id).progress;
      record[l.id] =
        p.status === 'passed'
          ? `通关(${p.bestScore}分)`
          : p.attempts > 0
            ? `练习中(${p.bestScore}分)`
            : '未开始';
    }
    const row = detailSheet.addRow(record);
    row.alignment = { vertical: 'middle', horizontal: 'center' };
  }

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
