/**
 * 时间戳诚信指数计算器
 * 基于矛盾检测结果计算时间戳诚信指数
 */

import {
  Contradiction,
  ContradictionPattern,
  IntegrityIndex,
  IntegrityLevel,
  Severity
} from '../types.js';
import { groupByPattern } from './index.js';

// 严重程度扣分系数
const SEVERITY_DEDUCTION: Record<Severity, number> = {
  [Severity.CRITICAL]: 25,    // 严重矛盾，扣25分
  [Severity.HIGH]: 15,        // 高级矛盾，扣15分
  [Severity.MEDIUM]: 8,       // 中级矛盾，扣8分
  [Severity.LOW]: 3           // 低级矛盾，扣3分
};

// 诚信指数等级阈值
const LEVEL_THRESHOLDS = {
  HIGH: 90,        // 90-100分
  MEDIUM: 70,      // 70-89分
  LOW: 50,         // 50-69分
  SUSPICIOUS: 0    // 0-49分
};

/**
 * 根据分数确定诚信等级
 */
export function determineLevel(score: number): IntegrityLevel {
  if (score >= LEVEL_THRESHOLDS.HIGH) {
    return 'HIGH';
  } else if (score >= LEVEL_THRESHOLDS.MEDIUM) {
    return 'MEDIUM';
  } else if (score >= LEVEL_THRESHOLDS.LOW) {
    return 'LOW';
  } else {
    return 'SUSPICIOUS';
  }
}

/**
 * 计算时间戳诚信指数
 * @param records 时间戳记录数组
 * @param contradictions 矛盾数组
 * @param severityCaps 严重程度上限配置（可选）
 * @returns 诚信指数对象
 */
export function calculateIntegrityIndex(
  records: { length: number },
  contradictions: Contradiction[],
  severityCaps?: Partial<Record<ContradictionPattern, Severity>>
): IntegrityIndex {
  // 基础分100分
  let score = 100;

  // 统计各类型矛盾数量
  const patternDistribution: Record<ContradictionPattern, number> = {
    [ContradictionPattern.FORWARD_DATING]: 0,
    [ContradictionPattern.BACKWARD_DATING]: 0,
    [ContradictionPattern.SEQUENCE_VIOLATION]: 0,
    [ContradictionPattern.TZ_MISMATCH]: 0,
    [ContradictionPattern.ZERO_DURATION]: 0,
    [ContradictionPattern.IMPOSSIBLE_INTERVAL]: 0,
    [ContradictionPattern.COVERAGE_CHECK]: 0,
  };

  // 按严重程度分组统计
  const bySeverity: Record<Severity, number> = {
    [Severity.CRITICAL]: 0,
    [Severity.HIGH]: 0,
    [Severity.MEDIUM]: 0,
    [Severity.LOW]: 0,
  };

  // 严重程度等级（数值越高越严重）
  const SEVERITY_LEVEL: Record<Severity, number> = {
    [Severity.CRITICAL]: 4,
    [Severity.HIGH]: 3,
    [Severity.MEDIUM]: 2,
    [Severity.LOW]: 1,
  };

  // 遍历所有矛盾，计算扣分和分布统计
  for (const contradiction of contradictions) {
    // 应用严重程度上限（如果配置了）
    let effectiveSeverity = contradiction.severity;
    if (severityCaps && severityCaps[contradiction.pattern]) {
      const cap = severityCaps[contradiction.pattern]!;
      if (SEVERITY_LEVEL[effectiveSeverity] > SEVERITY_LEVEL[cap]) {
        effectiveSeverity = cap;
      }
    }

    // 扣分（使用应用后的严重程度）
    const deduction = SEVERITY_DEDUCTION[effectiveSeverity];
    score = Math.max(0, score - deduction);

    // 统计矛盾类型分布
    patternDistribution[contradiction.pattern]++;

    // 按严重程度统计（使用应用后的严重程度）
    bySeverity[effectiveSeverity]++;
  }

  // 确定等级
  const level = determineLevel(score);

  return {
    score,
    level,
    totalRecords: records.length,
    totalContradictions: contradictions.length,
    patternDistribution
  };
}

/**
 * 获取详细扣分报告
 */
export interface ScoreBreakdown {
  baseScore: number;
  totalDeduction: number;
  finalScore: number;
  level: IntegrityLevel;
  deductionsBySeverity: Record<Severity, { count: number; deduction: number }>;
  deductionsByPattern: Record<ContradictionPattern, { count: number; deduction: number }>;
}

export function getScoreBreakdown(contradictions: Contradiction[]): ScoreBreakdown {
  const baseScore = 100;
  let totalDeduction = 0;

  const deductionsBySeverity: Record<Severity, { count: number; deduction: number }> = {
    [Severity.CRITICAL]: { count: 0, deduction: 0 },
    [Severity.HIGH]: { count: 0, deduction: 0 },
    [Severity.MEDIUM]: { count: 0, deduction: 0 },
    [Severity.LOW]: { count: 0, deduction: 0 },
  };

  const deductionsByPattern: Record<ContradictionPattern, { count: number; deduction: number }> = {
    [ContradictionPattern.FORWARD_DATING]: { count: 0, deduction: 0 },
    [ContradictionPattern.BACKWARD_DATING]: { count: 0, deduction: 0 },
    [ContradictionPattern.SEQUENCE_VIOLATION]: { count: 0, deduction: 0 },
    [ContradictionPattern.TZ_MISMATCH]: { count: 0, deduction: 0 },
    [ContradictionPattern.ZERO_DURATION]: { count: 0, deduction: 0 },
    [ContradictionPattern.IMPOSSIBLE_INTERVAL]: { count: 0, deduction: 0 },
    [ContradictionPattern.COVERAGE_CHECK]: { count: 0, deduction: 0 },
  };

  for (const contradiction of contradictions) {
    const deduction = SEVERITY_DEDUCTION[contradiction.severity];
    totalDeduction += deduction;

    deductionsBySeverity[contradiction.severity].count++;
    deductionsBySeverity[contradiction.severity].deduction += deduction;

    deductionsByPattern[contradiction.pattern].count++;
    deductionsByPattern[contradiction.pattern].deduction += deduction;
  }

  const finalScore = Math.max(0, baseScore - totalDeduction);
  const level = determineLevel(finalScore);

  return {
    baseScore,
    totalDeduction,
    finalScore,
    level,
    deductionsBySeverity,
    deductionsByPattern
  };
}

/**
 * 获取等级描述
 */
export function getLevelDescription(level: IntegrityLevel): string {
  switch (level) {
    case 'HIGH':
      return '时间戳记录高度可信，无明显逻辑矛盾';
    case 'MEDIUM':
      return '时间戳记录基本可信，存在少量轻微矛盾';
    case 'LOW':
      return '时间戳记录存在较多矛盾，需要人工复核';
    case 'SUSPICIOUS':
      return '时间戳记录存在严重矛盾，疑似篡改或系统故障';
  }
}
