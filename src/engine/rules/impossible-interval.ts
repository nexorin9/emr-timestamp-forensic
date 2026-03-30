/**
 * 规则：IMPOSSIBLE_INTERVAL
 * 检测时间间隔不合理的矛盾
 * 正常业务操作需要合理的时间（如归档+签名+打印不可能在1秒内完成）
 */

import { TimestampRecord, Contradiction, ContradictionPattern, Severity, TimestampType } from '../../types.js';

/**
 * 检测不可能的时间间隔
 * 某些操作组合在现实中不可能在极短时间内完成
 */
export function checkImpossibleInterval(records: TimestampRecord[]): Contradiction[] {
  const contradictions: Contradiction[] = [];

  // 按文件分组
  const recordsByFile = new Map<string, TimestampRecord[]>();
  for (const record of records) {
    const fileRecords = recordsByFile.get(record.file) || [];
    fileRecords.push(record);
    recordsByFile.set(record.file, fileRecords);
  }

  // 定义不可能在短时间内完成的操作组合（毫秒）
  const impossibleIntervals: Array<{
    types: [TimestampType, TimestampType];
    maxInterval: number;  // 最大允许间隔
    severity: Severity;
    description: string;
  }> = [
    // 签名后立即归档（手写签名需要时间）
    {
      types: [TimestampType.SIGNED, TimestampType.ARCHIVED],
      maxInterval: 5000,  // 5秒内签名并归档不太可能
      severity: Severity.HIGH,
      description: '签名后5秒内完成归档，间隔过短',
    },
    // 打印操作需要时间
    {
      types: [TimestampType.SIGNED, TimestampType.PRINTED],
      maxInterval: 3000,  // 3秒内签名并打印不太可能
      severity: Severity.MEDIUM,
      description: '签名后3秒内完成打印，间隔过短',
    },
    // 打印操作
    {
      types: [TimestampType.ARCHIVED, TimestampType.PRINTED],
      maxInterval: 2000,  // 2秒内归档并打印不太可能
      severity: Severity.MEDIUM,
      description: '归档后2秒内完成打印，间隔过短',
    },
    // 创建后立即签名（病历刚创建就签名？）
    {
      types: [TimestampType.CREATED, TimestampType.SIGNED],
      maxInterval: 10000,  // 10秒内创建并签名极不可能
      severity: Severity.HIGH,
      description: '创建病历后10秒内完成签名，间隔过短',
    },
  ];

  for (const [file, fileRecords] of recordsByFile) {
    const recordsByType = new Map<TimestampType, TimestampRecord[]>();
    for (const record of fileRecords) {
      const typeRecords = recordsByType.get(record.type) || [];
      typeRecords.push(record);
      recordsByType.set(record.type, typeRecords);
    }

    for (const rule of impossibleIntervals) {
      const [type1, type2] = rule.types;
      const records1 = recordsByType.get(type1) || [];
      const records2 = recordsByType.get(type2) || [];

      for (const r1 of records1) {
        for (const r2 of records2) {
          // 计算时间间隔（type2发生时间 - type1发生时间）
          const interval = r2.timestamp.getTime() - r1.timestamp.getTime();

          // 如果 type2 发生在 type1 之后，但间隔过短
          if (interval > 0 && interval < rule.maxInterval) {
            contradictions.push({
              pattern: ContradictionPattern.IMPOSSIBLE_INTERVAL,
              record1: r1,
              record2: r2,
              severity: rule.severity,
              description: `不可能的时间间隔：${type1}(${r1.timestamp.toISOString()}) 到 ${type2}(${r2.timestamp.toISOString()}) 间隔 ${interval}ms，${rule.description}，文件 "${file}"`,
            });
          }
        }
      }
    }
  }

  return contradictions;
}
