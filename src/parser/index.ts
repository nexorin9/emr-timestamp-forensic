/**
 * 时间戳解析引擎 - 统一解析入口
 */

import path from 'path';
import { TimestampRecord } from '../types.js';
import { parseJsonTimestamps } from './json-parser.js';
import { parseXmlTimestamps } from './xml-parser.js';
import { parseCsvTimestamps } from './csv-parser.js';
import { parseFsTimestamps } from './fs-parser.js';

export interface ParserOptions {
  recursive?: boolean;
  pattern?: string;
}

/**
 * 根据文件扩展名选择合适的解析器
 */
function getParserForFile(filePath: string): ((filePath: string) => Promise<TimestampRecord[]>) | null {
  const ext = path.extname(filePath).toLowerCase();

  switch (ext) {
    case '.json':
      return parseJsonTimestamps;
    case '.xml':
    case '.cda':
      return parseXmlTimestamps;
    case '.csv':
      return parseCsvTimestamps;
    default:
      // 对于未知格式，尝试文件系统解析
      return parseFsTimestamps;
  }
}

/**
 * 解析单个文件的时间戳
 */
export async function parseFile(filePath: string): Promise<TimestampRecord[]> {
  const parser = getParserForFile(filePath);

  if (!parser) {
    console.warn(`不支持的文件格式: ${filePath}`);
    return [];
  }

  try {
    return await parser(filePath);
  } catch (error) {
    console.warn(`解析文件失败 ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

/**
 * 解析多个文件
 */
export async function parseFiles(
  filePaths: string[],
  options?: ParserOptions
): Promise<Map<string, TimestampRecord[]>> {
  const results = new Map<string, TimestampRecord[]>();

  for (const filePath of filePaths) {
    const records = await parseFile(filePath);
    results.set(filePath, records);
  }

  return results;
}

/**
 * 检测文件类型
 */
export function detectFileType(filePath: string): 'json' | 'xml' | 'csv' | 'unknown' {
  const ext = path.extname(filePath).toLowerCase();

  switch (ext) {
    case '.json':
      return 'json';
    case '.xml':
    case '.cda':
      return 'xml';
    case '.csv':
      return 'csv';
    default:
      return 'unknown';
  }
}

export { parseJsonTimestamps, parseXmlTimestamps, parseCsvTimestamps, parseFsTimestamps };
