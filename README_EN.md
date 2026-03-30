# EMR Timestamp Forensic

EMR Timestamp Forensic Tool - Extracts multi-dimensional timestamp metadata from electronic medical record documents, detects logical contradiction patterns, establishes a "Timestamp Integrity Index," and automatically generates suspicious record lists and detailed contradiction reports for hospital IT departments and medical affairs offices to conduct compliance audits.

## Core Features

- **Multi-format Support**: Parses JSON, XML, CSV, and filesystem metadata
- **Contradiction Detection**: 6 contradiction patterns (forward dating, backward dating, sequence violation, timezone inconsistency, zero duration, impossible interval)
- **Integrity Index**: Calculates a 0-100 Timestamp Integrity Index based on contradiction detection
- **Multi-format Reports**: CLI color output, HTML visualization reports, JSON structured export
- **Batch Analysis**: Supports multiple directories, configuration files, concurrent analysis
- **Clock Drift Adaptation**: Detects systemic clock offset to reduce false positives

## Technical Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     EMR Timestamp Forensic                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐        │
│   │   Parser    │───▶│   Engine    │───▶│  Reporter   │        │
│   │   Module    │    │   Module    │    │   Module    │        │
│   └─────────────┘    └─────────────┘    └─────────────┘        │
│         │                  │                  │               │
│         ▼                  ▼                  ▼               │
│   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐        │
│   │ JSON Parser │    │ Contradiction│    │ CLI Reporter│        │
│   │ XML Parser  │    │ Detection   │    │ HTML Reporter│       │
│   │ CSV Parser  │    │ Rules       │    │ JSON Reporter│       │
│   │ FS Parser   │    │ Integrity   │    │ List Exporter│       │
│   │             │    │ Index Calc. │    │             │        │
│   │             │    │ Clock Drift │    │             │        │
│   └─────────────┘    └─────────────┘    └─────────────┘        │
│                                                                 │
│   Input: Medical record files/directories                       │
│   Output: CLI color report / HTML visualization / JSON struct  │
└─────────────────────────────────────────────────────────────────┘
```

**Module Responsibilities:**

| Module | Responsibility | Main Files |
|--------|----------------|------------|
| Parser | Parse multi-format timestamp data (JSON/XML/CSV/filesystem) | `src/parser/*.ts` |
| Engine | Contradiction detection rules, integrity index calculation, clock drift detection | `src/engine/*.ts` |
| Reporter | Multi-format report generation (CLI/HTML/JSON/list export) | `src/reporters/*.ts` |

## Tech Stack

- **Language**: TypeScript / Node.js
- **CLI**: Commander.js
- **Output**: Chalk (colors), HTML (SVG charts), JSON
- **Directories**: src/ (core), data/ (samples), reports/ (output)

## Quick Start

### Install Dependencies

```bash
npm install
```

### Build Project

```bash
npm run build
```

### Generate Sample Data

```bash
npm run generate-samples
```

### Run Analysis

```bash
# CLI color output (default)
node dist/index.js --input data/samples --format cli

# HTML visualization report
node dist/index.js --input data/samples --output reports/ --format html

# JSON structured export
node dist/index.js --input data/samples --output reports/ --format json
```

## Command Line Arguments

| Argument | Description | Default |
|----------|-------------|---------|
| `--input, -i` | Medical record file or directory path (required) | - |
| `--output, -o` | Report output directory | ./reports |
| `--format, -f` | Report format: `cli`, `html`, `json` | cli |
| `--verbose, -v` | Show detailed output | false |
| `--recursive` | Recursively scan subdirectories | false |
| `--pattern` | Glob file filter pattern | * |
| `--tolerance` | Clock tolerance (seconds) | 5 |
| `--config` | Batch analysis configuration file | - |
| `--parallel` | Concurrent analysis count | 1 |

### --help Output Example

```
$ node dist/index.js --help
emr-timestamp-forensic - EMR Timestamp Forensic Tool

Usage:
  node dist/index.js --input <path> [options]

Options:
  -i, --input <path>       Medical record file or directory path (required)
  -o, --output <dir>       Report output directory (default: ./reports)
  -f, --format <format>    Report format: cli, html, json (default: cli)
  -v, --verbose            Show detailed output
  --recursive              Recursively scan subdirectories
  --pattern <pattern>      Glob file filter pattern (default: *)
  --tolerance <seconds>    Clock tolerance in seconds (default: 5)
  --config <file>          Batch analysis configuration file
  --parallel <count>       Concurrent analysis count (default: 1)
  -h, --help               Show help information
  --version                Show version number

Examples:
  node dist/index.js --input data/samples --format cli
  node dist/index.js --input data/samples --output reports/ --format html
  node dist/index.js --input data/samples --format json --verbose
```

## Supported Contradiction Types

| Type | Description | Severity |
|------|-------------|----------|
| FORWARD_DATING | Modification time earlier than creation time | CRITICAL |
| BACKWARD_DATING | Time reversal (later operation earlier than earlier operation) | HIGH |
| SEQUENCE_VIOLATION | Business logic sequence contradiction (e.g., signed before filed) | HIGH |
| TZ_MISMATCH | Timezone inconsistency within the same file | MEDIUM |
| ZERO_DURATION | Timestamps are identical (precision issue or suspicious merge) | LOW |
| IMPOSSIBLE_INTERVAL | Unreasonably short time interval (e.g., filing+signing+printing in 1 second) | HIGH |

## Integrity Index Levels

| Score Range | Level | Description |
|-------------|-------|-------------|
| 90-100 | HIGH | Timestamp records are reliable |
| 70-89 | MEDIUM | Minor anomalies present, recommend monitoring |
| 50-69 | LOW | Significant contradictions present, verification needed |
| 0-49 | SUSPICIOUS | Highly suspicious, recommend thorough investigation |

## Output Report Interpretation

### CLI Report

- Header displays integrity index dashboard
- Contradiction list grouped by severity
- TOP 5 suspicious files ranking
- `--verbose` shows detailed information for each contradiction

### HTML Report

- Overview statistics cards
- Contradiction distribution pie chart
- Timeline chart (SVG)
- Suspicious file list
- Dark/light theme support

### JSON Report

Contains complete structured data for integration with hospital information systems

## Project Structure

```
emr-timestamp-forensic/
├── src/
│   ├── index.ts           # Main entry
│   ├── cli.ts             # CLI argument parsing
│   ├── types.ts           # Type definitions
│   ├── scanner.ts         # Filesystem scanning
│   ├── analyzer.ts        # Analysis workflow orchestration
│   ├── parser/            # Multi-format parsers
│   ├── engine/             # Contradiction detection rule engine
│   └── reporters/          # Report generators
├── data/
│   └── generate-sample.ts  # Sample data generator
├── reports/                # Report output directory
├── buymeacoffee.png       # Donation image
├── package.json
├── tsconfig.json
└── .gitignore
```

## Use Cases

- **IT Department Compliance Audit**: Regular inspection of medical record timestamp integrity
- **Medical Affairs Office Dispute Evidence**: Provides timestamp contradiction analysis reports
- **Hospital Accreditation Preparation**: Generate timestamp compliance reports meeting accreditation requirements
- **DRG/DIP Data Quality**: Assist in verifying medical record timeline consistency
