/**
 * 病历时间戳取证工具 - 核心数据结构定义
 */

// 时间戳类型枚举
export enum TimestampType {
  CREATED = 'CREATED',      // 创建时间
  MODIFIED = 'MODIFIED',    // 修改时间
  ACCESSED = 'ACCESSED',    // 访问时间
  PRINTED = 'PRINTED',      // 打印时间
  ARCHIVED = 'ARCHIVED',     // 归档时间
  SIGNED = 'SIGNED'         // 签名时间
}

// 时间戳记录接口
export interface TimestampRecord {
  type: TimestampType;
  timestamp: Date;
  source: string;           // 来源：filesystem, json, xml, csv
  file: string;             // 来源文件路径
}

// 矛盾模式枚举
export enum ContradictionPattern {
  FORWARD_DATING = 'FORWARD_DATING',           // 时间正演（修改时间早于创建时间）
  BACKWARD_DATING = 'BACKWARD_DATING',         // 时间倒流（后一操作时间早于前一操作）
  SEQUENCE_VIOLATION = 'SEQUENCE_VIOLATION',   // 业务逻辑顺序矛盾（如先归档后签名）
  TZ_MISMATCH = 'TZ_MISMATCH',                 // 时区不一致
  ZERO_DURATION = 'ZERO_DURATION',             // 时间戳完全相同（精度问题或可疑合并）
  IMPOSSIBLE_INTERVAL = 'IMPOSSIBLE_INTERVAL', // 时间间隔不合理
  COVERAGE_CHECK = 'COVERAGE_CHECK'            // 时间戳类型覆盖度检查
}

// 严重程度枚举
export enum Severity {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW'
}

// 矛盾记录接口
export interface Contradiction {
  pattern: ContradictionPattern;
  record1: TimestampRecord;
  record2: TimestampRecord;
  severity: Severity;
  description: string;
}

// 诚信指数等级
export type IntegrityLevel = 'HIGH' | 'MEDIUM' | 'LOW' | 'SUSPICIOUS';

// 时间戳诚信指数接口
export interface IntegrityIndex {
  score: number;            // 0-100
  level: IntegrityLevel;
  totalRecords: number;    // 总时间戳记录数
  totalContradictions: number;  // 总矛盾数
  patternDistribution: Record<ContradictionPattern, number>;  // 各类型矛盾数量分布
}

// 单独文件分析结果
export interface FileAnalysis {
  file: string;
  records: TimestampRecord[];
  contradictions: Contradiction[];
  index: IntegrityIndex;
}

// 单文件取证报告
export interface ForensicReport {
  file: string;
  records: TimestampRecord[];
  contradictions: Contradiction[];
  index: IntegrityIndex;
  analyzedAt: Date;
}

// 汇总报告
export interface SummaryReport {
  totalFiles: number;
  successfulFiles: number;
  failedFiles: number;
  totalRecords: number;
  totalContradictions: number;
  patternDistribution: Record<ContradictionPattern, number>;
  averageIntegrityScore: number;
  suspiciousFiles: FileAnalysis[];  // 诚信指数低于50的可疑文件
  analyzedAt: Date;
}

// 分析器配置
export interface AnalyzerConfig {
  tolerance: number;        // 时钟漂移容差（秒）
  enableRules: Record<ContradictionPattern, boolean>;  // 各规则启用状态
  ignorePatterns: string[];  // 忽略的文件模式
  severityCaps: Partial<Record<ContradictionPattern, Severity>>;  // 矛盾类型的严重程度上限
}

// CLI 参数
export interface CLIArgs {
  input: string;
  output?: string;
  format: 'cli' | 'html' | 'json';
  verbose: boolean;
  recursive: boolean;
  pattern?: string;
  config?: string;
  tolerance?: number;
  parallel?: boolean;
}

// 规则检测结果
export interface RuleCheckResult {
  pattern: ContradictionPattern;
  contradictions: Contradiction[];
  enabled: boolean;
}
