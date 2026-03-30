/**
 * 可疑病历清单导出器
 * 生成符合医院信息科习惯的可疑病历清单（CSV/TXT格式）
 */

import fs from 'fs-extra';
import path from 'path';
import {
  SummaryReport,
  FileAnalysis,
  Contradiction,
  Severity,
  ContradictionPattern,
  CLIArgs
} from '../types.js';

/**
 * 矛盾模式中文标签
 */
function patternLabel(pattern: ContradictionPattern): string {
  switch (pattern) {
    case ContradictionPattern.FORWARD_DATING: return '时间正演';
    case ContradictionPattern.BACKWARD_DATING: return '时间倒流';
    case ContradictionPattern.SEQUENCE_VIOLATION: return '顺序矛盾';
    case ContradictionPattern.TZ_MISMATCH: return '时区不一致';
    case ContradictionPattern.ZERO_DURATION: return '时间戳重叠';
    case ContradictionPattern.IMPOSSIBLE_INTERVAL: return '时间间隔异常';
    case ContradictionPattern.COVERAGE_CHECK: return '覆盖度不足';
  }
}

/**
 * 严重程度中文标签
 */
function severityLabel(severity: Severity): string {
  switch (severity) {
    case Severity.CRITICAL: return '严重';
    case Severity.HIGH: return '高';
    case Severity.MEDIUM: return '中';
    case Severity.LOW: return '低';
  }
}

/**
 * 从文件路径提取文件名
 */
function extractFilename(filePath: string): string {
  return filePath.substring(filePath.lastIndexOf('/') + 1).substring(filePath.lastIndexOf('\\') + 1);
}

/**
 * 生成建议核查日期（分析日期后推3个工作日）
 */
function generateReviewDate(): string {
  const today = new Date();
  const reviewDate = new Date(today);
  // 推算3个工作日后（简单逻辑：加5天日历日）
  reviewDate.setDate(reviewDate.getDate() + 5);
  return reviewDate.toISOString().slice(0, 10);
}

/**
 * 生成建议处理方式
 */
function generateRecommendation(contradictions: Contradiction[]): string {
  const hasCritical = contradictions.some(c => c.severity === Severity.CRITICAL);
  const hasHigh = contradictions.some(c => c.severity === Severity.HIGH);
  const hasSequenceViolation = contradictions.some(c => c.pattern === ContradictionPattern.SEQUENCE_VIOLATION);

  if (hasCritical) {
    return '立即核查，优先上报医务科';
  }
  if (hasSequenceViolation) {
    return '联系病案室核实归档流程';
  }
  if (hasHigh) {
    return '本周内完成核查';
  }
  return '按常规审计流程处理';
}

/**
 * 单条可疑病历清单条目
 */
export interface SuspiciousRecordEntry {
  序号: number;
  文件名: string;
  文件路径: string;
  诚信指数: number;
  诚信等级: string;
  矛盾数量: number;
  矛盾类型: string;
  严重程度: string;
  建议核查日期: string;
  建议处理方式: string;
}

/**
 * 从汇总报告生成可疑病历清单
 */
export function generateSuspiciousList(summary: SummaryReport): SuspiciousRecordEntry[] {
  const entries: SuspiciousRecordEntry[] = [];
  let sequence = 1;

  for (const fileAnalysis of summary.suspiciousFiles) {
    const { file, index, contradictions } = fileAnalysis;

    // 按严重程度分组矛盾
    const criticalContras = contradictions.filter(c => c.severity === Severity.CRITICAL);
    const highContras = contradictions.filter(c => c.severity === Severity.HIGH);
    const mediumContras = contradictions.filter(c => c.severity === Severity.MEDIUM);
    const lowContras = contradictions.filter(c => c.severity === Severity.LOW);

    // 获取最高严重程度
    let topSeverity = Severity.LOW;
    if (criticalContras.length > 0) topSeverity = Severity.CRITICAL;
    else if (highContras.length > 0) topSeverity = Severity.HIGH;
    else if (mediumContras.length > 0) topSeverity = Severity.MEDIUM;

    // 收集所有矛盾类型
    const allPatterns = [...new Set(contradictions.map(c => patternLabel(c.pattern)))];
    const patternStr = allPatterns.join('、');

    entries.push({
      序号: sequence++,
      文件名: extractFilename(file),
      文件路径: file,
      诚信指数: index.score,
      诚信等级: index.level,
      矛盾数量: index.totalContradictions,
      矛盾类型: patternStr || '无矛盾记录',
      严重程度: severityLabel(topSeverity),
      建议核查日期: generateReviewDate(),
      建议处理方式: generateRecommendation(contradictions)
    });
  }

  // 按诚信指数升序（最可疑的排前面）
  entries.sort((a, b) => a.诚信指数 - b.诚信指数);

  // 重新编号
  entries.forEach((entry, idx) => {
    entry.序号 = idx + 1;
  });

  return entries;
}

