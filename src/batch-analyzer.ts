/**
 * 批量分析模块
 * 支持通过配置文件批量执行多个分析任务，生成汇总报告
 */

import chalk from 'chalk';
import fs from 'fs-extra';
import path from 'path';
import { analyze, AnalyzerOptions } from './analyzer.js';
import { SummaryReport, ContradictionPattern } from './types.js';

/**
 * 批量分析任务配置
 */
export interface BatchTask {
  name: string;
  input: string;
  output?: string;
  format?: 'cli' | 'html' | 'json';
  recursive?: boolean;
  pattern?: string;
  tolerance?: number;
  verbose?: boolean;
}

/**
 * 批量分析配置文件格式
 */
export interface BatchConfig {
  version: string;
  tasks: BatchTask[];
  globalOptions?: {
    output?: string;
    format?: 'cli' | 'html' | 'json';
    tolerance?: number;
    recursive?: boolean;
    pattern?: string;
    parallel?: boolean;
  };
}

/**
 * 批量分析结果
 */
export interface BatchResult {
  taskName: string;
  input: string;
  success: boolean;
  summary?: SummaryReport;
  error?: string;
  duration: number; // 毫秒
}

/**
 * 跨批次汇总报告
 */
export interface CrossBatchReport {
  totalTasks: number;
  successfulTasks: number;
  failedTasks: number;
  totalFiles: number;
  totalRecords: number;
  totalContradictions: number;
  averageIntegrityScore: number;
  patternDistribution: Record<ContradictionPattern, number>;
  taskResults: BatchResult[];
  analyzedAt: Date;
}

/**
 * 解析批量配置文件
 */
export async function parseBatchConfig(configPath: string): Promise<BatchConfig> {
  const ext = path.extname(configPath).toLowerCase();
  const content = await fs.readFile(configPath, 'utf-8');

  if (ext === '.json' || ext === '.jsonc') {
    return JSON.parse(content) as BatchConfig;
  } else if (ext === '.yaml' || ext === '.yml') {
    // 简单的 YAML 解析（避免引入额外依赖）
    return parseSimpleYaml(content);
  } else {
    // 默认尝试 JSON
    return JSON.parse(content) as BatchConfig;
  }
}

/**
 * 简化的 YAML 解析（仅支持基本格式）
 */
