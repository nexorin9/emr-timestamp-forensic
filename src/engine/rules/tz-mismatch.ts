/**
 * 规则：TZ_MISMATCH
 * 检测同一文件内时区不一致的矛盾
 * 正常情况：同一个文件的所有时间戳应该在相同时区（或统一转换为UTC后一致）
 */

import { TimestampRecord, Contradiction, ContradictionPattern, Severity } from '../../types.js';

/**
 * 检测时区不一致
 * 注意：当前实现假设所有时间戳都已转换为 UTC 存储
 * 如果源数据包含时区信息，需要在解析时保留并在此检测
 */
export function checkTzMismatch(records: TimestampRecord[]): Contradiction[] {
  const contradictions: Contradiction[] = [];

  // 按文件分组
  const recordsByFile = new Map<string, TimestampRecord[]>();
  for (const record of records) {
    const fileRecords = recordsByFile.get(record.file) || [];
    fileRecords.push(record);
    recordsByFile.set(record.file, fileRecords);
  }

  // 检测同一文件内时间戳的时区差异
  // 由于我们统一使用 UTC 存储，这里检测的是：
  // 如果 records 中存在 source 为不同来源的时间戳，可能存在时区理解差异
  for (const [file, fileRecords] of recordsByFile) {
    // 统计不同 source 的记录
    const sources = new Set(fileRecords.map(r => r.source));

    // 如果同一文件有来自多个源头的时间戳，且时间非常接近但不完全相同
    // 可能存在时区理解差异
    if (sources.size > 1) {
      // 按时间排序
      const sorted = [...fileRecords].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

      // 检查相邻记录是否有小的时间差但来源不同
      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        const timeDiff = Math.abs(curr.timestamp.getTime() - prev.timestamp.getTime());

        // 时间差在几秒到几分钟内，但来源不同
        if (timeDiff > 0 && timeDiff < 300000 && prev.source !== curr.source) { // 5分钟内
          // 这可能表示时区理解不一致
          contradictions.push({
            pattern: ContradictionPattern.TZ_MISMATCH,
            record1: prev,
            record2: curr,
            severity: Severity.LOW,
            description: `时区可能不一致：${prev.source}(${prev.timestamp.toISOString()}) 与 ${curr.source}(${curr.timestamp.toISOString()}) 时间接近但来源不同，文件 "${file}" 存在时区理解差异风险`,
          });
        }
      }
    }
  }

  return contradictions;
}
