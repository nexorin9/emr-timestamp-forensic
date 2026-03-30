/**
 * 批量分析模式
 * 支持通过配置文件批量执行多个分析任务，生成跨批次汇总报告
 */

import fs from 'fs-extra';
import path from 'path';
import chalk from 'chalk';
import { analyze, AnalyzerOptions } from './analyzer.js';
import { SummaryReport, ContradictionPattern } from './types.js';
import { generateCliReport } from './reporters/cli-reporter.js';
import { generateHtmlReportFile } from './reporters/html-reporter.js';
import { exportJsonReport } from './reporters/json-reporter.js';
import { CliArgs } from './cli.js';

// 批量任务配置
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

// 批量配置文件格式
export interface BatchConfig {
  version: string;
  tasks: BatchTask[];
}

// 批量分析汇总报告
export interface BatchSummaryReport {
  totalTasks: number;
  successfulTasks: number;
  failedTasks: number;
  totalFiles: number;
  successfulFiles: number;
  failedFiles: number;
  totalRecords: number;
  totalContradictions: number;
  averageIntegrityScore: number;
  taskReports: BatchTaskResult[];
  analyzedAt: Date;
}

export interface BatchTaskResult {
  name: string;
  input: string;
  success: boolean;
  report?: SummaryReport;
  error?: string;
}

/**
 * 加载并解析批量配置文件
 */
export async function loadBatchConfig(configPath: string): Promise<BatchConfig> {
  const resolvedPath = path.resolve(configPath);

  if (!await fs.pathExists(resolvedPath)) {
    throw new Error(`批量配置文件不存在: ${resolvedPath}`);
  }

  const content = await fs.readFile(resolvedPath, 'utf-8');
  const ext = path.extname(resolvedPath).toLowerCase();

  let config: BatchConfig;

  if (ext === '.json' || ext === '.jsonc') {
    config = JSON.parse(content);
  } else if (ext === '.yaml' || ext === '.yml') {
    // 简单的 YAML 解析（仅支持基本格式）
    config = parseYAML(content);
  } else {
    throw new Error(`不支持的配置文件格式: ${ext}，仅支持 .json, .yaml, .yml`);
  }

  // 验证配置
  if (!config.tasks || !Array.isArray(config.tasks)) {
    throw new Error('配置文件缺少 tasks 数组');
  }

  if (config.tasks.length === 0) {
    throw new Error('任务列表为空');
  }

  // 设置默认值
  for (const task of config.tasks) {
    if (!task.name) {
      task.name = path.basename(task.input);
    }
    if (!task.output) {
      task.output = './reports';
    }
    if (!task.format) {
      task.format = 'cli';
    }
    if (task.recursive === undefined) {
      task.recursive = false;
    }
    if (!task.pattern) {
      task.pattern = '*';
    }
    if (task.tolerance === undefined) {
      task.tolerance = 5;
    }
    if (task.verbose === undefined) {
      task.verbose = false;
    }
  }

  return config;
}

/**
 * 简单的 YAML 解析（仅支持基本格式）
 */
function parseYAML(content: string): BatchConfig {
  const lines = content.split('\n');
  const config: BatchConfig = { version: '1.0', tasks: [] };
  let currentTask: Partial<BatchTask> | null = null;
  let inTasks = false;
  let taskIndent = 0;

  for (let line of lines) {
    // 移除行尾注释
    const commentIndex = line.indexOf('#');
    if (commentIndex !== -1) {
      line = line.substring(0, commentIndex);
    }

    // 计算缩进
    const indent = line.search(/\S/);
    if (indent === -1) continue; // 空行

    line = line.trim();

    if (line === 'tasks:') {
      inTasks = true;
      continue;
    }

    if (inTasks) {
      if (line.startsWith('-')) {
        // 新任务开始
        if (currentTask && currentTask.name) {
          config.tasks.push(currentTask as BatchTask);
        }
        currentTask = {};
        taskIndent = indent;
      } else if (currentTask) {
        const [key, ...valueParts] = line.split(':');
        const value = valueParts.join(':').trim();

        if (key === 'name') currentTask.name = value;
        else if (key === 'input') currentTask.input = value;
        else if (key === 'output') currentTask.output = value;
        else if (key === 'format') currentTask.format = value as 'cli' | 'html' | 'json';
        else if (key === 'recursive') currentTask.recursive = value === 'true';
        else if (key === 'pattern') currentTask.pattern = value;
        else if (key === 'tolerance') currentTask.tolerance = parseInt(value, 10);
        else if (key === 'verbose') currentTask.verbose = value === 'true';
      }
    }
  }

  // 添加最后一个任务
  if (currentTask && currentTask.name) {
    config.tasks.push(currentTask as BatchTask);
  }

  return config;
}

