/**
 * 规则：COVERAGE_CHECK
 * 检测病历时间戳类型覆盖度
 * 必需的完整时间戳链：CREATED -> MODIFIED -> SIGNED -> ARCHIVED -> PRINTED
 */

import { TimestampRecord, Contradiction, ContradictionPattern, Severity, TimestampType } from '../../types.js';

// 必需的时间戳类型集合（按业务逻辑顺序）
export const REQUIRED_TIMESTAMP_TYPES: TimestampType[] = [
  TimestampType.CREATED,
  TimestampType.MODIFIED,
  TimestampType.SIGNED,
  TimestampType.ARCHIVED,
  TimestampType.PRINTED
];

// 时间戳类型名称映射（中文）
const TIMESTAMP_TYPE_NAMES: Record<TimestampType, string> = {
  [TimestampType.CREATED]: '创建',
  [TimestampType.MODIFIED]: '修改',
  [TimestampType.ACCESSED]: '访问',
  [TimestampType.PRINTED]: '打印',
  [TimestampType.ARCHIVED]: '归档',
  [TimestampType.SIGNED]: '签名'
};

/**
 * 计算时间戳类型覆盖度评分
 * @param records 时间戳记录数组
 * @returns 覆盖度评分 (0-100)
 */
export function calculateCoverageScore(records: TimestampRecord[]): number {
  // 获取该文件已有的时间戳类型
  const presentTypes = new Set(records.map(r => r.type));

  // 计算覆盖率
  let coveredCount = 0;
  for (const requiredType of REQUIRED_TIMESTAMP_TYPES) {
    if (presentTypes.has(requiredType)) {
      coveredCount++;
    }
  }

  return Math.round((coveredCount / REQUIRED_TIMESTAMP_TYPES.length) * 100);
}

/**
 * 检测缺失的时间戳类型
 * @param records 时间戳记录数组
 * @returns 缺失的时间戳类型列表
 */
export function getMissingTypes(records: TimestampRecord[]): TimestampType[] {
  const presentTypes = new Set(records.map(r => r.type));
  return REQUIRED_TIMESTAMP_TYPES.filter(type => !presentTypes.has(type));
}

/**
 * 获取缺失类型的中文描述
 */
export function getMissingTypesDescription(missingTypes: TimestampType[]): string {
  if (missingTypes.length === 0) {
    return '时间戳类型完整';
  }
  const names = missingTypes.map(t => TIMESTAMP_TYPE_NAMES[t]).join('、');
  return `缺少${names}时间戳`;
}

/**
 * 检测时间戳类型覆盖度
 * 生成关于缺失时间戳类型的"矛盾"报告（以提醒方式呈现）
 */
export function checkCoverage(records: TimestampRecord[]): Contradiction[] {
  const contradictions: Contradiction[] = [];

  // 按文件分组（实际上此时 records 应该是同一文件的记录）
  const fileGroups = new Map<string, TimestampRecord[]>();
  for (const record of records) {
    const existing = fileGroups.get(record.file) || [];
    existing.push(record);
    fileGroups.set(record.file, existing);
  }

  // 检查每个文件的覆盖度
  for (const [file, fileRecords] of fileGroups) {
    const missingTypes = getMissingTypes(fileRecords);
    const coverageScore = calculateCoverageScore(fileRecords);

    if (missingTypes.length > 0) {
      // 根据缺失数量和覆盖度确定严重程度
      let severity: Severity;
      const missingCount = missingTypes.length;

      if (missingCount >= 3 || coverageScore < 40) {
        severity = Severity.HIGH;
      } else if (missingCount >= 2 || coverageScore < 60) {
        severity = Severity.MEDIUM;
      } else {
        severity = Severity.LOW;
      }

      // 创建一条覆盖度矛盾记录
      // 选取该文件最早的一条记录作为 record1
      const sortedRecords = [...fileRecords].sort((a, b) =>
        a.timestamp.getTime() - b.timestamp.getTime()
      );
      const record1 = sortedRecords[0];

      contradictions.push({
        pattern: ContradictionPattern.COVERAGE_CHECK,
        record1: record1,
        record2: record1, // 覆盖度检查是单边检测，用同一记录
        severity,
        description: `时间戳类型覆盖度${coverageScore}分（${getMissingTypesDescription(missingTypes)}），文件"${file}"缺少必要的时间戳记录，建议补充完整归档流程`
      });
    }
  }

  return contradictions;
}