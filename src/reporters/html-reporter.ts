/**
 * HTML 报告生成器
 * 生成可视化 HTML 报告，包含时间线图、矛盾分布图等
 */

import fs from 'fs-extra';
import * as path from 'path';
import {
  SummaryReport,
  FileAnalysis,
  Severity,
  ContradictionPattern,
  TimestampType,
  IntegrityLevel
} from '../types.js';

// 严重程度对应的颜色
const severityColors: Record<Severity, string> = {
  [Severity.CRITICAL]: '#dc2626',
  [Severity.HIGH]: '#ef4444',
  [Severity.MEDIUM]: '#f59e0b',
  [Severity.LOW]: '#3b82f6'
};

// 矛盾模式对应的中文标签
const patternLabels: Record<ContradictionPattern, string> = {
  [ContradictionPattern.FORWARD_DATING]: '时间正演',
  [ContradictionPattern.BACKWARD_DATING]: '时间倒流',
  [ContradictionPattern.SEQUENCE_VIOLATION]: '顺序矛盾',
  [ContradictionPattern.TZ_MISMATCH]: '时区不一致',
  [ContradictionPattern.ZERO_DURATION]: '时间戳重叠',
  [ContradictionPattern.IMPOSSIBLE_INTERVAL]: '时间间隔异常',
  [ContradictionPattern.COVERAGE_CHECK]: '覆盖度不足'
};

// 时间戳类型对应的颜色
const timestampColors: Record<TimestampType, string> = {
  [TimestampType.CREATED]: '#10b981',
  [TimestampType.MODIFIED]: '#3b82f6',
  [TimestampType.ACCESSED]: '#8b5cf6',
  [TimestampType.PRINTED]: '#f59e0b',
  [TimestampType.ARCHIVED]: '#6366f1',
  [TimestampType.SIGNED]: '#ec4899'
};

/**
 * 生成诚信指数等级对应的颜色
 */
function getLevelColor(level: IntegrityLevel): string {
  switch (level) {
    case 'HIGH': return '#10b981';
    case 'MEDIUM': return '#f59e0b';
    case 'LOW': return '#ef4444';
    case 'SUSPICIOUS': return '#dc2626';
  }
}

/**
 * 分数转等级
 */
function scoreToLevel(score: number): IntegrityLevel {
  if (score >= 90) return 'HIGH';
  if (score >= 70) return 'MEDIUM';
  if (score >= 50) return 'LOW';
  return 'SUSPICIOUS';
}

/**
 * 格式化日期时间
 */
