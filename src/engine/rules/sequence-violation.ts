/**
 * 规则：SEQUENCE_VIOLATION
 * 检测业务逻辑顺序矛盾
 * 正常业务逻辑：CREATED -> MODIFIED -> SIGNED -> ARCHIVED -> PRINTED
 * 例如：先归档(ARCHIVED)后签名(SIGNED)是不合理的
 */

import { TimestampRecord, Contradiction, ContradictionPattern, Severity, TimestampType } from '../../types.js';
import { getLogicalSequenceIndex } from '../index.js';

/**
 * 检测 sequence violation 矛盾
 * 违反正常业务逻辑顺序
 */
export function checkSequenceViolation(records: TimestampRecord[]): Contradiction[] {
  const contradictions: Contradiction[] = [];

  // 按文件分组
  const recordsByFile = new Map<string, TimestampRecord[]>();
  for (const record of records) {
    const fileRecords = recordsByFile.get(record.file) || [];
    fileRecords.push(record);
    recordsByFile.set(record.file, fileRecords);
  }

  // 关键业务顺序规则
  // SIGNED 必须在 ARCHIVED 之前
  // PRINTED 必须在 ARCHIVED 之后（先归档再打印是合理的）
  const sequenceRules: Array<{ before: TimestampType; after: TimestampType; severity: Severity }> = [
    { before: TimestampType.SIGNED, after: TimestampType.ARCHIVED, severity: Severity.HIGH },  // 先签名后归档
    { before: TimestampType.CREATED, after: TimestampType.SIGNED, severity: Severity.MEDIUM }, // 创建后立即签名（可疑）
    { before: TimestampType.CREATED, after: TimestampType.ARCHIVED, severity: Severity.LOW },   // 创建后立即归档（可疑但可能）
  ];

  for (const [file, fileRecords] of recordsByFile) {
    // 提取各类型的时间戳
    const recordsByType = new Map<TimestampType, TimestampRecord[]>();
    for (const record of fileRecords) {
      const typeRecords = recordsByType.get(record.type) || [];
      typeRecords.push(record);
      recordsByType.set(record.type, typeRecords);
    }

    for (const rule of sequenceRules) {
      const beforeRecords = recordsByType.get(rule.before) || [];
      const afterRecords = recordsByType.get(rule.after) || [];

      for (const before of beforeRecords) {
        for (const after of afterRecords) {
          // 如果 "before" 类型的时间戳发生在 "after" 类型之后，则是 sequence violation
          if (before.timestamp.getTime() > after.timestamp.getTime()) {
            contradictions.push({
              pattern: ContradictionPattern.SEQUENCE_VIOLATION,
              record1: before,
              record2: after,
              severity: rule.severity,
              description: `业务逻辑顺序矛盾：${rule.before} 操作(${before.timestamp.toISOString()}) 发生在 ${rule.after} 操作(${after.timestamp.toISOString()}) 之后，文件 "${file}" 违反正常业务流程`,
            });
          }
        }
      }
    }
  }

  return contradictions;
}
