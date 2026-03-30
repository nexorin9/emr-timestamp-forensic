import { parseCliArgs, CliArgs } from './cli.js';
import { SummaryReport, CLIArgs } from './types.js';
import { analyze } from './analyzer.js';
import { runBatchAnalysis, exportBatchReport, CrossBatchReport } from './batch-analyzer.js';
import { generateCliReport } from './reporters/cli-reporter.js';
import { generateHtmlReportFile } from './reporters/html-reporter.js';
import { exportJsonReport } from './reporters/json-reporter.js';
import { loadIgnoreConfig } from './config/ignore-config.js';
import chalk from 'chalk';

export interface GlobalState {
  args: CliArgs;
}

const state: GlobalState = {
  args: parseCliArgs(process.argv),
};

export function getState(): GlobalState {
  return state;
}

export function getArgs(): CliArgs {
  return state.args;
}

export { parseCliArgs };
export type { CliArgs };

/**
 * 解析格式参数，支持逗号分隔的多格式（如 "cli,html,json"）
 */
function parseFormats(formatStr: string): Array<'cli' | 'html' | 'json'> {
  const validFormats: Array<'cli' | 'html' | 'json'> = ['cli', 'html', 'json'];
  const formats = formatStr.split(',').map(f => f.trim().toLowerCase());
  const result: Array<'cli' | 'html' | 'json'> = [];

  for (const f of formats) {
    if (validFormats.includes(f as 'cli' | 'html' | 'json') && !result.includes(f as 'cli' | 'html' | 'json')) {
      result.push(f as 'cli' | 'html' | 'json');
    }
  }

  // 默认至少包含 cli
  if (result.length === 0) {
    result.push('cli');
  }

  return result;
}

/**
 * 生成输出文件名（避免覆盖）
 */
function generateOutputFilename(format: 'html' | 'json', outputDir: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  if (format === 'html') {
    return `${outputDir}/forensic-report-${timestamp}.html`;
  }
  return `${outputDir}/forensic-report-${timestamp}.json`;
}

/**
 * 验证并处理输出路径冲突
 */
async function ensureOutputPath(outputPath: string): Promise<string> {
  const fs = await import('fs-extra');
  const path = await import('path');
  const resolved = path.resolve(outputPath);
  await fs.ensureDir(resolved);
  return resolved;
}

/**
 * 根据格式参数调用对应的报告器
 */
export async function generateReports(
  summary: SummaryReport,
  args: CliArgs
): Promise<void> {
  const formats = parseFormats(args.format);
  const outputDir = await ensureOutputPath(args.output || './reports');

  for (const format of formats) {
    try {
      switch (format) {
        case 'cli':
          // CLI 报告直接输出到控制台
          generateCliReport(summary, args.verbose);
          break;

        case 'html':
          const htmlPath = await generateHtmlReportFile(summary, outputDir);
          console.log(chalk.bold.green(`\n✓ HTML 报告已生成: ${htmlPath}`));
          break;

        case 'json':
          const jsonPath = await exportJsonReport(summary, args as CLIArgs, outputDir);
          console.log(chalk.bold.green(`\n✓ JSON 报告已生成: ${jsonPath}`));
          break;
      }
    } catch (error) {
      console.error(chalk.red(`\n✗ 生成 ${format.toUpperCase()} 报告失败:`), error);
    }
  }
}

/**
 * 运行完整分析流程：分析 → 生成报告
 */
export async function run(): Promise<void> {
  const args = getArgs();

  try {
    // 检测是否为批量分析模式
    if (args.config) {
      // 批量分析模式
      const batchReport = await runBatchAnalysis(args.config, {
        output: args.output,
        format: args.format,
        tolerance: args.tolerance,
        parallel: args.parallel,
      });

      // 如果配置了 JSON 输出，导出批量汇总报告
      if (args.format === 'json' || args.format.includes('json')) {
        const outputDir = await ensureOutputPath(args.output || './reports');
        const batchReportPath = await exportBatchReport(batchReport, outputDir);
        console.log(chalk.bold.green(`\n✓ 批量汇总报告已生成: ${batchReportPath}`));
      }
    } else {
      // 单任务分析模式
      // 加载忽略配置文件
      const ignoreConfig = await loadIgnoreConfig(args.ignore);

      const summary = await analyze(args.input, {
        recursive: args.recursive,
        pattern: args.pattern,
        tolerance: args.tolerance,
        verbose: args.verbose,
        ignoreConfig
      });

      await generateReports(summary, args);
    }
  } catch (error) {
    console.error(chalk.red('\n分析过程出错:'), error);
    process.exit(1);
  }
}
