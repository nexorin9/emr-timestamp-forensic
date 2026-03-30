/**
 * CSV 格式时间戳解析器
 */

import fs from 'fs-extra';
import { TimestampRecord, TimestampType } from '../types.js';

/**
 * 简单 CSV 解析（不依赖外部库）
 */
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        // 转义的引号
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result;
}

/**
 * 从列名推断时间戳类型
 */
function inferTimestampType(columnName: string): TimestampType | null {
  const name = columnName.toLowerCase();

  if (name.includes('created') || name.includes('creation') || name.includes('建立')) {
    return TimestampType.CREATED;
  }
  if (name.includes('modified') || name.includes('modification') || name.includes('修改')) {
    return TimestampType.MODIFIED;
  }
  if (name.includes('accessed') || name.includes('access') || name.includes('访问')) {
    return TimestampType.ACCESSED;
  }
  if (name.includes('printed') || name.includes('print') || name.includes('打印')) {
    return TimestampType.PRINTED;
  }
  if (name.includes('archived') || name.includes('archive') || name.includes('归档')) {
    return TimestampType.ARCHIVED;
  }
  if (name.includes('signed') || name.includes('sign') || name.includes('签名')) {
    return TimestampType.SIGNED;
  }

  return null;
}

/**
 * 解析日期字符串
 */
function parseDate(dateStr: string): Date | null {
  if (!dateStr || typeof dateStr !== 'string') {
    return null;
  }

  const trimmed = dateStr.trim();

  // ISO 8601 格式
  if (/^\d{4}-\d{2}-\d{2}T?\d{2}:\d{2}:\d{2}/.test(trimmed)) {
    const date = new Date(trimmed);
    if (!isNaN(date.getTime())) {
      return date;
    }
  }

  // 中文日期格式 YYYY/MM/DD 或 YYYY-MM-DD
  if (/^\d{4}[-\/]\d{2}[-\/]\d{2}/.test(trimmed)) {
    const date = new Date(trimmed);
    if (!isNaN(date.getTime())) {
      return date;
    }
  }

  // 纯日期 YYYYMMDD
  if (/^\d{8}$/.test(trimmed)) {
    const year = parseInt(trimmed.substring(0, 4), 10);
    const month = parseInt(trimmed.substring(4, 6), 10) - 1;
    const day = parseInt(trimmed.substring(6, 8), 10);
    return new Date(year, month, day);
  }

  return null;
}

/**
 * 解析 CSV 格式时间戳
 */
export async function parseCsvTimestamps(filePath: string): Promise<TimestampRecord[]> {
  const content = await fs.readFile(filePath, 'utf-8');
  const lines = content.split(/\r?\n/).filter(line => line.trim());
  const records: TimestampRecord[] = [];

  if (lines.length < 2) {
    return records; // 需要至少标题行和数据行
  }

  // 解析表头
  const headers = parseCsvLine(lines[0]);

  // 找出时间戳相关的列
  const timestampColumns: Array<{ index: number; type: TimestampType }> = [];

  for (let i = 0; i < headers.length; i++) {
    const type = inferTimestampType(headers[i]);
    if (type) {
      timestampColumns.push({ index: i, type });
    }
  }

  // 解析数据行
  for (let rowIdx = 1; rowIdx < lines.length; rowIdx++) {
    const values = parseCsvLine(lines[rowIdx]);

    for (const { index, type } of timestampColumns) {
      if (index < values.length) {
        const dateStr = values[index];
        const parsedDate = parseDate(dateStr);

        if (parsedDate) {
          records.push({
            type,
            timestamp: parsedDate,
            source: 'csv',
            file: filePath,
          });
        }
      }
    }
  }

  return records;
}
