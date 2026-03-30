/**
 * XML 格式（CDA 文档）时间戳解析器
 */

import fs from 'fs-extra';
import { TimestampRecord, TimestampType } from '../types.js';

/**
 * 从 XML 标签名推断时间戳类型
 */
function inferTimestampType(tagName: string): TimestampType | null {
  const name = tagName.toLowerCase();

  if (name.includes('creation') || name.includes('created')) {
    return TimestampType.CREATED;
  }
  if (name.includes('modification') || name.includes('modified')) {
    return TimestampType.MODIFIED;
  }
  if (name.includes('access') || name.includes('accessed')) {
    return TimestampType.ACCESSED;
  }
  if (name.includes('print') || name.includes('printed')) {
    return TimestampType.PRINTED;
  }
  if (name.includes('archive') || name.includes('archived')) {
    return TimestampType.ARCHIVED;
  }
  if (name.includes('sign') || name.includes('signature')) {
    return TimestampType.SIGNED;
  }

  return null;
}

/**
 * 解析 CDA 标准时间字段
 */
function parseCdaTimestamps(content: string, filePath: string): TimestampRecord[] {
  const records: TimestampRecord[] = [];

  // CDA 文档常见时间字段模式
  const patterns: Array<{ regex: RegExp; type: TimestampType }> = [
    // 标准 CDA 文档头时间
    { regex: /<creationTime[^>]*value="([^"]+)"/gi, type: TimestampType.CREATED },
    { regex: /<modificationTime[^>]*value="([^"]+)"/gi, type: TimestampType.MODIFIED },
    { regex: /<accessionTime[^>]*value="([^"]+)"/gi, type: TimestampType.ACCESSED },
    { regex: /<documentationTime[^>]*value="([^"]+)"/gi, type: TimestampType.SIGNED },

    // 通用时间标签
    { regex: /<(?:effectiveTime|time)[^>]*value="([^"]+)"/gi, type: TimestampType.CREATED },
    { regex: /<creationDateTime[^>]*value="([^"]+)"/gi, type: TimestampType.CREATED },
    { regex: /<signatureTime[^>]*value="([^"]+)"/gi, type: TimestampType.SIGNED },

    // 归档和打印时间
    { regex: /<archiveTime[^>]*value="([^"]+)"/gi, type: TimestampType.ARCHIVED },
    { regex: /<printTime[^>]*value="([^"]+)"/gi, type: TimestampType.PRINTED },
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.regex.exec(content)) !== null) {
      const dateStr = match[1];
      const parsedDate = new Date(dateStr);

      if (!isNaN(parsedDate.getTime())) {
        records.push({
          type: pattern.type,
          timestamp: parsedDate,
          source: 'xml',
          file: filePath,
        });
      }
    }
  }

  return records;
}

/**
 * 解析日期时间值
 */
function parseDateTime(value: string): Date | null {
  if (!value || typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();

  // 处理 YYYYMMDDHHMMSS 格式
  if (/^\d{14}$/.test(trimmed)) {
    const year = parseInt(trimmed.substring(0, 4), 10);
    const month = parseInt(trimmed.substring(4, 6), 10) - 1;
    const day = parseInt(trimmed.substring(6, 8), 10);
    const hour = parseInt(trimmed.substring(8, 10), 10);
    const minute = parseInt(trimmed.substring(10, 12), 10);
    const second = parseInt(trimmed.substring(12, 14), 10);

    return new Date(year, month, day, hour, minute, second);
  }

  // 尝试标准日期解析
  const date = new Date(trimmed);
  if (!isNaN(date.getTime())) {
    return date;
  }

  return null;
}

/**
 * 解析 XML 文件中的时间戳字段
 */
function parseXmlFields(content: string, filePath: string): TimestampRecord[] {
  const records: TimestampRecord[] = [];

  // 匹配自闭合标签或含 value 属性的标签
  const fieldPattern = /<(\w+)[^>]*(?:value|datetime|time)="([^"]+)"[^>]*\/?>/gi;
  let match;

  while ((match = fieldPattern.exec(content)) !== null) {
    const tagName = match[1];
    const value = match[2];
    const timestampType = inferTimestampType(tagName);

    if (timestampType) {
      const parsedDate = parseDateTime(value);
      if (parsedDate) {
        // 检查是否已存在相同记录
        const exists = records.some(
          r => r.type === timestampType &&
            r.timestamp.getTime() === parsedDate.getTime()
        );

        if (!exists) {
          records.push({
            type: timestampType,
            timestamp: parsedDate,
            source: 'xml',
            file: filePath,
          });
        }
      }
    }
  }

  return records;
}

/**
 * 解析 XML 格式病历（CDA 文档）
 */
export async function parseXmlTimestamps(filePath: string): Promise<TimestampRecord[]> {
  const content = await fs.readFile(filePath, 'utf-8');
  const records: TimestampRecord[] = [];

  // 首先尝试 CDA 标准格式解析
  const cdaRecords = parseCdaTimestamps(content, filePath);
  records.push(...cdaRecords);

  // 然后进行通用字段解析
  const fieldRecords = parseXmlFields(content, filePath);
  records.push(...fieldRecords);

  // 去重
  const uniqueRecords = records.filter((record, index, self) =>
    index === self.findIndex(r =>
      r.type === record.type &&
      r.timestamp.getTime() === record.timestamp.getTime()
    )
  );

  return uniqueRecords;
}
