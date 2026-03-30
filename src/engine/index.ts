/**
 * 矛盾检测规则引擎 - 统一入口
 */

import { TimestampRecord, Contradiction, ContradictionPattern, Severity, TimestampType } from '../types.js';
import { checkForwardDating } from './rules/forward-dating.js';
import { checkBackwardDating } from './rules/backward-dating.js';
import { checkSequenceViolation } from './rules/sequence-violation.js';
import { checkTzMismatch } from './rules/tz-mismatch.js';
import { checkZeroDuration } from './rules/zero-duration.js';
import { checkImpossibleInterval } from './rules/impossible-interval.js';
import { checkCoverage } from './rules/coverage-check.js';

export interface RuleModule {
  name: ContradictionPattern;
  check: (records: TimestampRecord[]) => Contradiction[];
  enabled: boolean;
}

export interface EngineOptions {
  tolerance?: number;  // 时钟漂移容差（毫秒）
  enabledRules?: Partial<Record<ContradictionPattern, boolean>>;
}

// 规则列表
const defaultRules: RuleModule[] = [
  { name: ContradictionPattern.FORWARD_DATING, check: checkForwardDating, enabled: true },
  { name: ContradictionPattern.BACKWARD_DATING, check: checkBackwardDating, enabled: true },
  { name: ContradictionPattern.SEQUENCE_VIOLATION, check: checkSequenceViolation, enabled: true },
  { name: ContradictionPattern.TZ_MISMATCH, check: checkTzMismatch, enabled: true },
  { name: ContradictionPattern.ZERO_DURATION, check: checkZeroDuration, enabled: true },
  { name: ContradictionPattern.IMPOSSIBLE_INTERVAL, check: checkImpossibleInterval, enabled: true },
  { name: ContradictionPattern.COVERAGE_CHECK, check: checkCoverage, enabled: true },
];

/**
 * 检查时间戳记录的逻辑顺序
 * 正常顺序：CREATED -> MODIFIED -> SIGNED -> ARCHIVED -> PRINTED
 */
const LOGICAL_SEQUENCE: Record<number, TimestampRecord['type'][]> = {
  0: [TimestampType.CREATED],
  1: [TimestampType.MODIFIED, TimestampType.ACCESSED],
  2: [TimestampType.SIGNED],
  3: [TimestampType.ARCHIVED],
  4: [TimestampType.PRINTED],
};

export function getLogicalSequenceIndex(type: TimestampRecord['type']): number {
  switch (type) {
    case TimestampType.CREATED: return 0;
    case TimestampType.MODIFIED:
    case TimestampType.ACCESSED: return 1;
    case TimestampType.SIGNED: return 2;
    case TimestampType.ARCHIVED: return 3;
    case TimestampType.PRINTED: return 4;
    default: return -1;
  }
}

/**
 * 运行所有启用的规则
 */
export function runRules(
  records: TimestampRecord[],
  options: EngineOptions = {}
): Contradiction[] {
  const allContradictions: Contradiction[] = [];

  for (const rule of defaultRules) {
    // 检查规则是否启用
    if (options.enabledRules && options.enabledRules[rule.name] === false) {
      continue;
    }

    try {
      const contradictions = rule.check(records);
      allContradictions.push(...contradictions);
    } catch (error) {
      console.warn(`规则 ${rule.name} 执行失败: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return allContradictions;
}

/**
 * 按严重程度排序矛盾
 */
export function sortBySeverity(contradictions: Contradiction[]): Contradiction[] {
  const severityOrder: Record<Severity, number> = {
    [Severity.CRITICAL]: 0,
    [Severity.HIGH]: 1,
    [Severity.MEDIUM]: 2,
    [Severity.LOW]: 3,
  };

  return [...contradictions].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
}

/**
 * 按模式分组矛盾
 */
export function groupByPattern(contradictions: Contradiction[]): Record<ContradictionPattern, Contradiction[]> {
  const groups: Record<ContradictionPattern, Contradiction[]> = {
    [ContradictionPattern.FORWARD_DATING]: [],
    [ContradictionPattern.BACKWARD_DATING]: [],
    [ContradictionPattern.SEQUENCE_VIOLATION]: [],
    [ContradictionPattern.TZ_MISMATCH]: [],
    [ContradictionPattern.ZERO_DURATION]: [],
    [ContradictionPattern.IMPOSSIBLE_INTERVAL]: [],
    [ContradictionPattern.COVERAGE_CHECK]: [],
  };

  for (const c of contradictions) {
    groups[c.pattern].push(c);
  }

  return groups;
}

/**
 * 获取规则启用状态
 */
export function getRuleStatus(): Record<ContradictionPattern, boolean> {
  const status: Record<ContradictionPattern, boolean> = {} as Record<ContradictionPattern, boolean>;
  for (const rule of defaultRules) {
    status[rule.name] = rule.enabled;
  }
  return status;
}

/**
 * 设置规则启用状态
 */
export function setRuleEnabled(pattern: ContradictionPattern, enabled: boolean): void {
  const rule = defaultRules.find(r => r.name === pattern);
  if (rule) {
    rule.enabled = enabled;
  }
}

// TimestampType exported from types.js
