# EMR Timestamp Forensic

病历时间戳取证工具 - 提取电子病历文档的多维度时间戳元数据，检测逻辑矛盾模式，建立「时间戳诚信指数」，自动生成可疑病历清单和详细矛盾报告，供医院信息科和医务科进行合规审计。

## 核心功能

- **多格式支持**：解析 JSON、XML、CSV、文件系统元数据
- **矛盾检测**：6 种矛盾模式（前溯、后溯、顺序违背、时区不一致、零时长、不合理间隔）
- **诚信指数**：基于矛盾检测计算 0-100 的时间戳诚信指数
- **多格式报告**：CLI 彩色输出、HTML 可视化报告、JSON 结构化导出
- **批量分析**：支持多目录、配置文件、并发分析
- **时钟漂移自适应**：检测系统性时钟偏移，降低误报

## 技术架构

```
┌─────────────────────────────────────────────────────────────────┐
│                     EMR Timestamp Forensic                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐        │
│   │   Parser    │───▶│   Engine    │───▶│  Reporter   │        │
│   │   模块      │    │   模块      │    │   模块      │        │
│   └─────────────┘    └─────────────┘    └─────────────┘        │
│         │                  │                  │               │
│         ▼                  ▼                  ▼               │
│   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐        │
│   │ JSON Parser │    │ 矛盾检测规则 │    │ CLI Reporter│        │
│   │ XML Parser  │    │ 时间戳诚信  │    │ HTML Reporter│        │
│   │ CSV Parser  │    │ 指数计算    │    │ JSON Reporter│        │
│   │ FS Parser   │    │ 时钟漂移   │    │ List Exporter│        │
│   └─────────────┘    └─────────────┘    └─────────────┘        │
│                                                                 │
│   输入：病历文件/目录                                              │
│   输出：CLI 彩色报告 / HTML 可视化 / JSON 结构化                  │
└─────────────────────────────────────────────────────────────────┘
```

**模块职责：**

| 模块 | 职责 | 主要文件 |
|------|------|----------|
| Parser | 解析多格式时间戳数据（JSON/XML/CSV/文件系统） | `src/parser/*.ts` |
| Engine | 矛盾检测规则、诚信指数计算、时钟漂移检测 | `src/engine/*.ts` |
| Reporter | 多格式报告生成（CLI/HTML/JSON/清单导出） | `src/reporters/*.ts` |

## 技术栈

- **语言**：TypeScript / Node.js
- **CLI**：Commander.js
- **输出**：Chalk（彩色）、HTML（SVG 图表）、JSON
- **目录**：src/（核心）、data/（示例）、reports/（输出）

## 快速开始

### 安装依赖

```bash
npm install
```

### 编译项目

```bash
npm run build
```

### 生成示例数据

```bash
npm run generate-samples
```

### 运行分析

```bash
# CLI 彩色输出（默认）
node dist/index.js --input data/samples --format cli

# HTML 可视化报告
node dist/index.js --input data/samples --output reports/ --format html

# JSON 结构化导出
node dist/index.js --input data/samples --output reports/ --format json
```

## 命令行参数

| 参数 | 说明 | 默认值 |
|------|------|--------|
| `--input, -i` | 病历文件或目录路径（必选） | - |
| `--output, -o` | 报告输出目录 | ./reports |
| `--format, -f` | 报告格式：`cli`, `html`, `json` | cli |
| `--verbose, -v` | 显示详细输出 | false |
| `--recursive` | 递归扫描子目录 | false |
| `--pattern` | Glob 文件过滤模式 | * |
| `--tolerance` | 时钟容差（秒） | 5 |
| `--config` | 批量分析配置文件 | - |
| `--parallel` | 并发分析数量 | 1 |

### --help 输出示例

```
$ node dist/index.js --help
emr-timestamp-forensic - 病历时间戳取证工具

用法：
  node dist/index.js --input <路径> [选项]

选项：
  -i, --input <路径>       病历文件或目录路径（必选）
  -o, --output <目录>      报告输出目录（默认：./reports）
  -f, --format <格式>      报告格式：cli, html, json（默认：cli）
  -v, --verbose            显示详细输出
  --recursive              递归扫描子目录
  --pattern <模式>          Glob 文件过滤模式（默认：*）
  --tolerance <秒>         时钟容差秒数（默认：5）
  --config <文件>          批量分析配置文件
  --parallel <数量>        并发分析数量（默认：1）
  -h, --help               显示帮助信息
  --version                显示版本号

示例：
  node dist/index.js --input data/samples --format cli
  node dist/index.js --input data/samples --output reports/ --format html
  node dist/index.js --input data/samples --format json --verbose
```

## 支持的矛盾类型

| 类型 | 说明 | 严重程度 |
|------|------|----------|
| FORWARD_DATING | 修改时间早于创建时间 | CRITICAL |
| BACKWARD_DATING | 时间倒流（后操作早于前操作） | HIGH |
| SEQUENCE_VIOLATION | 业务逻辑顺序矛盾（如先归档后签名） | HIGH |
| TZ_MISMATCH | 同一文件内时区不一致 | MEDIUM |
| ZERO_DURATION | 时间戳完全相同（精度问题或可疑合并） | LOW |
| IMPOSSIBLE_INTERVAL | 时间间隔不合理（如 1 秒内完成归档+签名+打印） | HIGH |

## 诚信指数等级

| 分数范围 | 等级 | 说明 |
|----------|------|------|
| 90-100 | HIGH | 时间戳记录可靠 |
| 70-89 | MEDIUM | 存在轻微异常，建议关注 |
| 50-69 | LOW | 存在明显矛盾，需要核查 |
| 0-49 | SUSPICIOUS | 高度可疑，建议彻查 |

## 输出报告解读

### CLI 报告

- 顶部显示诚信指数仪表盘
- 按严重程度分组显示矛盾列表
- 可疑文件 TOP5 排名
- `--verbose` 显示每个矛盾的详细信息

### HTML 报告

- 概览统计卡片
- 矛盾分布饼图
- 时间线图（SVG）
- 可疑文件列表
- 深色/浅色主题支持

### JSON 报告

包含完整的结构化数据，便于与医院信息系统对接

## 项目结构

```
emr-timestamp-forensic/
├── src/
│   ├── index.ts           # 主入口
│   ├── cli.ts             # CLI 参数解析
│   ├── types.ts           # 类型定义
│   ├── scanner.ts         # 文件系统扫描
│   ├── analyzer.ts        # 分析流程编排
│   ├── parser/            # 多格式解析器
│   ├── engine/             # 矛盾检测规则引擎
│   └── reporters/          # 报告生成器
├── data/
│   └── generate-sample.ts  # 示例数据生成器
├── reports/                # 报告输出目录
├── buymeacoffee.png       # 打赏图片
├── package.json
├── tsconfig.json
└── .gitignore
```

## 使用场景

- **信息科合规审计**：定期检查病历时间戳完整性
- **医务科纠纷举证**：提供时间戳矛盾分析报告
- **等级评审准备**：生成符合评审要求的时间戳合规报告
- **DRG/DIP 数据质量**：辅助核查病历时间线一致性

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
