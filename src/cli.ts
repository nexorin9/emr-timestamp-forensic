#!/usr/bin/env node

import { Command } from 'commander';
import fs from 'fs-extra';
import path from 'path';

export interface CliArgs {
  input: string;
  output: string;
  format: 'cli' | 'html' | 'json';
  verbose: boolean;
  recursive: boolean;
  pattern: string;
  tolerance: number;
  config: string | null;
  parallel: boolean;
  ignore: string | null;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const program = new Command();

  program
    .name('emr-timestamp-forensic')
    .description('病历时间戳取证工具 - 提取电子病历文档的多维度时间戳元数据，检测逻辑矛盾模式')
    .version('1.0.0')
    .requiredOption('-i, --input <path>', '病历文件或目录路径（必选）')
    .option('-o, --output <path>', '报告输出路径', './reports')
    .option('-f, --format <format>', '报告格式 (cli|html|json)', 'cli')
    .option('-v, --verbose', '显示详细输出', false)
    .option('-r, --recursive', '递归扫描子目录', false)
    .option('-p, --pattern <pattern>', '文件过滤模式（如 *.json, *.xml）', '*')
    .option('-t, --tolerance <seconds>', '时钟漂移容差（秒）', '5')
    .option('-c, --config <path>', '批量分析配置文件路径')
    .option('--parallel', '并发分析多个任务', false)
    .option('--ignore <path>', '.forensicignore 配置文件路径');

  program.parse(argv);

  const opts = program.opts();

  // Validate input path exists
  const inputPath = path.resolve(opts.input);
  if (!fs.existsSync(inputPath)) {
    console.error(`错误: 输入路径不存在: ${inputPath}`);
    process.exit(1);
  }

  // Validate format
  const validFormats = ['cli', 'html', 'json'];
  if (!validFormats.includes(opts.format)) {
    console.error(`错误: 无效的格式 "${opts.format}"，支持的格式: ${validFormats.join(', ')}`);
    process.exit(1);
  }

  return {
    input: inputPath,
    output: path.resolve(opts.output),
    format: opts.format,
    verbose: opts.verbose,
    recursive: opts.recursive,
    pattern: opts.pattern,
    tolerance: parseInt(opts.tolerance, 10),
    config: opts.config ? path.resolve(opts.config) : null,
    parallel: opts.parallel,
    ignore: opts.ignore ? path.resolve(opts.ignore) : null,
  };
}
