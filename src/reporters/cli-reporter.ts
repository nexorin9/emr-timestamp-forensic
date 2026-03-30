/**
 * CLI 报告输出器
 * 使用 chalk 实现彩色 CLI 报告输出
 */

import chalk from 'chalk';
import { Severity, ContradictionPattern, SummaryReport, FileAnalysis, IntegrityLevel } from '../types.js';

/**
 * 获取严重程度对应的颜色
 */
function severityColor(severity: Severity): typeof chalk.red {
  switch (severity) {
    case Severity.CRITICAL: return chalk.bgRed.white.bold;
    case Severity.HIGH: return chalk.red;
    case Severity.MEDIUM: return chalk.yellow;
    case Severity.LOW: return chalk.blue;
  }
}

/**
 * 获取诚信等级对应的颜色
 */
function levelColor(level: IntegrityLevel): typeof chalk.green.bold {
  switch (level) {
    case 'HIGH': return chalk.green.bold;
    case 'MEDIUM': return chalk.yellow.bold;
    case 'LOW': return chalk.red.bold;
    case 'SUSPICIOUS': return chalk.bgRed.white.bold;
  }
}

/**
 * 绘制诚信指数仪表盘
 */
function drawIntegrityGauge(score: number, level: IntegrityLevel, width: number = 30): string {
  const filled = Math.round((score / 100) * width);
  const empty = width - filled;

  let barColor: typeof chalk.green;
  if (score >= 90) barColor = chalk.green;
  else if (score >= 70) barColor = chalk.yellow;
  else if (score >= 50) barColor = chalk.red;
  else barColor = chalk.bgRed.white;

  const bar = barColor('█'.repeat(filled)) + chalk.gray('░'.repeat(empty));
  return bar;
}

/**
 * 获取矛盾模式的中文描述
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
 * 输出报告头部
 */
export function printReportHeader(report: SummaryReport): void {
  const analyzedAt = report.analyzedAt.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });

  console.log('');
  console.log(chalk.bold.cyan('╔══════════════════════════════════════════════════════╗'));
  console.log(chalk.bold.cyan('║') + chalk.bold.white('       病历时间戳取证分析报告') + chalk.bold.cyan('                    ║'));
  console.log(chalk.bold.cyan('╠══════════════════════════════════════════════════════╣'));
  console.log(chalk.bold.cyan('║') + `  分析时间: ${chalk.white(analyzedAt)}`.padEnd(49) + chalk.bold.cyan('║'));
  console.log(chalk.bold.cyan('║') + `  处理文件: ${chalk.white(report.totalFiles.toString())}`.padEnd(49) + chalk.bold.cyan('║'));
  console.log(chalk.bold.cyan('║') + `  成功解析: ${chalk.green(report.successfulFiles.toString())}`.padEnd(49) + chalk.bold.cyan('║'));
  console.log(chalk.bold.cyan('║') + `  失败/跳过: ${report.failedFiles > 0 ? chalk.red(report.failedFiles.toString()) : chalk.gray('0')}`.padEnd(49) + chalk.bold.cyan('║'));
  console.log(chalk.bold.cyan('║') + `  总时间戳记录: ${chalk.white(report.totalRecords.toString())}`.padEnd(49) + chalk.bold.cyan('║'));
  console.log(chalk.bold.cyan('║') + `  发现矛盾: ${report.totalContradictions > 0 ? chalk.yellow(report.totalContradictions.toString()) : chalk.green('0')}`.padEnd(49) + chalk.bold.cyan('║'));
  console.log(chalk.bold.cyan('╚══════════════════════════════════════════════════════╝'));
  console.log('');
}

/**
 * 输出诚信指数总览
 */
export function printIntegrityOverview(report: SummaryReport): void {
  const score = report.averageIntegrityScore;
  const gauge = drawIntegrityGauge(score, scoreToLevel(score));
  const levelStr = scoreToLevel(score);
  const levelStrColor = levelColor(scoreToLevel(score));

  console.log(chalk.bold.white('【诚信指数总览】'));
  console.log('');
  console.log(`  指数: ${chalk.bold(score.toFixed(1))}/100  ${levelStrColor(`[${levelStr}]`)}`);
  console.log(`  ${gauge}`);
  console.log('');

  // 矛盾类型分布
  if (report.totalContradictions > 0) {
    console.log(chalk.bold.white('【矛盾类型分布】'));
    console.log('');
    for (const [pattern, count] of Object.entries(report.patternDistribution)) {
      if (count > 0) {
        const label = patternLabel(pattern as ContradictionPattern);
        const bar = '█'.repeat(Math.min(count as number, 20));
        console.log(`  ${chalk.yellow(label.padEnd(16))} ${chalk.red(bar)} ${chalk.red((count as number).toString())}`);
      }
    }
    console.log('');
  }
}

/**
 * 将分数转换为等级
 */