/**
 * 导出为 CSV 格式（Excel可导入）
 */
export function toCSV(entries: SuspiciousRecordEntry[]): string {
  const headers = ['序号', '文件名', '文件路径', '诚信指数', '诚信等级', '矛盾数量', '矛盾类型', '严重程度', '建议核查日期', '建议处理方式'];
  const rows = entries.map(entry => [
    entry.序号.toString(),
    `"${entry.文件名}"`,
    `"${entry.文件路径}"`,
    entry.诚信指数.toString(),
    entry.诚信等级,
    entry.矛盾数量.toString(),
    `"${entry.矛盾类型}"`,
    entry.严重程度,
    entry.建议核查日期,
    `"${entry.建议处理方式}"`
  ].join(','));

  return [headers.join(','), ...rows].join('\n');
}

/**
 * 导出为医院台账格式 TXT
 */
export function toLedgerTxt(entries: SuspiciousRecordEntry[]): string {
  const lines: string[] = [];
  const separator = '─'.repeat(120);
  const now = new Date().toISOString().slice(0, 10);

  lines.push('病历时间戳审计可疑病历清单');
  lines.push(`生成日期：${now}`);
  lines.push(`可疑文件总数：${entries.length}`);
  lines.push(separator);

  if (entries.length === 0) {
    lines.push('未发现可疑病历记录。');
    lines.push(separator);
    return lines.join('\n');
  }

  // 表头
  const headerLine = '序号    文件名                          诚信指数  等级    矛盾数  矛盾类型              严重程度  建议核查日期  建议处理方式';
  lines.push(headerLine);
  lines.push(separator);

  // 数据行
  for (const entry of entries) {
    const line = [
      entry.序号.toString().padEnd(6),
      entry.文件名.padEnd(30).slice(0, 30),
      entry.诚信指数.toString().padEnd(8),
      entry.诚信等级.padEnd(6),
      entry.矛盾数量.toString().padEnd(6),
      entry.矛盾类型.padEnd(20).slice(0, 20),
      entry.严重程度.padEnd(8),
      entry.建议核查日期.padEnd(12),
      entry.建议处理方式
    ].join('');
    lines.push(line);
  }

  lines.push(separator);

  // 汇总行
  const totalScore = entries.reduce((sum, e) => sum + e.诚信指数, 0);
  const avgScore = entries.length > 0 ? Math.round(totalScore / entries.length) : 0;
  lines.push(`汇总：共 ${entries.length} 份可疑病历，平均诚信指数 ${avgScore}`);
  lines.push('');
  lines.push('注：诚信指数低于50分或存在严重矛盾类型的病历需优先核查。');
  lines.push('      建议核查日期为系统推算，实际以医务科安排为准。');

  return lines.join('\n');
}

/**
 * 保存清单到文件
 */
export async function exportListReport(
  summary: SummaryReport,
  args: CLIArgs,
  outputDir: string,
  format: 'csv' | 'txt'
): Promise<string> {
  const entries = generateSuspiciousList(summary);
  const timestamp = new Date().toISOString().slice(0, 10);
  const filename = format === 'csv'
    ? `可疑病历清单_${timestamp}.csv`
    : `可疑病历清单_${timestamp}.txt`;
  const outputPath = path.join(outputDir, filename);

  await fs.ensureDir(outputDir);

  const content = format === 'csv' ? toCSV(entries) : toLedgerTxt(entries);
  await fs.writeFile(outputPath, content, 'utf-8');

  return outputPath;
}

/**
 * 同时导出 CSV 和 TXT 格式
 */
export async function exportAllListFormats(
  summary: SummaryReport,
  args: CLIArgs,
  outputDir: string
): Promise<{ csvPath: string; txtPath: string }> {
  const csvPath = await exportListReport(summary, args, outputDir, 'csv');
  const txtPath = await exportListReport(summary, args, outputDir, 'txt');
  return { csvPath, txtPath };
}