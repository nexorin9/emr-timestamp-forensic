/**
 * 病历时间戳取证 - 主分析流程编排器
 * 编排完整分析流程：扫描 → 解析 → 检测 → 评分 → 报告
 */

import chalk from 'chalk';
import { scan, ScanOptions } from './scanner.js';
import { parseFile } from './parser/index.js';
import { runRules } from './engine/index.js';
import { calculateIntegrityIndex } from './engine/score-calculator.js';
import { detectClockDrift, getAdjustedTolerance, ClockDriftResult } from './engine/clock-drift.js';
import {
  TimestampRecord,
  Contradiction,
  ContradictionPattern,
  FileAnalysis,
  SummaryReport,
  Severity
} from './types.js';
import { getArgs } from './index.js';

import {
  ForensicIgnoreConfig,
  shouldIgnoreFile
} from './config/ignore-config.js';

export interface AnalyzerOptions {
  recursive: boolean;
  pattern: string;
  tolerance: number;
  verbose: boolean;
  ignoreConfig?: ForensicIgnoreConfig;
}

export interface FileParseResult {
  file: string;
  success: boolean;
  records: TimestampRecord[];
  contradictions: Contradiction[];
  error?: string;
}

/**
 * 分析单个文件的时间戳
 */
async function analyzeFile(filePath: string, tolerance: number): Promise<FileParseResult> {
  try {
    // 解析时间戳
    const records = await parseFile(filePath);

    if (records.length === 0) {
      return {
        file: filePath,
        success: false,
        records: [],
        contradictions: [],
        error: '未提取到时间戳记录'
      };
    }

    // 按时间排序
    records.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    // 运行检测规则
    const contradictions = runRules(records, { tolerance });

    return {
      file: filePath,
      success: true,
      records,
      contradictions
    };
  } catch (error) {
    return {
      file: filePath,
      success: false,
      records: [],
      contradictions: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

/**
 * 打印进度条
 */
function printProgress(current: number, total: number, file: string, width: number = 30): void {
  const percentage = Math.round((current / total) * 100);
  const filled = Math.round((current / total) * width);
  const empty = width - filled;

  const bar = '█'.repeat(filled) + '░'.repeat(empty);
  const percentStr = `${percentage}%`.padStart(4);

  process.stdout.write(`\r${chalk.cyan('[')}${chalk.green(bar)}${chalk.cyan(']')} ${chalk.yellow(percentStr)} ${chalk.gray(file.substring(file.lastIndexOf('/') + 1).substring(file.lastIndexOf('\\') + 1))}`);

  if (current === total) {
    process.stdout.write('\n');
  }
}

/**
 * 打印分析统计
 */
function printStatistics(stats: {
  totalFiles: number;
  successfulFiles: number;
  failedFiles: number;
  totalRecords: number;
  totalContradictions: number;
  averageIntegrityScore: number;
}): void {
  console.log('\n' + chalk.bold('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log(chalk.bold('  分析统计'));
  console.log(chalk.bold('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));

  console.log(`  ${chalk.gray('处理文件数:')} ${chalk.white(stats.totalFiles)}`);
  console.log(`  ${chalk.gray('成功:')} ${chalk.green(stats.successfulFiles)}`);
  console.log(`  ${chalk.gray('失败:')} ${chalk.red(stats.failedFiles)}`);
  console.log(`  ${chalk.gray('总时间戳记录:')} ${chalk.white(stats.totalRecords)}`);
  console.log(`  ${chalk.gray('总矛盾数:')} ${chalk.yellow(stats.totalContradictions)}`);
  console.log(`  ${chalk.gray('平均诚信指数:')} ${stats.averageIntegrityScore >= 70 ? chalk.green(stats.averageIntegrityScore.toFixed(1)) : chalk.red(stats.averageIntegrityScore.toFixed(1))}`);

  console.log(chalk.bold('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
}

/**
 * 打印警告信息
 */
function printWarnings(warnings: Array<{ file: string; error: string }>): void {
  if (warnings.length === 0) return;

  console.log('\n' + chalk.bold.yellow('⚠ 警告/跳过文件'));
  console.log(chalk.bold.yellow('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));

  for (const warn of warnings) {
    console.log(`  ${chalk.gray(warn.file)}`);
    console.log(`    ${chalk.yellow(warn.error)}`);
  }
}

/**
 * 打印可疑文件列表
 */
function printSuspiciousFiles(files: FileAnalysis[], verbose: boolean): void {
  if (files.length === 0) {
    console.log('\n' + chalk.green('✓ 未发现可疑文件'));
    return;
  }

  console.log('\n' + chalk.bold.red('⚠ 可疑文件列表 (诚信指数 < 50)'));
  console.log(chalk.bold.red('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));

  for (let i = 0; i < Math.min(files.length, 5); i++) {
    const f = files[i];
    const filename = f.file.substring(f.file.lastIndexOf('/') + 1).substring(f.file.lastIndexOf('\\') + 1);
    console.log(`\n  ${i + 1}. ${chalk.red(filename)}`);
    console.log(`     ${chalk.gray('路径:')} ${chalk.gray(f.file)}`);
    console.log(`     ${chalk.gray('诚信指数:')} ${chalk.red(f.index.score)} (${f.index.level})`);
    console.log(`     ${chalk.gray('矛盾数:')} ${chalk.yellow(f.index.totalContradictions)}`);

    if (verbose && f.contradictions.length > 0) {
      console.log(`     ${chalk.gray('矛盾详情:')}`);
      for (const c of f.contradictions.slice(0, 3)) {
        console.log(`       - [${c.severity}] ${c.description}`);
      }
      if (f.contradictions.length > 3) {
        console.log(`       ... 还有 ${f.contradictions.length - 3} 条矛盾`);
      }
    }
  }
}

/**
 * 打印时钟漂移警告
 */
function printClockDriftWarning(driftResult: ClockDriftResult, baseToleranceSeconds: number): void {
  if (!driftResult.hasDrift) return;

  const driftDirection = driftResult.driftMs > 0 ? '偏快' : '偏慢';
  const driftAbs = Math.abs(driftResult.driftMs / 1000).toFixed(1);

  console.log('\n' + chalk.bold.yellow('⚠ 系统时钟漂移警告'));
  console.log(chalk.bold.yellow('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log(`  ${chalk.gray('漂移量:')} ${chalk.yellow(driftAbs + ' 秒（' + driftDirection + '）')}`);
  console.log(`  ${chalk.gray('受影响文件:')} ${chalk.yellow(driftResult.affectedFiles + '/' + driftResult.totalFiles)}`);
  console.log(`  ${chalk.gray('严重程度:')} ${getDriftSeverityLabel(driftResult.severity)}`);
  console.log(`  ${chalk.gray('基础容差:')} ${chalk.white(baseToleranceSeconds + ' 秒')}`);
  console.log(`  ${chalk.gray('建议:')} ${chalk.cyan('检查服务器时钟配置或虚拟机时间同步设置')}`);
  console.log('');
}

/**
 * 获取时钟漂移严重程度标签颜色
 */
function getDriftSeverityLabel(severity: ClockDriftResult['severity']): string {
  switch (severity) {
    case 'NONE': return chalk.green('无');
    case 'LOW': return chalk.yellow('低');
    case 'MEDIUM': return chalk.red('中等');
    case 'HIGH': return chalk.bold.red('严重');
  }
}

/**
 * 解析并收集文件记录（不运行矛盾检测）
 */
async function parseFilesForDriftDetection(
  files: string[],
  onProgress: (current: number, total: number, file: string) => void
): Promise<{ file: string; records: TimestampRecord[] }[]> {
  const results: { file: string; records: TimestampRecord[] }[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress(i + 1, files.length, file);

    try {
      const records = await parseFile(file);
      if (records.length > 0) {
        // 按时间排序
        records.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
        results.push({ file, records });
      }
    } catch {
      // 忽略解析错误
    }
  }

  return results;
}

/**
 * 主分析流程
 */
export async function analyze(inputPath: string, options: AnalyzerOptions): Promise<SummaryReport> {
  const args = getArgs();

  console.log(chalk.bold.blue('\n🔍 病历时间戳取证分析'));
  console.log(chalk.gray('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log(`  ${chalk.gray('输入路径:')} ${chalk.white(inputPath)}`);
  console.log(`  ${chalk.gray('递归扫描:')} ${options.recursive ? chalk.green('是') : chalk.gray('否')}`);
  console.log(`  ${chalk.gray('文件模式:')} ${chalk.white(options.pattern)}`);
  console.log(`  ${chalk.gray('容差:')} ${chalk.white(options.tolerance)}秒`);
  console.log('');

  // 步骤1: 扫描文件
  console.log(chalk.bold.cyan('① 扫描文件...'));

  const scanOptions: ScanOptions = {
    recursive: options.recursive,
    pattern: options.pattern
  };

  const scanResult = await scan(inputPath, scanOptions);

  console.log(chalk.gray(`  扫描目录数: ${scanResult.scannedDirs}`));
  console.log(chalk.gray(`  匹配文件数: ${scanResult.matchedFiles}`));

  // 应用忽略规则过滤文件
  let filteredFiles = scanResult.files;
  let ignoredCount = 0;
  if (options.ignoreConfig && options.ignoreConfig.ignorePatterns.length > 0) {
    filteredFiles = scanResult.files.filter(file => {
      if (shouldIgnoreFile(file, options.ignoreConfig!.ignorePatterns)) {
        ignoredCount++;
        return false;
      }
      return true;
    });
    if (ignoredCount > 0) {
      console.log(chalk.gray(`  已忽略文件: ${chalk.yellow(ignoredCount)} 个（匹配 .forensicignore 规则）`));
    }
  }

  if (filteredFiles.length === 0) {
    console.log(chalk.yellow('⚠ 未找到匹配的文件'));
    return {
      totalFiles: 0,
      successfulFiles: 0,
      failedFiles: 0,
      totalRecords: 0,
      totalContradictions: 0,
      patternDistribution: {
        [ContradictionPattern.FORWARD_DATING]: 0,
        [ContradictionPattern.BACKWARD_DATING]: 0,
        [ContradictionPattern.SEQUENCE_VIOLATION]: 0,
        [ContradictionPattern.TZ_MISMATCH]: 0,
        [ContradictionPattern.ZERO_DURATION]: 0,
        [ContradictionPattern.IMPOSSIBLE_INTERVAL]: 0,
        [ContradictionPattern.COVERAGE_CHECK]: 0,
      },
      averageIntegrityScore: 100,
      suspiciousFiles: [],
      analyzedAt: new Date()
    };
  }

  // 步骤2: 解析文件并检测时钟漂移
  console.log(chalk.bold.cyan('\n② 解析时间戳并检测时钟漂移...'));

  const fileRecords = await parseFilesForDriftDetection(
    filteredFiles,
    (current, total, file) => {
      printProgress(current, total, file);
    }
  );

  console.log('');

  // 将容差从秒转为毫秒
  const toleranceMs = options.tolerance * 1000;

  // 检测时钟漂移
  const driftResult = detectClockDrift(fileRecords, toleranceMs);

  // 打印时钟漂移警告
  printClockDriftWarning(driftResult, options.tolerance);

  // 获取调整后的容差
  const adjustedToleranceMs = getAdjustedTolerance(driftResult, toleranceMs);
  const adjustedToleranceSeconds = adjustedToleranceMs / 1000;

  if (driftResult.hasDrift && adjustedToleranceMs !== toleranceMs) {
    console.log(chalk.gray(`  ${chalk.gray('已自动调整容差至:')} ${chalk.white(adjustedToleranceSeconds.toFixed(1) + ' 秒')}`));
    console.log('');
  }

  // 步骤3: 使用调整后的容差运行矛盾检测
  console.log(chalk.bold.cyan('③ 使用调整后容差检测矛盾...'));

  const fileResults: FileParseResult[] = [];
  const warnings: Array<{ file: string; error: string }> = [];
  const allRecords: TimestampRecord[] = [];
  const allContradictions: Contradiction[] = [];
  const fileAnalyses: FileAnalysis[] = [];

  for (let i = 0; i < fileRecords.length; i++) {
    const { file, records } = fileRecords[i];

    // 使用调整后的容差运行矛盾检测
    const contradictions = runRules(records, { tolerance: adjustedToleranceMs });

    allRecords.push(...records);
    allContradictions.push(...contradictions);

    // 计算该文件的诚信指数（应用严重程度上限）
    const index = calculateIntegrityIndex(records, contradictions, options.ignoreConfig?.severityCaps);

    fileResults.push({
      file,
      success: true,
      records,
      contradictions
    });

    fileAnalyses.push({
      file,
      records,
      contradictions,
      index
    });
  }

  // 统计解析失败的文件
  const parsedFiles = new Set(fileRecords.map(r => r.file));
  for (const file of filteredFiles) {
    if (!parsedFiles.has(file)) {
      warnings.push({ file, error: '解析失败或无时间戳记录' });
    }
  }

  console.log('');

  // 步骤4: 汇总统计
  console.log(chalk.bold.cyan('④ 生成分析报告...'));

  const successfulFiles = fileResults.filter(r => r.success);
  const failedFiles = filteredFiles.filter(f => !parsedFiles.has(f)).length + warnings.length;

  // 统计各类型矛盾数量
  const patternDistribution: Record<ContradictionPattern, number> = {
    [ContradictionPattern.FORWARD_DATING]: 0,
    [ContradictionPattern.BACKWARD_DATING]: 0,
    [ContradictionPattern.SEQUENCE_VIOLATION]: 0,
    [ContradictionPattern.TZ_MISMATCH]: 0,
    [ContradictionPattern.ZERO_DURATION]: 0,
    [ContradictionPattern.IMPOSSIBLE_INTERVAL]: 0,
    [ContradictionPattern.COVERAGE_CHECK]: 0,
  };

  for (const c of allContradictions) {
    patternDistribution[c.pattern]++;
  }

  // 计算平均诚信指数
  const integrityScores = fileAnalyses.map(f => f.index.score);
  const averageIntegrityScore = integrityScores.length > 0
    ? integrityScores.reduce((a, b) => a + b, 0) / integrityScores.length
    : 100;

  // 可疑文件（诚信指数 < 50）
  const suspiciousFiles = fileAnalyses
    .filter(f => f.index.score < 50)
    .sort((a, b) => a.index.score - b.index.score);

  // 打印统计信息
  printStatistics({
    totalFiles: filteredFiles.length,
    successfulFiles: successfulFiles.length,
    failedFiles: failedFiles,
    totalRecords: allRecords.length,
    totalContradictions: allContradictions.length,
    averageIntegrityScore
  });

  // 打印警告
  printWarnings(warnings);

  // 打印可疑文件
  printSuspiciousFiles(suspiciousFiles, options.verbose);

  // 返回汇总报告
  return {
    totalFiles: filteredFiles.length,
    successfulFiles: successfulFiles.length,
    failedFiles: failedFiles,
    totalRecords: allRecords.length,
    totalContradictions: allContradictions.length,
    patternDistribution,
    averageIntegrityScore,
    suspiciousFiles,
    analyzedAt: new Date()
  };
}

export { analyzeFile };
