/**
 * 规则：BACKWARD_DATING
 * 检测时间倒流矛盾
 * 同一文件内，后发生的操作时间早于先发生的操作时间
 */

import { TimestampRecord, Contradiction, ContradictionPattern, Severity, TimestampType } from '../../types.js';
import { getLogicalSequenceIndex } from '../index.js';

/**
 * 检测 backward dating 矛盾
 * 检查时间戳序列是否时间倒流
 */
export function checkBackwardDating(records: TimestampRecord[]): Contradiction[] {
  const contradictions: Contradiction[] = [];

  // 按文件分组
  const recordsByFile = new Map<string, TimestampRecord[]>();
  for (const record of records) {
    const fileRecords = recordsByFile.get(record.file) || [];
    fileRecords.push(record);
    recordsByFile.set(record.file, fileRecords);
  }

  // 对每个文件检查时间顺序
  for (const [file, fileRecords] of recordsByFile) {
    // 按时间排序
    const sorted = [...fileRecords].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    // 检查每对相邻记录
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];

      const prevSeq = getLogicalSequenceIndex(prev.type);
      const currSeq = getLogicalSequenceIndex(curr.type);

      // 如果逻辑顺序在后，但时间却在先，则为时间倒流
      if (currSeq > prevSeq && curr.timestamp.getTime() < prev.timestamp.getTime()) {
        // 避免重复报告同一对record
        const isDuplicate = contradictions.some(
          c => (c.record1 === prev && c.record2 === curr) ||
               (c.record1 === curr && c.record2 === prev)
        );

        if (!isDuplicate) {
          contradictions.push({
            pattern: ContradictionPattern.BACKWARD_DATING,
            record1: prev,
            record2: curr,
            severity: Severity.MEDIUM,
            description: `时间倒流矛盾：${curr.type}(${curr.timestamp.toISOString()}) 发生在 ${prev.type}(${prev.timestamp.toISOString()}) 之前，文件 "${file}" 存在时间顺序异常`,
          });
        }
      }
    }
  }

  return contradictions;
}