function formatDateTime(date: Date): string {
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

/**
 * 生成 SVG 饼图（矛盾分布）
 */
function generatePieChart(patternDistribution: Record<ContradictionPattern, number>): string {
  const entries = Object.entries(patternDistribution).filter(([, count]) => count > 0);

  if (entries.length === 0) {
    return `<div class="no-data">未发现矛盾</div>`;
  }

  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  let cumulativePercent = 0;

  const slices = entries.map(([pattern, count]) => {
    const percent = (count / total) * 100;
    const startPercent = cumulativePercent;
    cumulativePercent += percent;

    // 计算扇形路径
    const startAngle = (startPercent / 100) * 360 - 90;
    const endAngle = (cumulativePercent / 100) * 360 - 90;

    const startRad = (startAngle * Math.PI) / 180;
    const endRad = (endAngle * Math.PI) / 180;

    const x1 = 50 + 40 * Math.cos(startRad);
    const y1 = 50 + 40 * Math.sin(startRad);
    const x2 = 50 + 40 * Math.cos(endRad);
    const y2 = 50 + 40 * Math.sin(endRad);

    const largeArc = percent > 50 ? 1 : 0;
    const patternColor = getPatternColor(pattern as ContradictionPattern);

    return `<path d="M50,50 L${x1},${y1} A40,40 0 ${largeArc},1 ${x2},${y2} Z" fill="${patternColor}" stroke="white" stroke-width="1">
              <title>${patternLabels[pattern as ContradictionPattern]}: ${count}条</title>
            </path>`;
  }).join('');

  const legend = entries.map(([pattern, count]) => {
    const color = getPatternColor(pattern as ContradictionPattern);
    const percent = ((count / total) * 100).toFixed(1);
    return `<div class="legend-item">
              <span class="legend-color" style="background: ${color}"></span>
              <span class="legend-label">${patternLabels[pattern as ContradictionPattern]}</span>
              <span class="legend-value">${count}条 (${percent}%)</span>
            </div>`;
  }).join('');

  return `
    <div class="chart-container">
      <svg viewBox="0 0 100 100" class="pie-chart">
        ${slices}
        <circle cx="50" cy="50" r="20" fill="white"/>
        <text x="50" y="50" text-anchor="middle" dominant-baseline="middle" font-size="8" fill="#374151">${total}条</text>
      </svg>
      <div class="chart-legend">${legend}</div>
    </div>
  `;
}

/**
 * 获取矛盾模式对应的颜色
 */
function getPatternColor(pattern: ContradictionPattern): string {
  switch (pattern) {
    case ContradictionPattern.FORWARD_DATING: return '#ef4444';
    case ContradictionPattern.BACKWARD_DATING: return '#f97316';
    case ContradictionPattern.SEQUENCE_VIOLATION: return '#eab308';
    case ContradictionPattern.TZ_MISMATCH: return '#8b5cf6';
    case ContradictionPattern.ZERO_DURATION: return '#06b6d4';
    case ContradictionPattern.IMPOSSIBLE_INTERVAL: return '#dc2626';
    case ContradictionPattern.COVERAGE_CHECK: return '#64748b';
  }
}

/**
 * 生成文件时间线 SVG（增强版：支持悬停详情和矛盾标注）
 */
function generateTimelineSvg(file: FileAnalysis): string {
  if (file.records.length === 0) {
    return '<div class="no-data">无时间戳记录</div>';
  }

  const records = [...file.records].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  const minTime = records[0].timestamp.getTime();
  const maxTime = records[records.length - 1].timestamp.getTime();
  const timeRange = maxTime - minTime || 1;

  const width = 600;
  const height = 160;
  const padding = 40;
  const usableWidth = width - padding * 2;

  // 计算每条记录的位置
  const points = records.map((record, index) => {
    const x = padding + ((record.timestamp.getTime() - minTime) / timeRange) * usableWidth;
    const y = 35 + (index % 3) * 20;
    return { record, x, y, index };
  });

  // 收集矛盾映射（record -> 矛盾描述列表）
  const recordContradictions = new Map<number, { pattern: ContradictionPattern; description: string; severity: Severity }[]>();
  for (const c of file.contradictions) {
    const idx1 = records.findIndex(r => r === c.record1);
    const idx2 = records.findIndex(r => r === c.record2);
    if (idx1 >= 0) {
      const existing = recordContradictions.get(idx1) || [];
      existing.push({ pattern: c.pattern, description: c.description, severity: c.severity });
      recordContradictions.set(idx1, existing);
    }
    if (idx2 >= 0) {
      const existing = recordContradictions.get(idx2) || [];
      existing.push({ pattern: c.pattern, description: c.description, severity: c.severity });
      recordContradictions.set(idx2, existing);
    }
  }

  // 生成时间线轴
  const axisY = 110;
  let axisTicks = '';
  const numTicks = Math.min(records.length, 6);
  for (let i = 0; i <= numTicks; i++) {
    const x = padding + (i / numTicks) * usableWidth;
    const time = new Date(minTime + (i / numTicks) * timeRange);
    const label = time.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    axisTicks += `<line x1="${x}" y1="${axisY}" x2="${x}" y2="${axisY + 5}" stroke="#9ca3af" stroke-width="1"/>`;
    axisTicks += `<text x="${x}" y="${axisY + 15}" text-anchor="middle" font-size="8" fill="#6b7280">${label}</text>`;
  }

  // 生成事件圆点和连线
  let eventsHtml = '';
  for (let i = 0; i < points.length; i++) {
    const { record, x, y } = points[i];
    const contradictions = recordContradictions.get(i) || [];
    const isContradiction = contradictions.length > 0;
    const color = timestampColors[record.type];
    const fillColor = isContradiction ? '#dc2626' : color;
    const strokeWidth = isContradiction ? 3 : 1.5;
    const radius = isContradiction ? 8 : 6;

    // 构建悬停详情 HTML
    const detailId = `detail-${file.file.replace(/[^a-zA-Z0-9]/g, '-')}-${i}`;
    const contradictionDetails = contradictions.map(c =>
      `• ${patternLabels[c.pattern]}: ${c.description}`
    ).join('<br>');
    const tooltipContent = isContradiction
      ? `<div class="timeline-tooltip"><strong>${record.type}</strong><br>${formatDateTime(record.timestamp)}<br><em class="warning">⚠️ ${contradictions.length}条矛盾</em><br>${contradictionDetails}</div>`
      : `<div class="timeline-tooltip"><strong>${record.type}</strong><br>${formatDateTime(record.timestamp)}</div>`;

    eventsHtml += `<g class="timeline-event${isContradiction ? ' contradiction' : ''}" data-detail-id="${detailId}">
                    <circle cx="${x}" cy="${y}" r="${radius}" fill="${fillColor}" stroke="${isContradiction ? '#991b1b' : 'white'}" stroke-width="${strokeWidth}" class="event-circle"/>
                    <text x="${x}" y="${y - 12}" text-anchor="middle" font-size="7" fill="${color}">${record.type}</text>
                    ${isContradiction ? `<text x="${x + 12}" y="${y - 8}" font-size="10" fill="#dc2626" font-weight="bold">⚠️</text>` : ''}
                  </g>`;

    // 添加悬停详情元素
    eventsHtml += `<g class="timeline-detail" id="${detailId}" transform="translate(${x + 15}, ${y - 20})">
                    ${tooltipContent}
                   </g>`;

    // 与前一个点连线
    if (i > 0) {
      const prev = points[i - 1];
      const isForward = x > prev.x;
      eventsHtml += `<line x1="${prev.x}" y1="${prev.y}" x2="${x}" y2="${y}" stroke="${isForward ? '#d1d5db' : '#fca5a5'}" stroke-width="${isForward ? 1 : 2}" stroke-dasharray="${isForward ? '' : '4,2'}"/>`;
    }
  }

  // 时间线轴
  eventsHtml += `<line x1="${padding}" y1="${axisY}" x2="${width - padding}" y2="${axisY}" stroke="#d1d5db" stroke-width="1"/>`;
  eventsHtml += axisTicks;

  return `<svg viewBox="0 0 ${width} ${height}" class="timeline-svg" data-has-contradictions="${file.contradictions.length > 0}">${eventsHtml}</svg>`;
}

/**
 * 生成单个文件的详细信息行
 */
function generateFileDetailRow(file: FileAnalysis): string {
  const filename = file.file.substring(file.file.lastIndexOf('/') + 1).substring(file.file.lastIndexOf('\\') + 1);
  const levelColor = getLevelColor(file.index.level);

  const contradictionsHtml = file.contradictions.map(c => `
    <div class="contradiction-item">
      <span class="severity-badge severity-${c.severity.toLowerCase()}">${c.severity}</span>
      <span class="pattern-label">${patternLabels[c.pattern]}</span>
      <div class="contradiction-desc">${c.description}</div>
      <div class="timestamp-pair">
        <span class="ts1">${c.record1.type}: ${formatDateTime(c.record1.timestamp)}</span>
        <span class="arrow">→</span>
        <span class="ts2">${c.record2.type}: ${formatDateTime(c.record2.timestamp)}</span>
      </div>
    </div>
  `).join('');

  return `
    <div class="file-detail">
      <div class="file-header" onclick="toggleFileDetail(this)">
        <div class="file-info">
          <span class="file-name">${filename}</span>
          <span class="file-path">${file.file}</span>
        </div>
        <div class="file-stats">
          <span class="integrity-score" style="color: ${levelColor}">${file.index.score}</span>
          <span class="integrity-level" style="background: ${levelColor}">${file.index.level}</span>
          <span class="contradiction-count">${file.contradictions.length}条矛盾</span>
          <span class="toggle-icon">▼</span>
        </div>
      </div>
      <div class="file-content">
        <div class="timeline-section">
          <h4>时间线</h4>
          ${generateTimelineSvg(file)}
        </div>
        ${file.contradictions.length > 0 ? `
          <div class="contradictions-section">
            <h4>矛盾详情</h4>
            ${contradictionsHtml}
          </div>
        ` : '<div class="no-contradictions">✓ 未发现矛盾</div>'}
      </div>
    </div>
  `;
}

/**
 * 生成完整 HTML 报告
 */
function generateHtmlReport(report: SummaryReport): string {
  const analyzedAt = formatDateTime(report.analyzedAt);
  const overallLevel = scoreToLevel(report.averageIntegrityScore);
  const overallLevelColor = getLevelColor(overallLevel);

  const suspiciousFilesHtml = report.suspiciousFiles.length > 0
    ? report.suspiciousFiles.map(f => generateFileDetailRow(f)).join('')
    : '<div class="no-data">✓ 未发现可疑文件</div>';

  const pieChart = generatePieChart(report.patternDistribution);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>病历时间戳取证分析报告 - ${analyzedAt}</title>
  <style>
    :root {
      --bg-primary: #ffffff;
      --bg-secondary: #f9fafb;
      --bg-card: #ffffff;
      --text-primary: #111827;
      --text-secondary: #6b7280;
      --border-color: #e5e7eb;
      --accent-blue: #3b82f6;
      --accent-green: #10b981;
      --accent-red: #ef4444;
      --accent-yellow: #f59e0b;
    }

    [data-theme="dark"] {
      --bg-primary: #111827;
      --bg-secondary: #1f2937;
      --bg-card: #1f2937;
      --text-primary: #f9fafb;
      --text-secondary: #9ca3af;
      --border-color: #374151;
    }

    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background: var(--bg-primary);
      color: var(--text-primary);
      line-height: 1.6;
      padding: 20px;
    }

    .container {
      max-width: 1200px;
      margin: 0 auto;
    }

    .header {
      text-align: center;
      padding: 30px 20px;
      background: linear-gradient(135deg, #1e3a5f 0%, #3b82f6 100%);
      color: white;
      border-radius: 12px;
      margin-bottom: 24px;
    }

    .header h1 {
      font-size: 24px;
      margin-bottom: 8px;
    }

    .header .subtitle {
      opacity: 0.9;
      font-size: 14px;
    }

    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }

    .stat-card {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 8px;
      padding: 16px;
      text-align: center;
    }

    .stat-card .value {
      font-size: 28px;
      font-weight: bold;
      color: var(--accent-blue);
    }

    .stat-card .value.success { color: var(--accent-green); }
    .stat-card .value.warning { color: var(--accent-yellow); }
    .stat-card .value.danger { color: var(--accent-red); }

    .stat-card .label {
      font-size: 12px;
      color: var(--text-secondary);
      margin-top: 4px;
    }

    .section {
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 8px;
      margin-bottom: 20px;
      overflow: hidden;
    }

    .section-header {
      background: var(--bg-secondary);
      padding: 12px 16px;
      font-weight: 600;
      border-bottom: 1px solid var(--border-color);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .section-content {
      padding: 16px;
    }

    .integrity-overview {
      display: flex;
      align-items: center;
      gap: 24px;
      flex-wrap: wrap;
    }

    .integrity-gauge {
      width: 120px;
      height: 120px;
      position: relative;
    }

    .integrity-gauge svg {
      transform: rotate(-90deg);
    }

    .integrity-gauge circle {
      fill: none;
      stroke-width: 12;
    }

    .integrity-gauge .bg {
      stroke: var(--border-color);
    }

    .integrity-gauge .fg {
      stroke: ${overallLevelColor};
      stroke-linecap: round;
      transition: stroke-dashoffset 0.5s ease;
    }

    .integrity-gauge .text {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      text-align: center;
    }

    .integrity-gauge .score {
      font-size: 32px;
      font-weight: bold;
      color: ${overallLevelColor};
    }

    .integrity-gauge .level {
      font-size: 12px;
      color: var(--text-secondary);
    }

    .integrity-info {
      flex: 1;
      min-width: 200px;
    }

    .integrity-info h3 {
      font-size: 18px;
      margin-bottom: 12px;
    }

    .integrity-stats {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
    }

    .integrity-stats .stat {
      display: flex;
      justify-content: space-between;
      padding: 8px;
      background: var(--bg-secondary);
      border-radius: 4px;
    }

    .chart-container {
      display: flex;
      align-items: flex-start;
      gap: 24px;
      flex-wrap: wrap;
    }

    .pie-chart {
      width: 160px;
      height: 160px;
      flex-shrink: 0;
    }

    .chart-legend {
      flex: 1;
      min-width: 200px;
    }

    .legend-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 0;
      border-bottom: 1px solid var(--border-color);
    }

    .legend-item:last-child {
      border-bottom: none;
    }

    .legend-color {
      width: 12px;
      height: 12px;
      border-radius: 2px;
      flex-shrink: 0;
    }

    .legend-label {
      flex: 1;
      font-size: 13px;
    }

    .legend-value {
      font-size: 12px;
      color: var(--text-secondary);
    }

    .file-detail {
      border: 1px solid var(--border-color);
      border-radius: 6px;
      margin-bottom: 12px;
      overflow: hidden;
    }

    .file-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 16px;
      background: var(--bg-secondary);
      cursor: pointer;
      user-select: none;
    }

    .file-header:hover {
      background: var(--border-color);
    }

    .file-info {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .file-name {
      font-weight: 600;
      font-size: 14px;
    }

    .file-path {
      font-size: 11px;
      color: var(--text-secondary);
      word-break: break-all;
    }

    .file-stats {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .integrity-score {
      font-size: 20px;
      font-weight: bold;
    }

    .integrity-level {
      font-size: 11px;
      color: white;
      padding: 2px 8px;
      border-radius: 10px;
    }

    .contradiction-count {
      font-size: 12px;
      color: var(--text-secondary);
    }

    .toggle-icon {
      font-size: 10px;
      color: var(--text-secondary);
      transition: transform 0.2s;
    }

    .file-detail.expanded .toggle-icon {
      transform: rotate(180deg);
    }

    .file-content {
      display: none;
      padding: 16px;
      background: var(--bg-primary);
    }

    .file-detail.expanded .file-content {
      display: block;
    }

    .timeline-section h4,
    .contradictions-section h4 {
      font-size: 13px;
      color: var(--text-secondary);
      margin-bottom: 12px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .timeline-svg {
      width: 100%;
      max-width: 600px;
      height: auto;
      background: var(--bg-secondary);
      border-radius: 4px;
    }

    .timeline-svg .event-circle {
      cursor: pointer;
      transition: r 0.2s ease, stroke-width 0.2s ease;
    }

    .timeline-svg .event-circle:hover {
      r: 10;
      stroke-width: 3;
    }

    .timeline-svg .contradiction .event-circle {
      animation: pulse-red 2s infinite;
    }

    @keyframes pulse-red {
      0%, 100% { filter: drop-shadow(0 0 2px #dc2626); }
      50% { filter: drop-shadow(0 0 6px #dc2626); }
    }

    .timeline-tooltip {
      display: none;
      position: absolute;
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 6px;
      padding: 10px 12px;
      font-size: 12px;
      line-height: 1.5;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      z-index: 1000;
      max-width: 280px;
      white-space: nowrap;
    }

    .timeline-tooltip .warning {
      color: #dc2626;
      font-weight: 600;
    }

    .timeline-detail {
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease;
    }

    .timeline-event:hover + .timeline-detail,
    .timeline-detail:hover {
      opacity: 1;
    }

    .timeline-event:hover ~ .timeline-detail {
      opacity: 1;
    }

    /* 矛盾标注高亮 */
    .timeline-contradiction-line {
      stroke: #dc2626;
      stroke-width: 2;
      stroke-dasharray: 4,2;
    }

    .timeline-annotation {
      font-size: 9px;
      fill: #dc2626;
      font-weight: 600;
    }

    .contradiction-item {
      background: var(--bg-secondary);
      border-radius: 6px;
      padding: 12px;
      margin-bottom: 8px;
    }

    .severity-badge {
      display: inline-block;
      font-size: 10px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 3px;
      color: white;
      margin-right: 8px;
    }

    .severity-critical { background: #dc2626; }
    .severity-high { background: #ef4444; }
    .severity-medium { background: #f59e0b; }
    .severity-low { background: #3b82f6; }

    .pattern-label {
      font-weight: 600;
      font-size: 13px;
    }

    .contradiction-desc {
      font-size: 13px;
      color: var(--text-secondary);
      margin: 8px 0;
    }

    .timestamp-pair {
      font-size: 12px;
      color: var(--text-secondary);
      font-family: monospace;
    }

    .timestamp-pair .arrow {
      margin: 0 8px;
      color: var(--accent-red);
    }

    .no-data {
      text-align: center;
      padding: 40px;
      color: var(--text-secondary);
    }

    .no-contradictions {
      text-align: center;
      padding: 20px;
      color: var(--accent-green);
      background: rgba(16, 185, 129, 0.1);
      border-radius: 6px;
    }

    .theme-toggle {
      position: fixed;
      top: 20px;
      right: 20px;
      background: var(--bg-card);
      border: 1px solid var(--border-color);
      border-radius: 6px;
      padding: 8px 12px;
      cursor: pointer;
      font-size: 12px;
      z-index: 100;
    }

    .theme-toggle:hover {
      background: var(--bg-secondary);
    }

    .footer {
      text-align: center;
      padding: 20px;
      color: var(--text-secondary);
      font-size: 12px;
    }

    @media (max-width: 768px) {
      .stats-grid {
        grid-template-columns: repeat(2, 1fr);
      }

      .integrity-overview {
        flex-direction: column;
        align-items: center;
      }

      .file-header {
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
      }

      .file-stats {
        width: 100%;
        justify-content: space-between;
      }
    }
  </style>
</head>
<body>
  <button class="theme-toggle" onclick="toggleTheme()">🌙 深色模式</button>

  <div class="container">
    <div class="header">
      <h1>🔍 病历时间戳取证分析报告</h1>
      <div class="subtitle">分析时间: ${analyzedAt}</div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="value">${report.totalFiles}</div>
        <div class="label">处理文件</div>
      </div>
      <div class="stat-card">
        <div class="value success">${report.successfulFiles}</div>
        <div class="label">成功解析</div>
      </div>
      <div class="stat-card">
        <div class="value ${report.failedFiles > 0 ? 'danger' : ''}">${report.failedFiles}</div>
        <div class="label">失败/跳过</div>
      </div>
      <div class="stat-card">
        <div class="value">${report.totalRecords}</div>
        <div class="label">时间戳记录</div>
      </div>
      <div class="stat-card">
        <div class="value ${report.totalContradictions > 0 ? 'warning' : 'success'}">${report.totalContradictions}</div>
        <div class="label">发现矛盾</div>
      </div>
      <div class="stat-card">
        <div class="value ${report.suspiciousFiles.length > 0 ? 'danger' : 'success'}">${report.suspiciousFiles.length}</div>
        <div class="label">可疑文件</div>
      </div>
    </div>

    <div class="section">
      <div class="section-header">
        <span>📊 诚信指数总览</span>
      </div>
      <div class="section-content">
        <div class="integrity-overview">
          <div class="integrity-gauge">
            <svg viewBox="0 0 120 120">
              <circle class="bg" cx="60" cy="60" r="48"/>
              <circle class="fg" cx="60" cy="60" r="48"
                stroke-dasharray="${2 * Math.PI * 48}"
                stroke-dashoffset="${2 * Math.PI * 48 * (1 - report.averageIntegrityScore / 100)}"/>
            </svg>
            <div class="text">
              <div class="score">${report.averageIntegrityScore.toFixed(1)}</div>
              <div class="level">${overallLevel}</div>
            </div>
          </div>
          <div class="integrity-info">
            <h3>时间戳诚信指数</h3>
            <div class="integrity-stats">
              <div class="stat">
                <span>HIGH (90-100)</span>
                <span style="color: #10b981">${report.averageIntegrityScore >= 90 ? '✓' : ''}</span>
              </div>
              <div class="stat">
                <span>MEDIUM (70-89)</span>
                <span style="color: #f59e0b">${report.averageIntegrityScore >= 70 && report.averageIntegrityScore < 90 ? '✓' : ''}</span>
              </div>
              <div class="stat">
                <span>LOW (50-69)</span>
                <span style="color: #ef4444">${report.averageIntegrityScore >= 50 && report.averageIntegrityScore < 70 ? '✓' : ''}</span>
              </div>
              <div class="stat">
                <span>SUSPICIOUS (&lt;50)</span>
                <span style="color: #dc2626">${report.averageIntegrityScore < 50 ? '✓' : ''}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="section">
      <div class="section-header">
        <span>📈 矛盾类型分布</span>
      </div>
      <div class="section-content">
        ${pieChart}
      </div>
    </div>

    <div class="section">
      <div class="section-header">
        <span>⚠️ 可疑文件详情</span>
        <span>${report.suspiciousFiles.length} 份</span>
      </div>
      <div class="section-content">
        ${suspiciousFilesHtml}
      </div>
    </div>

    <div class="footer">
      由 病历时间戳取证工具 自动生成 | EMDR Timestamp Forensic Tool
    </div>
  </div>

  <script>
    // 主题切换
    function toggleTheme() {
      const html = document.documentElement;
      const button = document.querySelector('.theme-toggle');

      if (html.getAttribute('data-theme') === 'dark') {
        html.removeAttribute('data-theme');
        button.textContent = '🌙 深色模式';
      } else {
        html.setAttribute('data-theme', 'dark');
        button.textContent = '☀️ 浅色模式';
      }
    }

    // 展开/收起文件详情
    function toggleFileDetail(header) {
      const detail = header.closest('.file-detail');
      detail.classList.toggle('expanded');
    }

    // 时间线悬停交互
    document.querySelectorAll('.timeline-event').forEach(event => {
      event.addEventListener('mouseenter', function() {
        const detailId = this.getAttribute('data-detail-id');
        if (detailId) {
          const detail = document.getElementById(detailId);
          if (detail) {
            detail.style.opacity = '1';
            detail.style.display = 'block';
          }
        }
      });

      event.addEventListener('mouseleave', function() {
        const detailId = this.getAttribute('data-detail-id');
        if (detailId) {
          const detail = document.getElementById(detailId);
          if (detail) {
            detail.style.opacity = '0';
            setTimeout(() => {
              if (detail.style.opacity === '0') {
                detail.style.display = 'none';
              }
            }, 200);
          }
        }
      });
    });

    // 文件展开时初始化时间线交互
    document.querySelectorAll('.file-header').forEach(header => {
      header.addEventListener('click', function() {
        const detail = this.closest('.file-detail');
        if (detail.classList.contains('expanded')) {
          // 重新绑定时间线事件
          setTimeout(() => {
            detail.querySelectorAll('.timeline-event').forEach(event => {
              event.addEventListener('mouseenter', function() {
                const detailId = this.getAttribute('data-detail-id');
                if (detailId) {
                  const detailEl = document.getElementById(detailId);
                  if (detailEl) {
                    detailEl.style.opacity = '1';
                    detailEl.style.display = 'block';
                  }
                }
              });

              event.addEventListener('mouseleave', function() {
                const detailId = this.getAttribute('data-detail-id');
                if (detailId) {
                  const detailEl = document.getElementById(detailId);
                  if (detailEl) {
                    detailEl.style.opacity = '0';
                    setTimeout(() => {
                      if (detailEl.style.opacity === '0') {
                        detailEl.style.display = 'none';
                      }
                    }, 200);
                  }
                }
              });
            });
          }, 100);
        }
      });
    });
  </script>
</body>
</html>`;
}

/**
 * 生成 HTML 报告并保存
 */
export async function generateHtmlReportFile(
  report: SummaryReport,
  outputPath?: string
): Promise<string> {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `forensic-report-${timestamp}.html`;
  const filepath = outputPath
    ? path.join(outputPath, filename)
    : path.join(process.cwd(), 'reports', filename);

  // 确保输出目录存在
  await fs.ensureDir(path.dirname(filepath));

  // 生成 HTML 内容
  const html = generateHtmlReport(report);

  // 写入文件
  await fs.writeFile(filepath, html, 'utf-8');

  return filepath;
}

export { generateHtmlReport };
