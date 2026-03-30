/**
 * JSON 报告导出器
 * 生成结构化的 JSON 格式取证报告
 */

import fs from 'fs-extra';
import path from 'path';
import {
  SummaryReport,
  FileAnalysis,
  ForensicReport,
  Contradiction,
  TimestampRecord,
  IntegrityIndex,
  Severity,
  ContradictionPattern
} from '../types.js';
import { CLIArgs } from '../types.js';

export interface JsonReportMetadata {
  version: string;
  analyzedAt: string;
  inputPath: string;
  outputPath?: string;
  format: string;
  recursive: boolean;
  pattern?: string;
  tolerance: number;
}

export interface JsonReportSummary {
  totalFiles: number;
  successfulFiles: number;
  failedFiles: number;
  totalRecords: number;
  totalContradictions: number;
  averageIntegrityScore: number;
  integrityLevel: 'HIGH' | 'MEDIUM' | 'LOW' | 'SUSPICIOUS';
  patternDistribution: Record<ContradictionPattern, number>;
  suspiciousFileCount: number;
}

export interface JsonFileDetail {
  file: string;
  filename: string;
  records: Array<{
    type: string;
    timestamp: string;
    source: string;
  }>;
  contradictions: Array<{
    pattern: string;
    patternLabel: string;
    severity: string;
    description: string;
    record1: {
      type: string;
      timestamp: string;
    };
    record2: {
      type: string;
      timestamp: string;
    };
  }>;
  integrityIndex: {
    score: number;
    level: string;
    totalRecords: number;
    totalContradictions: number;
  };
}

export interface JsonFullReport {
  metadata: JsonReportMetadata;
  summary: JsonReportSummary;
  details: JsonFileDetail[];
}

/**
 * 将矛盾模式转换为中文标签
 */
function patternLabel(pattern: ContradictionPattern): string {
  switch (pattern) {
    case ContradictionPattern.FORWARD_DATING: return '时间正演';
    case ContradictionPattern.BACKWARD_DATING: return '时间倒流';
    case ContradictionPattern.SEQUENCE_VIOLATION: return '顺序矛盾';
    case ContradictionPattern.TZ_MISMATCH: return '时区不一致';
    case ContradictionPattern.ZERO_DURATION: return '时间戳重叠';
    case ContradictionPattern.IMPOSSIBLE_INTERVAL: return '时间间隔异常';
    case ContradictionPattern.COVERAGE_CHECK: return '覆盖度不足';
  }
}

/**
 * 将诚信分数转换为等级
 */
function scoreToLevel(score: number): 'HIGH' | 'MEDIUM' | 'LOW' | 'SUSPICIOUS' {
  if (score >= 90) return 'HIGH';
  if (score >= 70) return 'MEDIUM';
  if (score >= 50) return 'LOW';
  return 'SUSPICIOUS';
}

/**
 * 转换时间戳记录为可序列化格式
 */
function serializeRecord(record: TimestampRecord): {
  type: string;
  timestamp: string;
  source: string;
} {
  return {
    type: record.type,
    timestamp: record.timestamp.toISOString(),
    source: record.source
  };
}

/**
 * 转换矛盾记录为可序列化格式
 */
function serializeContradiction(contradiction: Contradiction): {
  pattern: string;
  patternLabel: string;
  severity: string;
  description: string;
  record1: { type: string; timestamp: string };
  record2: { type: string; timestamp: string };
} {
  return {
    pattern: contradiction.pattern,
    patternLabel: patternLabel(contradiction.pattern),
    severity: contradiction.severity,
    description: contradiction.description,
    record1: {
      type: contradiction.record1.type,
      timestamp: contradiction.record1.timestamp.toISOString()
    },
    record2: {
      type: contradiction.record2.type,
      timestamp: contradiction.record2.timestamp.toISOString()
    }
  };
}

/**
 * 转换诚信指数为可序列化格式
 */
