/**
 * .forensicignore 配置文件解析与匹配
 * 支持 glob 模式忽略特定文件，以及矛盾类型的严重程度上限配置
 */

import fs from 'fs-extra';
import path from 'path';
import { ContradictionPattern, Severity } from '../types.js';

// 默认配置文件名
export const DEFAULT_IGNORE_FILE = '.forensicignore';

// 严重程度等级（数值越高越严重）
const SEVERITY_LEVEL: Record<Severity, number> = {
  [Severity.CRITICAL]: 4,
  [Severity.HIGH]: 3,
  [Severity.MEDIUM]: 2,
  [Severity.LOW]: 1,
};

/**
 * forensicignore 配置结构
 */
export interface ForensicIgnoreConfig {
  // 文件忽略模式（glob）
  ignorePatterns: string[];
  // 矛盾类型的严重程度上限
  severityCaps: Partial<Record<ContradictionPattern, Severity>>;
}

/**
 * 解析 .forensicignore 文件内容
 */
function parseIgnoreFile(content: string): ForensicIgnoreConfig {
  const lines = content.split('\n');
  const config: ForensicIgnoreConfig = {
    ignorePatterns: [],
    severityCaps: {},
  };

  for (const line of lines) {
    // 去除注释和空白
    const trimmed = line.trim();

    // 跳过空行和注释
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    // 检查是否是严重程度上限配置（格式：PATTERN_NAME: SEVERITY）
    if (trimmed.includes(':')) {
      const colonIndex = trimmed.indexOf(':');
      const patternPart = trimmed.substring(0, colonIndex).trim().toUpperCase();
      const severityPart = trimmed.substring(colonIndex + 1).trim().toUpperCase();

      // 验证是否是有效的矛盾模式
      const patternEnum = Object.values(ContradictionPattern).find(
        p => p === patternPart || p === `CONTRADICTION_${patternPart}` || patternPart.includes(p)
      );

      // 验证是否是有效的严重程度
      const severityEnum = Object.values(Severity).find(s => s === severityPart);

      if (patternEnum && severityEnum) {
        config.severityCaps[patternEnum as ContradictionPattern] = severityEnum as Severity;
      }
    } else {
      // 收集 glob 模式
      config.ignorePatterns.push(trimmed);
    }
  }

  return config;
}

/**
 * 加载 .forensicignore 配置文件
 */
export async function loadIgnoreConfig(configPath: string | null): Promise<ForensicIgnoreConfig> {
  const defaultConfig: ForensicIgnoreConfig = {
    ignorePatterns: [],
    severityCaps: {},
  };

  if (!configPath) {
    return defaultConfig;
  }

  try {
    if (!(await fs.pathExists(configPath))) {
      console.warn(`[警告] 忽略配置文件不存在: ${configPath}`);
      return defaultConfig;
    }

    const content = await fs.readFile(configPath, 'utf-8');
    const config = parseIgnoreFile(content);

    console.log(`[配置] 已加载忽略规则: ${config.ignorePatterns.length} 个文件模式, ${Object.keys(config.severityCaps).length} 个严重程度上限`);

    return config;
  } catch (error) {
    console.warn(`[警告] 读取忽略配置文件失败: ${error instanceof Error ? error.message : String(error)}`);
    return defaultConfig;
  }
}

/**
 * 将 glob 模式转换为正则表达式
 */
function globToRegex(pattern: string): RegExp {
  // 转义特殊正则字符（除了 * 和 **）
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  // 将 ** 转换为目录匹配符，* 转换为文件名匹配
  const regexStr = escaped.replace(/\*\*/g, '.*').replace(/\*/g, '[^/\\\\]*');
  return new RegExp(`^${regexStr}$`, 'i');
}

/**
 * 检查文件路径是否匹配任何忽略模式
 */
export function shouldIgnoreFile(filePath: string, ignorePatterns: string[]): boolean {
  const filename = path.basename(filePath);
  const fullPath = filePath;

  for (const pattern of ignorePatterns) {
    const regex = globToRegex(pattern);

    // 同时检查文件名和完整路径
    if (regex.test(filename) || regex.test(fullPath)) {
      return true;
    }
  }

  return false;
}

/**
 * 应用严重程度上限
 * 如果矛盾的严重程度高于配置的上限，则降级到上限
 */
export function applySeverityCaps(
  severity: Severity,
  cap: Severity
): Severity {
  const currentLevel = SEVERITY_LEVEL[severity];
  const capLevel = SEVERITY_LEVEL[cap];

  // 如果当前严重程度高于上限，返回上限
  if (currentLevel > capLevel) {
    return cap;
  }

  return severity;
}

/**
 * 创建 .forensicignore 示例文件
 */
export async function createSampleIgnoreFile(outputPath: string): Promise<void> {
  const sampleContent = `# .forensicignore - 病历时间戳取证忽略规则配置文件
#
# 语法说明：
# 1. 每行一个 glob 模式，用于忽略匹配的文件
# 2. 以 # 开头的行为注释
# 3. 使用 "模式: 严重程度" 语法设置矛盾类型的严重程度上限
#    例如：IMPOSSIBLE_INTERVAL: HIGH 表示将 IMPOSSIBLE_INTERVAL 矛盾的严重程度上限设为 HIGH
#
# 示例：
# test_*.json
# mock_*.xml
# FORWARD_DATING: MEDIUM
# IMPOSSIBLE_INTERVAL: LOW

# 忽略测试文件
test_*
*_test.json

# 忽略特定矛盾类型的严重程度
IMPOSSIBLE_INTERVAL: MEDIUM
ZERO_DURATION: LOW
`;

  await fs.writeFile(outputPath, sampleContent, 'utf-8');
}
