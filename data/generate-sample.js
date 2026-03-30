/**
 * 病历时间戳示例数据生成器
 * 生成包含各类矛盾模式的模拟病历时间戳数据
 */
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// 时间戳类型常量 (与 src/types.ts 保持一致)
const TimestampType = {
    CREATED: 'CREATED',
    MODIFIED: 'MODIFIED',
    ACCESSED: 'ACCESSED',
    PRINTED: 'PRINTED',
    ARCHIVED: 'ARCHIVED',
    SIGNED: 'SIGNED'
};
// 创建正常样例
function createNormalSamples() {
    const samples = [];
    const baseTime = new Date('2026-03-15T08:00:00Z');
    for (let i = 1; i <= 5; i++) {
        const created = new Date(baseTime.getTime() + i * 3600000);
        const modified = new Date(created.getTime() + 1800000); // 30分钟后修改
        const signed = new Date(modified.getTime() + 3600000); // 1小时后签名
        const archived = new Date(signed.getTime() + 7200000); // 2小时后归档
        const printed = new Date(archived.getTime() + 600000); // 归档后10分钟打印
        samples.push({
            filename: `normal_case_${i}.json`,
            category: 'NORMAL',
            description: `正常病历案例${i} - 时间逻辑正常`,
            records: [
                { type: TimestampType.CREATED, timestamp: created.toISOString(), source: 'filesystem', file: `normal_case_${i}.emr` },
                { type: TimestampType.MODIFIED, timestamp: modified.toISOString(), source: 'filesystem', file: `normal_case_${i}.emr` },
                { type: TimestampType.SIGNED, timestamp: signed.toISOString(), source: 'json', file: `normal_case_${i}.json` },
                { type: TimestampType.ARCHIVED, timestamp: archived.toISOString(), source: 'json', file: `normal_case_${i}.json` },
                { type: TimestampType.PRINTED, timestamp: printed.toISOString(), source: 'json', file: `normal_case_${i}.json` }
            ]
        });
    }
    return samples;
}
// forward-dating: 修改时间早于创建时间
function createForwardDatingSamples() {
    const samples = [];
    const baseTime = new Date('2026-03-15T10:00:00Z');
    for (let i = 1; i <= 3; i++) {
        const created = new Date(baseTime.getTime() + i * 7200000);
        const modified = new Date(created.getTime() - 3600000); // 倒回1小时
        samples.push({
            filename: `forward_dating_case_${i}.json`,
            category: 'FORWARD_DATING',
            description: `时间正演矛盾案例${i} - 修改时间早于创建时间`,
            records: [
                { type: TimestampType.CREATED, timestamp: created.toISOString(), source: 'filesystem', file: `forward_dating_case_${i}.emr` },
                { type: TimestampType.MODIFIED, timestamp: modified.toISOString(), source: 'filesystem', file: `forward_dating_case_${i}.emr` }
            ]
        });
    }
    return samples;
}
// sequence-violation: 先归档后签名
function createSequenceViolationSamples() {
    const samples = [];
    const baseTime = new Date('2026-03-15T14:00:00Z');
    for (let i = 1; i <= 3; i++) {
        const signed = new Date(baseTime.getTime() + i * 3600000 + 1800000);
        const archived = new Date(signed.getTime() - 7200000); // 签名时间反而在归档之后2小时
        samples.push({
            filename: `sequence_violation_case_${i}.json`,
            category: 'SEQUENCE_VIOLATION',
            description: `顺序矛盾案例${i} - 先归档后签名（违反业务逻辑）`,
            records: [
                { type: TimestampType.ARCHIVED, timestamp: archived.toISOString(), source: 'json', file: `sequence_violation_case_${i}.json` },
                { type: TimestampType.SIGNED, timestamp: signed.toISOString(), source: 'json', file: `sequence_violation_case_${i}.json` }
            ]
        });
    }
    return samples;
}
// tz-mismatch: 时区不一致
function createTzMismatchSamples() {
    const samples = [];
    const baseTime = new Date('2026-03-15T16:00:00Z');
    for (let i = 1; i <= 3; i++) {
        const created = new Date(baseTime.getTime() + i * 1800000);
        // 模拟不同地区用户在CST(+8)和UTC时间混合操作
        const offsetCST = 8 * 3600000;
        const createdCST = new Date(created.getTime() - offsetCST);
        const modifiedUTC = new Date(created.getTime() + 3600000); // 同一时刻但时区记录为UTC
        samples.push({
            filename: `tz_mismatch_case_${i}.json`,
            category: 'TZ_MISMATCH',
            description: `时区矛盾案例${i} - 同一文件内时区记录不一致`,
            records: [
                { type: TimestampType.CREATED, timestamp: createdCST.toISOString(), source: 'json', file: `tz_mismatch_case_${i}.json` },
                { type: TimestampType.MODIFIED, timestamp: modifiedUTC.toISOString(), source: 'json', file: `tz_mismatch_case_${i}.json` }
            ]
        });
    }
    return samples;
}
// zero-duration: 时间戳完全相同
function createZeroDurationSamples() {
    const samples = [];
    const baseTime = new Date('2026-03-15T18:00:00Z');
    for (let i = 1; i <= 3; i++) {
        const sameTime = new Date(baseTime.getTime() + i * 5400000);
        samples.push({
            filename: `zero_duration_case_${i}.json`,
            category: 'ZERO_DURATION',
            description: `零时长矛盾案例${i} - 多个操作时间戳完全相同（精度问题或可疑合并）`,
            records: [
                { type: TimestampType.CREATED, timestamp: sameTime.toISOString(), source: 'filesystem', file: `zero_duration_case_${i}.emr` },
                { type: TimestampType.MODIFIED, timestamp: sameTime.toISOString(), source: 'filesystem', file: `zero_duration_case_${i}.emr` },
                { type: TimestampType.SIGNED, timestamp: sameTime.toISOString(), source: 'json', file: `zero_duration_case_${i}.json` },
                { type: TimestampType.ARCHIVED, timestamp: sameTime.toISOString(), source: 'json', file: `zero_duration_case_${i}.json` },
                { type: TimestampType.PRINTED, timestamp: sameTime.toISOString(), source: 'json', file: `zero_duration_case_${i}.json` }
            ]
        });
    }
    return samples;
}
// impossible-interval: 时间间隔不合理（如1秒内完成归档+签名+打印）
function createImpossibleIntervalSamples() {
    const samples = [];
    const baseTime = new Date('2026-03-15T20:00:00Z');
    for (let i = 1; i <= 3; i++) {
        const signed = new Date(baseTime.getTime() + i * 600000);
        const archived = new Date(signed.getTime() + 500); // 0.5秒后归档（不可能）
        const printed = new Date(archived.getTime() + 200); // 再0.2秒后打印（不可能）
        samples.push({
            filename: `impossible_interval_case_${i}.json`,
            category: 'IMPOSSIBLE_INTERVAL',
            description: `不可能间隔案例${i} - 短时间内完成多个需要时间的操作`,
            records: [
                { type: TimestampType.SIGNED, timestamp: signed.toISOString(), source: 'json', file: `impossible_interval_case_${i}.json` },
                { type: TimestampType.ARCHIVED, timestamp: archived.toISOString(), source: 'json', file: `impossible_interval_case_${i}.json` },
                { type: TimestampType.PRINTED, timestamp: printed.toISOString(), source: 'json', file: `impossible_interval_case_${i}.json` }
            ]
        });
    }
    return samples;
}
// backward-dating: 时间倒流
function createBackwardDatingSamples() {
    const samples = [];
    const baseTime = new Date('2026-03-15T09:00:00Z');
    for (let i = 1; i <= 3; i++) {
        const created = new Date(baseTime.getTime() + i * 1800000);
        const modified = new Date(created.getTime() + 1200000);
        const signed = new Date(modified.getTime() - 1800000); // 签名比修改时间早3小时
        samples.push({
            filename: `backward_dating_case_${i}.json`,
            category: 'BACKWARD_DATING',
            description: `时间倒流案例${i} - 后一操作时间早于前一操作`,
            records: [
                { type: TimestampType.CREATED, timestamp: created.toISOString(), source: 'filesystem', file: `backward_dating_case_${i}.emr` },
                { type: TimestampType.MODIFIED, timestamp: modified.toISOString(), source: 'filesystem', file: `backward_dating_case_${i}.emr` },
                { type: TimestampType.SIGNED, timestamp: signed.toISOString(), source: 'json', file: `backward_dating_case_${i}.json` }
            ]
        });
    }
    return samples;
}
// 主函数
async function generateSamples() {
    const samplesDir = path.join(__dirname, 'samples');
    // 确保目录存在
    await fs.ensureDir(samplesDir);
    // 生成所有样例
    const allSamples = [
        ...createNormalSamples(),
        ...createForwardDatingSamples(),
        ...createSequenceViolationSamples(),
        ...createTzMismatchSamples(),
        ...createZeroDurationSamples(),
        ...createImpossibleIntervalSamples(),
        ...createBackwardDatingSamples()
    ];
    // 写入每个样例文件
    for (const sample of allSamples) {
        const filePath = path.join(samplesDir, sample.filename);
        await fs.writeJson(filePath, sample, { spaces: 2, encoding: 'utf8' });
        console.log(`Generated: ${sample.filename} (${sample.category})`);
    }
    // 生成汇总索引文件
    const index = {
        generatedAt: new Date().toISOString(),
        totalSamples: allSamples.length,
        categories: {
            NORMAL: 5,
            FORWARD_DATING: 3,
            BACKWARD_DATING: 3,
            SEQUENCE_VIOLATION: 3,
            TZ_MISMATCH: 3,
            ZERO_DURATION: 3,
            IMPOSSIBLE_INTERVAL: 3
        },
        samples: allSamples.map(s => ({
            filename: s.filename,
            category: s.category,
            description: s.description,
            recordCount: s.records.length
        }))
    };
    await fs.writeJson(path.join(samplesDir, 'index.json'), index, { spaces: 2, encoding: 'utf8' });
    console.log('\nGenerated index.json');
    console.log(`Total samples: ${allSamples.length}`);
    console.log(`Output directory: ${samplesDir}`);
}
generateSamples().catch(console.error);
//# sourceMappingURL=generate-sample.js.map