function scoreToLevel(score: number): IntegrityLevel {
  if (score >= 90) return 'HIGH';
  if (score >= 70) return 'MEDIUM';
  if (score >= 50) return 'LOW';
  return 'SUSPICIOUS';
}

/**
 * 按严重程度分组矛盾
 */
interface ContradictionEntry {
  severity: Severity;
  description: string;
  pattern: ContradictionPattern;
  record1: { type: string; timestamp: Date };
  record2: { type: string; timestamp: Date };
}

function groupBySeverity(contradictions: ContradictionEntry[]): Map<Severity, ContradictionEntry[]> {
  const groups = new Map<Severity, ContradictionEntry[]>();
  for (const c of contradictions) {
    const list = groups.get(c.severity) || [];
    list.push(c);
    groups.set(c.severity, list);
  }
  return groups;
}

/**
 * 输出详细矛盾列表
 */
export function printContradictions(contradictions: ContradictionEntry[], verbose: boolean): void {
  if (contradictions.length === 0) {
    console.log(chalk.green('  ✓ 未发现矛盾'));
    console.log('');
    return;
  }

  console.log(chalk.bold.white('【矛盾详情】'));
  console.log('');

  const severityOrder: Severity[] = [Severity.CRITICAL, Severity.HIGH, Severity.MEDIUM, Severity.LOW];
  const groups = groupBySeverity(contradictions as Array<{ severity: Severity; description: string; pattern: ContradictionPattern; record1: { type: string; timestamp: Date }; record2: { type: string; timestamp: Date } }>);

  for (const severity of severityOrder) {
    const items = groups.get(severity);
    if (!items || items.length === 0) continue;

    const label = severityColor(severity);
    console.log(`  ${label('▼ ' + severity)} (${items.length}条)`);

    const displayItems = verbose ? items : items.slice(0, 3);

    for (const c of displayItems) {
      const patternStr = patternLabel(c.pattern);
      console.log(`    ${chalk.gray('▸')} ${chalk.white(patternStr)}: ${c.description}`);

      if (verbose) {
        const t1 = c.record1.timestamp.toLocaleString('zh-CN');
        const t2 = c.record2.timestamp.toLocaleString('zh-CN');
        console.log(`      ${chalk.gray(c.record1.type)}: ${chalk.cyan(t1)}`);
        console.log(`      ${chalk.gray(c.record2.type)}: ${chalk.cyan(t2)}`);
      }
    }

    if (!verbose && items.length > 3) {
      console.log(`    ${chalk.gray(`... 还有 ${items.length - 3} 条矛盾（使用 --verbose 查看详情）`)}`);
    }

    console.log('');
  }
}

/**
 * 输出可疑文件 TOP5
 */
export function printSuspiciousFilesTop5(files: FileAnalysis[]): void {
  if (files.length === 0) {
    console.log(chalk.green('  ✓ 未发现可疑文件'));
    console.log('');
    return;
  }

  const top5 = files.slice(0, 5);

  console.log(chalk.bold.red('【可疑文件 TOP5】'));
  console.log('');

  for (let i = 0; i < top5.length; i++) {
    const f = top5[i];
    const filename = f.file.substring(f.file.lastIndexOf('/') + 1).substring(f.file.lastIndexOf('\\') + 1);
    const levelColorFn = levelColor(f.index.level);

    console.log(`  ${chalk.red((i + 1).toString() + '.')} ${chalk.white(filename)}`);
    console.log(`     ${chalk.gray('路径:')} ${chalk.gray(f.file)}`);
    console.log(`     ${chalk.gray('诚信指数:')} ${levelColorFn(f.index.score.toString())} ${levelColorFn(`[${f.index.level}]`)}`);
    console.log(`     ${chalk.gray('矛盾数:')} ${f.index.totalContradictions > 0 ? chalk.red(f.index.totalContradictions.toString()) : chalk.green('0')}`);
    console.log('');
  }
}

/**
 * 生成完整的 CLI 报告
 */
export function generateCliReport(report: SummaryReport, verbose: boolean = false): void {
  printReportHeader(report);
  printIntegrityOverview(report);
  printSuspiciousFilesTop5(report.suspiciousFiles);

  // 收集所有矛盾
  const allContradictions: ContradictionEntry[] = report.suspiciousFiles.flatMap(f => f.contradictions as ContradictionEntry[]);
  printContradictions(allContradictions, verbose);

  // 结尾总结
  console.log(chalk.bold.cyan('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  if (report.totalContradictions === 0) {
    console.log(chalk.green.bold('  ✓ 所有病历时间戳检查通过，未发现矛盾'));
  } else {
    const tip = report.suspiciousFiles.length > 0
      ? `  ⚠ 共发现 ${report.totalContradictions} 条矛盾，涉及 ${report.suspiciousFiles.length} 份可疑病历`
      : `  ⚠ 共发现 ${report.totalContradictions} 条矛盾，请查看详情`;
    console.log(chalk.yellow.bold(tip));
  }
  console.log(chalk.bold.cyan('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log('');
}
