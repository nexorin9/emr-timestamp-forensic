/**
 * 规则：ZERO_DURATION
 * 检测时间戳完全相同（精度问题或可疑合并）
 * 正常情况：不同操作的时间戳应该有所不同
 */

import { TimestampRecord, Contradiction, ContradictionPattern, Severity } from '../../types.js';

/**
 * 检测零时长矛盾
 * 两个不同类型的时间戳完全相同（精确到毫秒）
 */
export function checkZeroDuration(records: TimestampRecord[]): Contradiction[] {
  const contradictions: Contradiction[] = [];

  // 按文件分组
  const recordsByFile = new Map<string, TimestampRecord[]>();
  for (const record of records) {
    const fileRecords = recordsByFile.get(record.file) || [];
    fileRecords.push(record);
    recordsByFile.set(record.file, fileRecords);
  }

  for (const [file, fileRecords] of recordsByFile) {
    // 两两比较不同类型的时间戳
    for (let i = 0; i < fileRecords.length; i++) {
      for (let j = i + 1; j < fileRecords.length; j++) {
        const record1 = fileRecords[i];
        const record2 = fileRecords[j];

        // 只比较不同类型的时间戳
        if (record1.type === record2.type) continue;

        // 检查时间戳是否完全相同
        if (record1.timestamp.getTime() === record2.timestamp.getTime()) {
          contradictions.push({
            pattern: ContradictionPattern.ZERO_DURATION,
            record1: record1,
            record2: record2,
            severity: Severity.MEDIUM,
            description: `零时长矛盾：${record1.type}(${record1.timestamp.toISOString()}) 与 ${record2.type}(${record2.timestamp.toISOString()}) 时间戳完全相同，文件 "${file}" 可能存在时间精度问题或记录合并`,
          });
        }
      }
    }
  }

  return contradictions;
}
