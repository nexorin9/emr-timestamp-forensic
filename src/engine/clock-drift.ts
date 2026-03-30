/**
 * 系统时钟漂移检测与自适应
 * 检测文件间时间戳的系统性偏移，当检测到普遍性时钟偏移时给出警告
 */

import { TimestampRecord, TimestampType } from '../types.js';

export interface ClockDriftResult {
  hasDrift: boolean;           // 是否检测到时钟漂移
  driftMs: number;              // 漂移量（毫秒），正数表示系统时间偏快，负数表示偏慢
  affectedFiles: number;       // 受影响文件数
  totalFiles: number;          // 总文件数
  affectedPercentage: number;  // 受影响比例
  severity: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';  // 漂移严重程度
  warning: string | null;      // 警告信息
}

/**
 * 从记录中提取文件创建时间（最早的时间戳）
 */
function getFileCreationTime(records: TimestampRecord[]): Date | null {
  if (records.length === 0) return null;

  // 按时间排序，取最早的时间戳作为文件创建时间
  const sorted = [...records].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  return sorted[0].timestamp;
}

/**
 * 计算两个时间戳之间的差异（毫秒）
 */
function getTimeDiff(t1: Date, t2: Date): number {
  return t1.getTime() - t2.getTime();
}

/**
 * 检测时钟漂移
 * 分析多个文件的时间戳，判断是否存在系统性的时钟偏移
 *
 * @param fileRecords 按文件分组的记录数组
 * @param toleranceMs 容差（毫秒），默认 5000ms (5秒)
 * @returns 时钟漂移检测结果
 */
export function detectClockDrift(
  fileRecords: { file: string; records: TimestampRecord[] }[],
  toleranceMs: number = 5000
): ClockDriftResult {
  if (fileRecords.length < 2) {
    return {
      hasDrift: false,
      driftMs: 0,
      affectedFiles: 0,
      totalFiles: fileRecords.length,
      affectedPercentage: 0,
      severity: 'NONE',
      warning: null
    };
  }

  // 收集所有文件的创建时间
  const fileCreationTimes: { file: string; creationTime: Date }[] = [];
  for (const fr of fileRecords) {
    const ct = getFileCreationTime(fr.records);
    if (ct) {
      fileCreationTimes.push({ file: fr.file, creationTime: ct });
    }
  }

  if (fileCreationTimes.length < 2) {
    return {
      hasDrift: false,
      driftMs: 0,
      affectedFiles: 0,
      totalFiles: fileCreationTimes.length,
      affectedPercentage: 0,
      severity: 'NONE',
      warning: null
    };
  }

  // 计算所有文件之间的时间差异
  const timeDiffs: number[] = [];
  for (let i = 0; i < fileCreationTimes.length; i++) {
    for (let j = i + 1; j < fileCreationTimes.length; j++) {
      const diff = getTimeDiff(fileCreationTimes[i].creationTime, fileCreationTimes[j].creationTime);
      timeDiffs.push(diff);
    }
  }

  // 计算中位数差异（更抗噪声）
  timeDiffs.sort((a, b) => a - b);
  const medianDiff = timeDiffs[Math.floor(timeDiffs.length / 2)];

  // 检测是否存在显著的时钟漂移
  // 如果中位数差异超过容差，说明可能有时钟漂移
  const absMedianDiff = Math.abs(medianDiff);

  if (absMedianDiff <= toleranceMs) {
    return {
      hasDrift: false,
      driftMs: 0,
      affectedFiles: 0,
      totalFiles: fileCreationTimes.length,
      affectedPercentage: 0,
      severity: 'NONE',
      warning: null
    };
  }

  // 统计受影响文件数（时间偏差超过容差的文件）
  let affectedCount = 0;
  const referenceTime = fileCreationTimes[0].creationTime;

  for (const fct of fileCreationTimes) {
    const diff = Math.abs(getTimeDiff(fct.creationTime, referenceTime));
    if (diff > toleranceMs) {
      affectedCount++;
    }
  }

  const affectedPercentage = (affectedCount / fileCreationTimes.length) * 100;

  // 判断严重程度
  let severity: ClockDriftResult['severity'] = 'NONE';
  if (absMedianDiff > toleranceMs * 10) {
    severity = 'HIGH';
  } else if (absMedianDiff > toleranceMs * 3) {
    severity = 'MEDIUM';
  } else if (absMedianDiff > toleranceMs) {
    severity = 'LOW';
  }

  // 生成警告信息
  const driftSeconds = (medianDiff / 1000).toFixed(1);
  const driftDirection = medianDiff > 0 ? '偏快' : '偏慢';
  const warning = `检测到系统时钟漂移：文件间时间戳存在约 ${Math.abs(parseFloat(driftSeconds))} 秒的差异（${driftDirection}），可能由以下原因导致：① 文件系统时钟不同步；② 系统时区配置不一致；③ 虚拟机/容器时钟漂移。建议检查服务器时钟配置。`;

  return {
    hasDrift: true,
    driftMs: medianDiff,
    affectedFiles: affectedCount,
    totalFiles: fileCreationTimes.length,
    affectedPercentage: Math.round(affectedPercentage * 10) / 10,
    severity,
    warning
  };
}

/**
 * 根据检测到的时钟漂移调整矛盾检测的容差
 * 如果检测到显著漂移，自动放宽容差以减少误报
 *
 * @param driftResult 时钟漂移检测结果
 * @param baseTolerance 基础容差（毫秒）
 * @returns 调整后的容差（毫秒）
 */
export function getAdjustedTolerance(
  driftResult: ClockDriftResult,
  baseToleranceMs: number = 5000
): number {
  // 如果没有检测到漂移，返回基础容差
  if (!driftResult.hasDrift) {
    return baseToleranceMs;
  }

  // 如果检测到漂移，返回漂移量 + 基础容差（确保真实矛盾仍能被检测）
  const adjusted = Math.abs(driftResult.driftMs) + baseToleranceMs;
  return adjusted;
}

/**
 * 判断两个时间戳差异是否在容差范围内
 * 用于在矛盾检测时过滤微小差异
 *
 * @param time1 时间1
 * @param time2 时间2
 * @param toleranceMs 容差（毫秒）
 * @returns 是否在容差范围内
 */
export function isWithinTolerance(
  time1: Date,
  time2: Date,
  toleranceMs: number
): boolean {
  return Math.abs(time1.getTime() - time2.getTime()) <= toleranceMs;
}

/**
 * 获取时钟漂移严重程度描述
 */
export function getDriftSeverityDescription(severity: ClockDriftResult['severity']): string {
  switch (severity) {
    case 'NONE':
      return '未检测到时钟漂移';
    case 'LOW':
      return '轻微时钟漂移（建议检查）';
    case 'MEDIUM':
      return '中等时钟漂移（应进行检查）';
    case 'HIGH':
      return '严重时钟漂移（必须立即检查）';
  }
}