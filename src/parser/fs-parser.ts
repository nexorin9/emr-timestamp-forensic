/**
 * 文件系统元数据解析器
 * 从文件 stat 中提取时间戳信息
 */

import fs from 'fs-extra';
import path from 'path';
import { TimestampRecord, TimestampType } from '../types.js';

/**
 * 从文件系统 stat 解析时间戳
 */
export async function parseFsTimestamps(filePath: string): Promise<TimestampRecord[]> {
  const records: TimestampRecord[] = [];

  try {
    const stats = await fs.stat(filePath);

    // 文件创建时间（部分文件系统支持）
    if (stats.birthtime && stats.birthtime instanceof Date) {
      records.push({
        type: TimestampType.CREATED,
        timestamp: stats.birthtime,
        source: 'filesystem',
        file: filePath,
      });
    }

    // 文件修改时间
    if (stats.mtime && stats.mtime instanceof Date) {
      records.push({
        type: TimestampType.MODIFIED,
        timestamp: stats.mtime,
        source: 'filesystem',
        file: filePath,
      });
    }

    // 文件访问时间
    if (stats.atime && stats.atime instanceof Date) {
      records.push({
        type: TimestampType.ACCESSED,
        timestamp: stats.atime,
        source: 'filesystem',
        file: filePath,
      });
    }

    // 文件状态更改时间
    if (stats.ctime && stats.ctime instanceof Date) {
      // ctime 通常不直接映射到业务时间戳类型
      // 但可以作为额外参考
    }

  } catch (error) {
    console.warn(`无法读取文件 stat: ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
  }

  return records;
}

/**
 * 获取目录中所有文件的时间戳
 */
export async function parseDirectoryTimestamps(
  dirPath: string,
  options?: {
    recursive?: boolean;
    pattern?: string;
    excludeDirs?: string[];
  }
): Promise<Map<string, TimestampRecord[]>> {
  const results = new Map<string, TimestampRecord[]>();
  const { recursive = false, pattern = '*', excludeDirs = ['node_modules', '.git', '.svn'] } = options || {};

  async function scanDir(currentPath: string): Promise<void> {
    try {
      const entries = await fs.readdir(currentPath, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(currentPath, entry.name);

        if (entry.isDirectory() && recursive) {
          // 排除特定目录
          if (!excludeDirs.includes(entry.name)) {
            await scanDir(fullPath);
          }
        } else if (entry.isFile()) {
          // 应用文件模式过滤
          if (pattern === '*' || matchesPattern(entry.name, pattern)) {
            const records = await parseFsTimestamps(fullPath);
            if (records.length > 0) {
              results.set(fullPath, records);
            }
          }
        }
      }
    } catch (error) {
      console.warn(`扫描目录失败: ${currentPath}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  await scanDir(dirPath);
  return results;
}

/**
 * 简单 glob 模式匹配
 */
function matchesPattern(filename: string, pattern: string): boolean {
  // 简单实现，支持 * 和 ?
  const regexPattern = pattern
    .replace(/\./g, '\\.')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');

  const regex = new RegExp(`^${regexPattern}$`, 'i');
  return regex.test(filename);
}
