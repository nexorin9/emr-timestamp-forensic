/**
 * 规则：FORWARD_DATING
 * 检测修改时间早于创建时间的矛盾
 * 正常情况：MODIFIED 时间应该 >= CREATED 时间
 */

import { TimestampRecord, Contradiction, ContradictionPattern, Severity, TimestampType } from '../../types.js';

/**
 * 检测 forward dating 矛盾
 * MODIFIED 时间早于 CREATED 时间
 */
export function checkForwardDating(records: TimestampRecord[]): Contradiction[] {
  const contradictions: Contradiction[] = [];

  // 找到所有 CREATED 和 MODIFIED 记录
  const createdRecords = records.filter(r => r.type === TimestampType.CREATED);
  const modifiedRecords = records.filter(r => r.type === TimestampType.MODIFIED);

  for (const created of createdRecords) {
    for (const modified of modifiedRecords) {
      // 同一文件的记录才进行比较
      if (created.file !== modified.file) continue;

      // MODIFIED 时间早于 CREATED 时间 = forward dating
      if (modified.timestamp.getTime() < created.timestamp.getTime()) {
        contradictions.push({
          pattern: ContradictionPattern.FORWARD_DATING,
          record1: created,
          record2: modified,
          severity: Severity.HIGH,
          description: `时间正演矛盾：修改时间(${modified.timestamp.toISOString()})早于创建时间(${created.timestamp.toISOString()})，文件 "${modified.file}" 存在时间逻辑错误`,
        });
      }
    }
  }

  return contradictions;
}