function parseSimpleYaml(content: string): BatchConfig {
  const lines = content.split('\n');
  const config: BatchConfig = {
    version: '1.0',
    tasks: []
  };

  let currentTask: BatchTask | null = null;
  let inTasks = false;
  let globalOptions: BatchConfig['globalOptions'] = {};

  for (const line of lines) {
    const trimmed = line.trim();

    // 检测 tasks 区块
    if (trimmed === 'tasks:') {
      inTasks = true;
      continue;
    }

    if (trimmed.startsWith('version:')) {
      config.version = trimmed.substring(8).trim().replace(/['"]/g, '');
    } else if (trimmed.startsWith('output:')) {
      if (!inTasks) {
        globalOptions.output = trimmed.substring(7).trim().replace(/['"]/g, '');
      }
    } else if (trimmed.startsWith('format:')) {
      if (!inTasks) {
        globalOptions.format = trimmed.substring(7).trim().replace(/['"]/g, '') as 'cli' | 'html' | 'json';
      }
    } else if (trimmed.startsWith('tolerance:')) {
      if (!inTasks) {
        globalOptions.tolerance = parseInt(trimmed.substring(10).trim());
      }
    } else if (trimmed.startsWith('parallel:')) {
      // globalOptions.parallel = trimmed.substring(9).trim() === 'true';
    } else if (trimmed === '- name:') {
      if (currentTask) {
        config.tasks.push(currentTask);
      }
      currentTask = { name: '', input: '' };
    } else if (currentTask && trimmed.startsWith('name:')) {
      currentTask.name = trimmed.substring(5).trim().replace(/['"]/g, '');
    } else if (currentTask && trimmed.startsWith('input:')) {
      currentTask.input = trimmed.substring(6).trim().replace(/['"]/g, '');
    } else if (currentTask && trimmed.startsWith('output:')) {
      currentTask.output = trimmed.substring(7).trim().replace(/['"]/g, '');
    } else if (currentTask && trimmed.startsWith('format:')) {
      currentTask.format = trimmed.substring(7).trim().replace(/['"]/g, '') as 'cli' | 'html' | 'json';
    } else if (currentTask && trimmed.startsWith('recursive:')) {
      currentTask.recursive = trimmed.substring(10).trim() === 'true';
    } else if (currentTask && trimmed.startsWith('pattern:')) {
      currentTask.pattern = trimmed.substring(8).trim().replace(/['"]/g, '');
    } else if (currentTask && trimmed.startsWith('tolerance:')) {
      currentTask.tolerance = parseInt(trimmed.substring(10).trim());
    } else if (currentTask && trimmed.startsWith('verbose:')) {
      currentTask.verbose = trimmed.substring(8).trim() === 'true';
    }
  }

  if (currentTask) {
    config.tasks.push(currentTask);
  }

  if (Object.keys(globalOptions).length > 0) {
    config.globalOptions = globalOptions;
  }

  return config;
}

/**
 * 合并全局选项到任务
 */
function mergeTaskOptions(task: BatchTask, globalOptions?: BatchConfig['globalOptions']): BatchTask {
  if (!globalOptions) return task;

  return {
    name: task.name,
    input: task.input,
    output: task.output || globalOptions.output,
    format: task.format || globalOptions.format || 'cli',
    recursive: task.recursive ?? globalOptions.recursive ?? false,
    pattern: task.pattern || globalOptions.pattern || '*',
    tolerance: task.tolerance ?? globalOptions.tolerance ?? 5,
    verbose: task.verbose ?? false,
  };
}

/**
 * 执行单个批量任务
 */
async function executeTask(
  task: BatchTask,
  index: number,
  total: number,
  globalArgs: { output: string; format: 'cli' | 'html' | 'json'; tolerance: number; parallel: boolean }
): Promise<BatchResult> {
  const startTime = Date.now();
  const taskWithMergedOptions = mergeTaskOptions(task, { output: globalArgs.output, format: globalArgs.format, tolerance: globalArgs.tolerance });

  console.log(chalk.bold.cyan(`\n📋 任务 [${index}/${total}]: ${task.name || task.input}`));
  console.log(chalk.gray('━'.repeat(50)));
  console.log(`  ${chalk.gray('输入:')} ${chalk.white(taskWithMergedOptions.input)}`);

  try {
    const mergedArgs = {
      output: taskWithMergedOptions.output || globalArgs.output,
      format: taskWithMergedOptions.format || globalArgs.format,
      tolerance: taskWithMergedOptions.tolerance ?? globalArgs.tolerance ?? 5,
    };

    const summary = await analyze(taskWithMergedOptions.input, {
      recursive: taskWithMergedOptions.recursive ?? false,
      pattern: taskWithMergedOptions.pattern || '*',
      tolerance: taskWithMergedOptions.tolerance ?? 5,
      verbose: taskWithMergedOptions.verbose ?? false,
    });

    const duration = Date.now() - startTime;
    console.log(chalk.green(`\n✓ 任务完成 (${(duration / 1000).toFixed(1)}s)`));

    return {
      taskName: task.name || task.input,
      input: task.input,
      success: true,
      summary,
      duration,
    };
  } catch (error) {
    const duration = Date.now() - startTime;
    console.log(chalk.red(`\n✗ 任务失败 (${(duration / 1000).toFixed(1)}s)`));
    console.error(chalk.red(`  错误: ${error instanceof Error ? error.message : String(error)}`));

    return {
      taskName: task.name || task.input,
      input: task.input,
      success: false,
      error: error instanceof Error ? error.message : String(error),
      duration,
    };
  }
}

/**
 * 并行执行任务
 */
async function executeTasksParallel(
  tasks: BatchTask[],
  globalArgs: { output: string; format: 'cli' | 'html' | 'json'; tolerance: number; parallel: boolean }
): Promise<BatchResult[]> {
  const results: BatchResult[] = [];

  // 并行执行所有任务
  const promises = tasks.map((task, index) =>
    executeTask(task, index + 1, tasks.length, globalArgs)
  );

  const batchResults = await Promise.all(promises);
  results.push(...batchResults);

  return results;
}

/**
 * 顺序执行任务
 */
async function executeTasksSequential(
  tasks: BatchTask[],
  globalArgs: { output: string; format: 'cli' | 'html' | 'json'; tolerance: number; parallel: boolean }
): Promise<BatchResult[]> {
  const results: BatchResult[] = [];

  for (let i = 0; i < tasks.length; i++) {
    const result = await executeTask(tasks[i], i + 1, tasks.length, globalArgs);
    results.push(result);
  }

  return results;
}

/**
 * 生成跨批次汇总报告
 */
function generateCrossBatchReport(results: BatchResult[]): CrossBatchReport {
  const successfulTasks = results.filter(r => r.success);
  const failedTasks = results.filter(r => !r.success);

  // 汇总统计
  let totalFiles = 0;
  let totalRecords = 0;
  let totalContradictions = 0;
  let totalScoreSum = 0;
  let scoreCount = 0;

  const patternDistribution: Record<ContradictionPattern, number> = {
    [ContradictionPattern.FORWARD_DATING]: 0,
    [ContradictionPattern.BACKWARD_DATING]: 0,
    [ContradictionPattern.SEQUENCE_VIOLATION]: 0,
    [ContradictionPattern.TZ_MISMATCH]: 0,
    [ContradictionPattern.ZERO_DURATION]: 0,
    [ContradictionPattern.IMPOSSIBLE_INTERVAL]: 0,
    [ContradictionPattern.COVERAGE_CHECK]: 0,
  };

  for (const result of successfulTasks) {
    if (result.summary) {
      totalFiles += result.summary.totalFiles;
      totalRecords += result.summary.totalRecords;
      totalContradictions += result.summary.totalContradictions;
      totalScoreSum += result.summary.averageIntegrityScore;
      scoreCount++;

      // 合并矛盾类型分布
      for (const [pattern, count] of Object.entries(result.summary.patternDistribution)) {
        patternDistribution[pattern as ContradictionPattern] += count as number;
      }
    }
  }

  const averageIntegrityScore = scoreCount > 0 ? totalScoreSum / scoreCount : 100;

  return {
    totalTasks: results.length,
    successfulTasks: successfulTasks.length,
    failedTasks: failedTasks.length,
    totalFiles,
    totalRecords,
    totalContradictions,
    averageIntegrityScore,
    patternDistribution,
    taskResults: results,
    analyzedAt: new Date(),
  };
}

/**
 * 打印跨批次汇总报告（CLI 格式）
 */
function printCrossBatchReport(report: CrossBatchReport, verbose: boolean = false): void {
  console.log(chalk.bold.blue('\n' + '='.repeat(60)));
  console.log(chalk.bold.blue('  批量分析汇总报告'));
  console.log(chalk.bold.blue('='.repeat(60)));

  console.log('\n' + chalk.bold('📊 任务执行统计'));
  console.log(chalk.gray('-'.repeat(50)));
  console.log(`  ${chalk.gray('总任务数:')} ${chalk.white(report.totalTasks)}`);
  console.log(`  ${chalk.gray('成功:')} ${chalk.green(report.successfulTasks)}`);
  console.log(`  ${chalk.gray('失败:')} ${report.failedTasks > 0 ? chalk.red(report.failedTasks) : chalk.gray('0')}`);

  console.log('\n' + chalk.bold('📈 数据汇总'));
  console.log(chalk.gray('-'.repeat(50)));
  console.log(`  ${chalk.gray('处理文件总数:')} ${chalk.white(report.totalFiles)}`);
  console.log(`  ${chalk.gray('时间戳记录总数:')} ${chalk.white(report.totalRecords)}`);
  console.log(`  ${chalk.gray('矛盾记录总数:')} ${report.totalContradictions > 0 ? chalk.yellow(report.totalContradictions) : chalk.green('0')}`);
  console.log(`  ${chalk.gray('平均诚信指数:')} ${report.averageIntegrityScore >= 70 ? chalk.green(report.averageIntegrityScore.toFixed(1)) : chalk.red(report.averageIntegrityScore.toFixed(1))}`);

  // 各类型矛盾分布
  console.log('\n' + chalk.bold('🔍 矛盾类型分布'));
  console.log(chalk.gray('-'.repeat(50)));
  for (const [pattern, count] of Object.entries(report.patternDistribution)) {
    const label = pattern.replace(/_/g, ' ').toLowerCase();
    if (count > 0) {
      console.log(`  ${chalk.gray(label + ':')} ${chalk.yellow(count)}`);
    }
  }

  // 失败任务详情
  if (report.failedTasks > 0) {
    console.log('\n' + chalk.bold.red('⚠ 失败任务'));
    console.log(chalk.gray('-'.repeat(50)));
    for (const result of report.taskResults) {
      if (!result.success) {
        console.log(`  ${chalk.red('✗')} ${chalk.gray(result.taskName)}`);
        console.log(`    ${chalk.red(result.error || '未知错误')}`);
      }
    }
  }

  // 任务耗时汇总
  console.log('\n' + chalk.bold('⏱ 任务耗时'));
  console.log(chalk.gray('-'.repeat(50)));
  for (const result of report.taskResults) {
    const duration = (result.duration / 1000).toFixed(1);
    const status = result.success ? chalk.green('✓') : chalk.red('✗');
    console.log(`  ${status} ${chalk.gray(result.taskName)}: ${chalk.white(duration + 's')}`);
  }

  console.log('\n' + chalk.bold.blue('='.repeat(60)));
}

/**
 * 运行批量分析
 */
export async function runBatchAnalysis(
  configPath: string,
  globalArgs: { output: string; format: 'cli' | 'html' | 'json'; tolerance: number; parallel: boolean }
): Promise<CrossBatchReport> {
  console.log(chalk.bold.blue('\n🔄 批量分析模式'));
  console.log(chalk.gray('━'.repeat(50)));
  console.log(`  ${chalk.gray('配置文件:')} ${chalk.white(configPath)}`);
  console.log(`  ${chalk.gray('并行模式:')} ${globalArgs.parallel ? chalk.green('启用') : chalk.gray('禁用')}`);

  // 解析配置文件
  const config = await parseBatchConfig(configPath);

  console.log(`  ${chalk.gray('任务数量:')} ${chalk.white(config.tasks.length)}`);

  if (config.tasks.length === 0) {
    console.log(chalk.yellow('\n⚠ 配置文件中没有任务'));
    return {
      totalTasks: 0,
      successfulTasks: 0,
      failedTasks: 0,
      totalFiles: 0,
      totalRecords: 0,
      totalContradictions: 0,
      averageIntegrityScore: 100,
      patternDistribution: {
        [ContradictionPattern.FORWARD_DATING]: 0,
        [ContradictionPattern.BACKWARD_DATING]: 0,
        [ContradictionPattern.SEQUENCE_VIOLATION]: 0,
        [ContradictionPattern.TZ_MISMATCH]: 0,
        [ContradictionPattern.ZERO_DURATION]: 0,
        [ContradictionPattern.IMPOSSIBLE_INTERVAL]: 0,
        [ContradictionPattern.COVERAGE_CHECK]: 0,
      },
      taskResults: [],
      analyzedAt: new Date(),
    };
  }

  // 验证任务配置
  for (let i = 0; i < config.tasks.length; i++) {
    const task = config.tasks[i];
    if (!task.input) {
      throw new Error(`任务 #${i + 1} 缺少必需字段 'input'`);
    }
  }

  // 执行任务
  const results = globalArgs.parallel
    ? await executeTasksParallel(config.tasks, globalArgs)
    : await executeTasksSequential(config.tasks, globalArgs);

  // 生成跨批次汇总报告
  const crossBatchReport = generateCrossBatchReport(results);

  // 打印汇总报告
  printCrossBatchReport(crossBatchReport, true);

  return crossBatchReport;
}

/**
 * 导出批量汇总报告（JSON 格式）
 */
export async function exportBatchReport(
  report: CrossBatchReport,
  outputDir: string
): Promise<string> {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outputPath = path.join(outputDir, `batch-report-${timestamp}.json`);

  await fs.ensureDir(outputDir);
  await fs.writeJson(outputPath, report, { spaces: 2 });

  return outputPath;
}