/**
 * 执行单个批量任务
 */
async function executeTask(
  task: BatchTask,
  globalArgs: Partial<CliArgs>
): Promise<BatchTaskResult> {
  console.log(chalk.bold.blue(`\n▶ 执行任务: ${chalk.cyan(task.name)}`));
  console.log(chalk.gray(`  输入: ${task.input}`));
  console.log(chalk.gray(`  格式: ${task.format || 'cli'}`));

  const taskArgs: CliArgs = {
    input: task.input,
    output: task.output || globalArgs.output || './reports',
    format: task.format || 'cli',
    verbose: task.verbose || false,
    recursive: task.recursive || false,
    pattern: task.pattern || '*',
    tolerance: task.tolerance || 5,
    config: null,
    parallel: false,
    ignore: null,
  };

  try {
    // 验证输入路径
    if (!await fs.pathExists(task.input)) {
      throw new Error(`输入路径不存在: ${task.input}`);
    }

    const analyzerOptions: AnalyzerOptions = {
      recursive: task.recursive || false,
      pattern: task.pattern || '*',
      tolerance: task.tolerance || 5,
      verbose: task.verbose || false,
    };

    const report = await analyze(task.input, analyzerOptions);

    return {
      name: task.name,
      input: task.input,
      success: true,
      report,
    };
  } catch (error) {
    return {
      name: task.name,
      input: task.input,
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * 合并多个任务的报告为汇总报告
 */
function mergeReports(taskResults: BatchTaskResult[]): BatchSummaryReport {
  const successfulTasks = taskResults.filter(t => t.success);
  const failedTasks = taskResults.filter(t => !t.success);

  let totalFiles = 0;
  let successfulFiles = 0;
  let failedFiles = 0;
  let totalRecords = 0;
  let totalContradictions = 0;
  let scoreSum = 0;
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
    if (result.report) {
      totalFiles += result.report.totalFiles;
      successfulFiles += result.report.successfulFiles;
      failedFiles += result.report.failedFiles;
      totalRecords += result.report.totalRecords;
      totalContradictions += result.report.totalContradictions;

      for (const [pattern, count] of Object.entries(result.report.patternDistribution)) {
        patternDistribution[pattern as ContradictionPattern] += count;
      }

      if (result.report.averageIntegrityScore > 0) {
        scoreSum += result.report.averageIntegrityScore;
        scoreCount++;
      }
    }
  }

  const averageIntegrityScore = scoreCount > 0 ? scoreSum / scoreCount : 100;

  return {
    totalTasks: taskResults.length,
    successfulTasks: successfulTasks.length,
    failedTasks: failedTasks.length,
    totalFiles,
    successfulFiles,
    failedFiles,
    totalRecords,
    totalContradictions,
    averageIntegrityScore,
    taskReports: taskResults,
    analyzedAt: new Date(),
  };
}

/**
 * 打印批量分析汇总报告
 */
function printBatchSummary(summary: BatchSummaryReport, verbose: boolean): void {
  console.log('\n' + chalk.bold.green('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log(chalk.bold.green('  批量分析汇总报告'));
  console.log(chalk.bold.green('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));

  console.log(`  ${chalk.gray('任务统计:')} ${chalk.green(summary.successfulTasks)}/${chalk.white(summary.totalTasks)} 成功`);
  if (summary.failedTasks > 0) {
    console.log(`  ${chalk.gray('失败任务:')} ${chalk.red(summary.failedTasks)}`);
  }

  console.log(chalk.gray('  ─────────────────────────────────────'));
  console.log(`  ${chalk.gray('处理文件数:')} ${chalk.white(summary.totalFiles)}`);
  console.log(`  ${chalk.gray('成功:')} ${chalk.green(summary.successfulFiles)}`);
  console.log(`  ${chalk.gray('失败:')} ${chalk.red(summary.failedFiles)}`);
  console.log(`  ${chalk.gray('总时间戳记录:')} ${chalk.white(summary.totalRecords)}`);
  console.log(`  ${chalk.gray('总矛盾数:')} ${chalk.yellow(summary.totalContradictions)}`);
  console.log(`  ${chalk.gray('平均诚信指数:')} ${summary.averageIntegrityScore >= 70 ? chalk.green(summary.averageIntegrityScore.toFixed(1)) : chalk.red(summary.averageIntegrityScore.toFixed(1))}`);

  console.log(chalk.bold.green('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));

  // 打印失败任务
  if (summary.failedTasks > 0) {
    console.log(chalk.bold.red('\n⚠ 失败任务'));
    console.log(chalk.bold.red('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
    for (const task of summary.taskReports) {
      if (!task.success) {
        console.log(`  ${chalk.red('✗')} ${chalk.cyan(task.name)}: ${task.error}`);
      }
    }
  }

  // 打印各任务概览
  if (verbose) {
    console.log(chalk.bold.cyan('\n各任务详情'));
    console.log(chalk.bold.cyan('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
    for (const task of summary.taskReports) {
      if (task.success && task.report) {
        const statusIcon = task.report.averageIntegrityScore >= 70 ? chalk.green('✓') : chalk.red('✗');
        console.log(`\n  ${statusIcon} ${chalk.cyan(task.name)}`);
        console.log(`     ${chalk.gray('文件:')} ${chalk.white(task.report.totalFiles)}`);
        console.log(`     ${chalk.gray('矛盾:')} ${chalk.yellow(task.report.totalContradictions)}`);
        console.log(`     ${chalk.gray('诚信指数:')} ${task.report.averageIntegrityScore >= 70 ? chalk.green(task.report.averageIntegrityScore.toFixed(1)) : chalk.red(task.report.averageIntegrityScore.toFixed(1))}`);
      }
    }
  }
}

/**
 * 生成批量分析输出文件
 */
async function generateBatchReports(
  summary: BatchSummaryReport,
  args: CliArgs
): Promise<void> {
  const outputDir = path.resolve(args.output || './reports');
  await fs.ensureDir(outputDir);

  // 生成 HTML 汇总报告
  if (args.format.includes('html') || args.format === 'html') {
    try {
      const htmlPath = path.join(outputDir, `batch-report-${Date.now()}.html`);
      const htmlContent = generateBatchHtmlReport(summary);
      await fs.writeFile(htmlPath, htmlContent, 'utf-8');
      console.log(chalk.bold.green(`\n✓ HTML 批量报告已生成: ${htmlPath}`));
    } catch (error) {
      console.error(chalk.red(`\n✗ 生成 HTML 批量报告失败:`), error);
    }
  }

  // 生成 JSON 汇总报告
  if (args.format.includes('json') || args.format === 'json') {
    try {
      const jsonPath = path.join(outputDir, `batch-report-${Date.now()}.json`);
      await fs.writeFile(jsonPath, JSON.stringify(summary, null, 2), 'utf-8');
      console.log(chalk.bold.green(`\n✓ JSON 批量报告已生成: ${jsonPath}`));
    } catch (error) {
      console.error(chalk.red(`\n✗ 生成 JSON 批量报告失败:`), error);
    }
  }
}

/**
 * 生成 HTML 批量报告
 */
function generateBatchHtmlReport(summary: BatchSummaryReport): string {
  const scoreColor = summary.averageIntegrityScore >= 70 ? '#22c55e' : summary.averageIntegrityScore >= 50 ? '#f59e0b' : '#ef4444';

  let taskRows = '';
  for (const task of summary.taskReports) {
    if (task.success && task.report) {
      const score = task.report.averageIntegrityScore;
      const scoreClass = score >= 70 ? 'high' : score >= 50 ? 'medium' : 'low';
      taskRows += `
        <tr>
          <td>${task.name}</td>
          <td>${task.report.totalFiles}</td>
          <td>${task.report.totalContradictions}</td>
          <td><span class="score ${scoreClass}">${score.toFixed(1)}</span></td>
          <td>${task.success ? '✓' : '✗'}</td>
        </tr>`;
    } else {
      taskRows += `
        <tr>
          <td>${task.name}</td>
          <td colspan="3" style="color: #ef4444;">失败: ${task.error}</td>
          <td style="color: #ef4444;">✗</td>
        </tr>`;
    }
  }

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>批量分析汇总报告</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; padding: 20px; }
    .container { max-width: 1200px; margin: 0 auto; }
    h1 { color: #1a1a2e; margin-bottom: 20px; }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin-bottom: 30px; }
    .stat { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    .stat-label { color: #666; font-size: 14px; }
    .stat-value { font-size: 28px; font-weight: bold; color: #1a1a2e; margin-top: 5px; }
    .score { padding: 4px 8px; border-radius: 4px; color: white; }
    .score.high { background: #22c55e; }
    .score.medium { background: #f59e0b; }
    .score.low { background: #ef4444; }
    table { width: 100%; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    th { background: #1a1a2e; color: white; padding: 15px; text-align: left; }
    td { padding: 12px 15px; border-bottom: 1px solid #eee; }
    tr:last-child td { border-bottom: none; }
    .footer { margin-top: 20px; text-align: center; color: #666; font-size: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <h1>批量分析汇总报告</h1>
    <div class="summary">
      <div class="stat">
        <div class="stat-label">任务成功</div>
        <div class="stat-value">${summary.successfulTasks}/${summary.totalTasks}</div>
      </div>
      <div class="stat">
        <div class="stat-label">处理文件</div>
        <div class="stat-value">${summary.totalFiles}</div>
      </div>
      <div class="stat">
        <div class="stat-label">总矛盾数</div>
        <div class="stat-value" style="color: #f59e0b;">${summary.totalContradictions}</div>
      </div>
      <div class="stat">
        <div class="stat-label">平均诚信指数</div>
        <div class="stat-value" style="color: ${scoreColor};">${summary.averageIntegrityScore.toFixed(1)}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>任务名称</th>
          <th>文件数</th>
          <th>矛盾数</th>
          <th>诚信指数</th>
          <th>状态</th>
        </tr>
      </thead>
      <tbody>
        ${taskRows}
      </tbody>
    </table>
    <div class="footer">
      生成时间: ${new Date().toLocaleString('zh-CN')}
    </div>
  </div>
</body>
</html>`;
}

/**
 * 执行批量分析
 */
export async function runBatch(configPath: string, args: CliArgs): Promise<void> {
  console.log(chalk.bold.blue('\n🔍 批量分析模式'));
  console.log(chalk.gray('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log(`  ${chalk.gray('配置文件:')} ${chalk.white(configPath)}`);

  // 加载配置文件
  let config: BatchConfig;
  try {
    config = await loadBatchConfig(configPath);
  } catch (error) {
    console.error(chalk.red(`\n✗ 加载配置文件失败:`), error instanceof Error ? error.message : error);
    process.exit(1);
  }

  console.log(`  ${chalk.gray('任务数量:')} ${chalk.white(config.tasks.length)}`);
  console.log(`  ${chalk.gray('并发模式:')} ${args.parallel ? chalk.green('启用') : chalk.gray('禁用')}`);
  console.log('');

  const taskResults: BatchTaskResult[] = [];

  if (args.parallel) {
    // 并发执行
    console.log(chalk.bold.cyan('▶ 并发执行所有任务...'));

    const promises = config.tasks.map(task => executeTask(task, args));
    const results = await Promise.all(promises);
    taskResults.push(...results);
  } else {
    // 顺序执行
    console.log(chalk.bold.cyan('▶ 顺序执行所有任务...'));

    for (let i = 0; i < config.tasks.length; i++) {
      const task = config.tasks[i];
      console.log(chalk.gray(`\n[${i + 1}/${config.tasks.length}]`));
      const result = await executeTask(task, args);
      taskResults.push(result);
    }
  }

  // 合并报告
  const summary = mergeReports(taskResults);

  // 打印汇总报告
  printBatchSummary(summary, args.verbose);

  // 生成输出文件
  if (args.format !== 'cli') {
    await generateBatchReports(summary, args);
  }
}
