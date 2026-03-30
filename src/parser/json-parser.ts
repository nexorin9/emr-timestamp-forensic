/**
 * JSON 格式病历元数据解析器
 */

import fs from 'fs-extra';
import { TimestampRecord, TimestampType } from '../types.js';

interface JsonTimestampField {
  type?: string;
  timestamp?: string;
  time?: string;
  datetime?: string;
  date?: string;
  created?: string;
  modified?: string;
  accessed?: string;
  printed?: string;
  archived?: string;
  signed?: string;
}

/**
 * 从字段名推断时间戳类型
 */
function inferTimestampType(fieldName: string): TimestampType | null {
  const name = fieldName.toLowerCase();

  if (name.includes('created') || name === 'creationdate' || name === 'creation_date') {
    return TimestampType.CREATED;
  }
  if (name.includes('modified') || name === 'modificationdate' || name === 'modification_date') {
    return TimestampType.MODIFIED;
  }
  if (name.includes('accessed') || name === 'accessdate' || name === 'access_date') {
    return TimestampType.ACCESSED;
  }
  if (name.includes('printed') || name === 'printdate' || name === 'print_date') {
    return TimestampType.PRINTED;
  }
  if (name.includes('archived') || name === 'archivedate' || name === 'archive_date') {
    return TimestampType.ARCHIVED;
  }
  if (name.includes('signed') || name.includes('signature') || name === 'signdate' || name === 'sign_date') {
    return TimestampType.SIGNED;
  }

  return null;
}

/**
 * 解析 ISO 8601 或常见日期格式
 */
function parseDate(dateStr: string): Date | null {
  if (!dateStr || typeof dateStr !== 'string') {
    return null;
  }

  const trimmed = dateStr.trim();

  // 处理多种日期格式
  const formats = [
    // ISO 8601
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/,
    // 带空格的时间
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/,
    // 常见中文格式
    /^\d{4}[-/]\d{2}[-/]\d{2}$/,
  ];

  for (const format of formats) {
    if (format.test(trimmed)) {
      const date = new Date(trimmed);
      if (!isNaN(date.getTime())) {
        return date;
      }
    }
  }

  // 尝试直接解析
  const date = new Date(trimmed);
  if (!isNaN(date.getTime())) {
    return date;
  }

  return null;
}

/**
 * 从 JSON 对象中递归提取时间戳字段
 */
function extractTimestampFields(obj: unknown, records: TimestampRecord[], filePath: string): void {
  if (obj === null || obj === undefined) {
    return;
  }

  if (Array.isArray(obj)) {
    for (const item of obj) {
      extractTimestampFields(item, records, filePath);
    }
    return;
  }

  if (typeof obj === 'object') {
    const record = obj as JsonTimestampField;

    // 检查是否有 records 数组格式的时间戳记录
    if ('records' in record && Array.isArray((record as Record<string, unknown>)['records'])) {
      const recordsArray = (record as Record<string, unknown>)['records'] as unknown[];
      for (const item of recordsArray) {
        extractTimestampFields(item, records, filePath);
      }
    }

    // 检查对象是否有 type 和 timestamp 字段（直接时间戳记录格式）
    if ('type' in record && 'timestamp' in record) {
      const recType = record.type;
      const recTimestamp = record.timestamp;
      if (typeof recType === 'string' && typeof recTimestamp === 'string') {
        const timestampType = inferTimestampType(recType);
        if (timestampType) {
          const parsedDate = parseDate(recTimestamp);
          if (parsedDate) {
            records.push({
              type: timestampType,
              timestamp: parsedDate,
              source: (record as Record<string, unknown>).source as string || 'json',
              file: (record as Record<string, unknown>).file as string || filePath,
            });
          }
        }
      }
    }

    // 检查是否有明确的时间戳类型字段
    for (const key of Object.keys(record)) {
      const value = (record as Record<string, unknown>)[key];
      if (typeof value === 'string') {
        const timestampType = inferTimestampType(key);
        if (timestampType) {
          const parsedDate = parseDate(value);
          if (parsedDate) {
            records.push({
              type: timestampType,
              timestamp: parsedDate,
              source: 'json',
              file: filePath,
            });
          }
        }
      }
    }

    // 递归处理嵌套对象
    for (const key of Object.keys(record)) {
      if (key === 'type' || key === 'timestamp' || key === 'time' || key === 'datetime' || key === 'date' || key === 'records' || key === 'source' || key === 'file') {
        continue; // 跳过已处理的顶层字段
      }
      const value = (record as Record<string, unknown>)[key];
      if (typeof value === 'object') {
        extractTimestampFields(value, records, filePath);
      }
    }
  }
}

/**
 * 解析 JSON 格式病历元数据
 */
export async function parseJsonTimestamps(filePath: string): Promise<TimestampRecord[]> {
  const content = await fs.readFile(filePath, 'utf-8');
  const json = JSON.parse(content);
  const records: TimestampRecord[] = [];

  extractTimestampFields(json, records, filePath);

  // 如果没有提取到记录，尝试从顶层字段获取
  if (records.length === 0 && typeof json === 'object' && json !== null) {
    const topLevelFields = ['creationDate', 'creation_date', 'created', 'createdAt', 'created_at',
      'modificationDate', 'modification_date', 'modified', 'modifiedAt', 'modified_at',
      'accessDate', 'access_date', 'accessed',
      'printDate', 'print_date', 'printed',
      'archiveDate', 'archive_date', 'archived',
      'signDate', 'sign_date', 'signed', 'signatureDate'];

    for (const field of topLevelFields) {
      if (field in json) {
        const value = json[field];
        if (typeof value === 'string') {
          const parsedDate = parseDate(value);
          if (parsedDate) {
            const type = inferTimestampType(field);
            if (type) {
              records.push({
                type,
                timestamp: parsedDate,
                source: 'json',
                file: filePath,
              });
            }
          }
        }
      }
    }
  }

  return records;
}
