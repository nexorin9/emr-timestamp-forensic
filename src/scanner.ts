/**
 * 文件系统扫描器
 * 递归扫描目录，支持 glob 模式过滤
 */

import fs from 'fs-extra';
import path from 'path';

export interface ScanOptions {
  recursive: boolean;
  pattern: string;
}

export interface ScanResult {
  files: string[];
  scannedDirs: number;
  matchedFiles: number;
  skippedDirs: number;
}

// 系统目录列表（跳过）
const SYSTEM_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
  'dist',
  'build',
  'coverage',
  '.next',
  '.nuxt',
  'target',
  '.cache',
  '.tmp',
  'logs',
]);

/**
 * 将 glob 模式转换为正则表达式
 * 支持: *.json, *.xml, *.csv, *.*
 */
function globToRegex(pattern: string): RegExp {
  // 转义特殊正则字符（除了 *）
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  // 将 * 转换为 .*，** 转换为匹配目录的pattern
  const regexStr = escaped.replace(/\*\*/g, '.*').replace(/\*/g, '[^/\\\\]*');
  return new RegExp(`^${regexStr}$`, 'i');
}

/**
 * 检查文件名是否符合 glob 模式
 */
function matchesPattern(filename: string, pattern: string): boolean {
  if (pattern === '*' || pattern === '*.*') {
    return true;
  }
  const regex = globToRegex(pattern);
  return regex.test(filename);
}

/**
 * 检查是否为系统目录
 */
function isSystemDir(dirname: string): boolean {
  return SYSTEM_DIRS.has(dirname);
}

// 扫描累加器
interface ScanAccumulator {
  files: string[];
  scannedDirs: number;
  matchedFiles: number;
  skippedDirs: number;
}

/**
 * 递归扫描目录
 */
async function scanDir(
  dirPath: string,
  options: ScanOptions,
  accumulator: ScanAccumulator
): Promise<void> {
  accumulator.scannedDirs++;

  let entries: fs.Dirent[];
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    // 无法读取目录，跳过
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      // 跳过系统目录
      if (isSystemDir(entry.name)) {
        accumulator.skippedDirs++;
        continue;
      }

      // 如果是递归模式，继续扫描子目录
      if (options.recursive) {
        await scanDir(fullPath, options, accumulator);
      }
    } else if (entry.isFile()) {
      // 检查文件是否匹配模式
      if (matchesPattern(entry.name, options.pattern)) {
        accumulator.files.push(fullPath);
        accumulator.matchedFiles++;
      }
    }
  }
}

/**
 * 扫描文件或目录
 */
export async function scan(inputPath: string, options: ScanOptions): Promise<ScanResult> {
  const accumulator: ScanAccumulator = {
    files: [],
    scannedDirs: 0,
    matchedFiles: 0,
    skippedDirs: 0,
  };

  const inputStats = await fs.stat(inputPath);

  if (inputStats.isFile()) {
    // 如果输入是文件，直接检查是否匹配模式
    const filename = path.basename(inputPath);
    if (matchesPattern(filename, options.pattern)) {
      accumulator.files.push(inputPath);
      accumulator.matchedFiles = 1;
    }
    return {
      files: accumulator.files,
      scannedDirs: 0,
      matchedFiles: accumulator.matchedFiles,
      skippedDirs: 0,
    };
  }

  // 如果是目录，递归扫描
  await scanDir(inputPath, options, accumulator);

  return {
    files: accumulator.files,
    scannedDirs: accumulator.scannedDirs,
    matchedFiles: accumulator.matchedFiles,
    skippedDirs: accumulator.skippedDirs,
  };
}

// CLI 导出（用于独立测试）
export { scanDir, matchesPattern, isSystemDir };