function serializeIntegrityIndex(index: IntegrityIndex): {
  score: number;
  level: string;
  totalRecords: number;
  totalContradictions: number;
} {
  return {
    score: index.score,
    level: index.level,
    totalRecords: index.totalRecords,
    totalContradictions: index.totalContradictions
  };
}

/**
 * 从文件路径提取文件名
 */
function extractFilename(filePath: string): string {
  return filePath.substring(filePath.lastIndexOf('/') + 1).substring(filePath.lastIndexOf('\\') + 1);
}

/**
 * 生成 JSON 格式完整报告
 */
export function generateJsonReport(
  summary: SummaryReport,
  args: CLIArgs,
  outputPath?: string
): JsonFullReport {
  // 构建元数据
  const metadata: JsonReportMetadata = {
    version: '1.0.0',
    analyzedAt: new Date().toISOString(),
    inputPath: args.input,
    outputPath: outputPath,
    format: args.format,
    recursive: args.recursive,
    pattern: args.pattern,
    tolerance: args.tolerance || 5
  };

  // 构建汇总信息
  const summaryData: JsonReportSummary = {
    totalFiles: summary.totalFiles,
    successfulFiles: summary.successfulFiles,
    failedFiles: summary.failedFiles,
    totalRecords: summary.totalRecords,
    totalContradictions: summary.totalContradictions,
    averageIntegrityScore: Math.round(summary.averageIntegrityScore * 10) / 10,
    integrityLevel: scoreToLevel(summary.averageIntegrityScore),
    patternDistribution: summary.patternDistribution,
    suspiciousFileCount: summary.suspiciousFiles.length
  };

  // 构建每个文件的详细信息
  const details: JsonFileDetail[] = summary.suspiciousFiles.map((fileAnalysis: FileAnalysis) => {
    return {
      file: fileAnalysis.file,
      filename: extractFilename(fileAnalysis.file),
      records: fileAnalysis.records.map(serializeRecord),
      contradictions: fileAnalysis.contradictions.map(serializeContradiction),
      integrityIndex: serializeIntegrityIndex(fileAnalysis.index)
    };
  });

  return {
    metadata,
    summary: summaryData,
    details
  };
}

/**
 * 将报告写入 JSON 文件
 */
export async function writeJsonReport(
  report: JsonFullReport,
  outputFilePath: string
): Promise<void> {
  const jsonContent = JSON.stringify(report, null, 2);
  await fs.ensureDir(path.dirname(outputFilePath));
  await fs.writeFile(outputFilePath, jsonContent, 'utf-8');
}

/**
 * 生成并保存 JSON 报告
 */
export async function exportJsonReport(
  summary: SummaryReport,
  args: CLIArgs,
  outputDir?: string
): Promise<string> {
  const report = generateJsonReport(summary, args, outputDir);

  // 生成输出文件名（包含时间戳避免覆盖）
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `forensic-report-${timestamp}.json`;

  // 确定输出路径
  let outputPath: string;
  if (outputDir) {
    outputPath = path.join(outputDir, filename);
  } else if (args.output) {
    outputPath = path.join(args.output, filename);
  } else {
    outputPath = path.join(process.cwd(), filename);
  }

  await writeJsonReport(report, outputPath);

  return outputPath;
}

/**
 * 生成可疑病历清单（简化版，仅包含文件列表）
 */
export function generateSuspiciousFileList(summary: SummaryReport): Array<{
  filename: string;
  file: string;
  integrityScore: number;
  integrityLevel: string;
  contradictionCount: number;
  contradictionTypes: string[];
}> {
  return summary.suspiciousFiles.map((f: FileAnalysis) => {
    const uniquePatterns = [...new Set(f.contradictions.map(c => patternLabel(c.pattern)))];
    return {
      filename: extractFilename(f.file),
      file: f.file,
      integrityScore: f.index.score,
      integrityLevel: f.index.level,
      contradictionCount: f.index.totalContradictions,
      contradictionTypes: uniquePatterns
    };
  });
}