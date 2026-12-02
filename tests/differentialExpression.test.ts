import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustPValuesBH,
  computeDifferentialExpressionFromCsv,
  generateSimulated200Genes6v6,
} from '../src/utils/differentialExpression.ts';
import {
  buildCsvFromDataset,
  classifyFeature,
  parseUploadedOmicsFile,
} from '../src/utils/omicsParser.ts';

describe('adjustPValuesBH', () => {
  it('returns an empty array for empty input', () => {
    assert.deepEqual(adjustPValuesBH([]), []);
  });

  it('computes exact Benjamini-Hochberg adjusted p-values and preserves input order', () => {
    const raw = [0.041, 0.001, 0.42, 0.008, 0.039];
    const adjusted = adjustPValuesBH(raw);

    // Sorted: [0.001 (rank 1), 0.008 (rank 2), 0.039 (rank 3), 0.041 (rank 4), 0.42 (rank 5)]
    // m=5 => [0.005, 0.02, 0.065, 0.05125, 0.42]
    // Monotone right-to-left => [0.005, 0.02, 0.05125, 0.05125, 0.42]
    assert.equal(adjusted.length, 5);
    assert.ok(Math.abs(adjusted[0] - 0.05125) < 1e-9);
    assert.ok(Math.abs(adjusted[1] - 0.005) < 1e-9);
    assert.ok(Math.abs(adjusted[2] - 0.42) < 1e-9);
    assert.ok(Math.abs(adjusted[3] - 0.02) < 1e-9);
    assert.ok(Math.abs(adjusted[4] - 0.05125) < 1e-9);
  });
});

describe('computeDifferentialExpressionFromCsv', () => {
  const sampleAnnotation = [
    'sample,group',
    'C1,Control',
    'C2,Control',
    'C3,Control',
    'T1,Treatment',
    'T2,Treatment',
    'T3,Treatment',
  ].join('\n');

  it('computes log2FC, Welch t-test p-value, and BH FDR for linear counts', () => {
    const expressionCsv = [
      'gene,pathway,C1,C2,C3,T1,T2,T3',
      'UP_GENE,Cell Cycle,10,12,11,80,84,79',
      'DOWN_GENE,Apoptosis,100,98,102,12,11,13',
      'FLAT_GENE,Glycolysis,50,51,49,50,51,49',
    ].join('\n');

    const result = computeDifferentialExpressionFromCsv(
      expressionCsv,
      sampleAnnotation,
      { datasetName: 'UnitTestDE', isLog2Transformed: false }
    );

    assert.equal(result.name, 'UnitTestDE');
    assert.equal(result.conditionA, 'Control');
    assert.equal(result.conditionB, 'Treatment');
    assert.equal(result.samples.length, 6);
    assert.equal(result.features.length, 3);

    const up = result.features.find((f) => f.id === 'UP_GENE')!;
    const down = result.features.find((f) => f.id === 'DOWN_GENE')!;
    const flat = result.features.find((f) => f.id === 'FLAT_GENE')!;

    assert.ok(up.log2FoldChange > 2.5, `Expected positive log2FC, got ${up.log2FoldChange}`);
    assert.ok(up.pValue < 0.005, `Expected significant pValue, got ${up.pValue}`);
    assert.ok(up.adjPValue >= up.pValue && up.adjPValue < 0.01);

    assert.ok(down.log2FoldChange < -2.5, `Expected negative log2FC, got ${down.log2FoldChange}`);
    assert.ok(down.pValue < 0.005);

    assert.ok(Math.abs(flat.log2FoldChange) < 0.05);
    assert.ok(flat.pValue > 0.9);
  });

  it('computes difference of means when isLog2Transformed is true', () => {
    const expressionCsv = [
      'gene,C1,C2,C3,T1,T2,T3',
      'G1,5.0,5.2,4.8,8.0,8.2,7.8',
    ].join('\n');

    const result = computeDifferentialExpressionFromCsv(
      expressionCsv,
      sampleAnnotation,
      { isLog2Transformed: true }
    );

    assert.ok(Math.abs(result.features[0].log2FoldChange - 3.0) < 1e-6);
    assert.ok(result.features[0].pValue < 0.001);
  });

  it('throws when annotation does not contain exactly two groups', () => {
    const threeGroupAnn = [
      'sample,group',
      'C1,A',
      'C2,B',
      'C3,C',
    ].join('\n');
    const exprCsv = 'gene,C1,C2,C3\nG1,10,20,30';

    assert.throws(
      () => computeDifferentialExpressionFromCsv(exprCsv, threeGroupAnn),
      /exactly 2 groups/i
    );
  });

  it('throws when fewer than 2 samples per group match the expression columns', () => {
    const annCsv = [
      'sample,group',
      'C1,Control',
      'T1,Treatment',
      'T2,Treatment',
    ].join('\n');
    const exprCsv = 'gene,C1,T1,T2\nG1,10,20,25';

    assert.throws(
      () => computeDifferentialExpressionFromCsv(exprCsv, annCsv),
      /at least 2 matched samples per group/i
    );
  });
});

describe('generateSimulated200Genes6v6 and CSV round-trip', () => {
  it('generates 200 genes across 6 Control vs 6 Treatment samples with valid DE stats', () => {
    const sim = generateSimulated200Genes6v6(12345);

    assert.equal(sim.dataset.features.length, 200);
    assert.equal(sim.dataset.samples.length, 12);
    assert.equal(sim.dataset.conditionA, 'Control');
    assert.equal(sim.dataset.conditionB, 'Treatment');

    const exprLines = sim.expressionCsv.trim().split('\n');
    const annLines = sim.annotationCsv.trim().split('\n');
    assert.equal(exprLines.length, 201); // 1 header + 200 genes
    assert.equal(annLines.length, 13); // 1 header + 12 samples

    let upCount = 0;
    let downCount = 0;
    for (const f of sim.dataset.features) {
      assert.ok(Number.isFinite(f.log2FoldChange));
      assert.ok(f.pValue > 0 && f.pValue <= 1);
      assert.ok(f.adjPValue >= f.pValue - 1e-12 && f.adjPValue <= 1);
      const status = classifyFeature(f, 1.0, 0.05);
      if (status === 'upregulated') upCount++;
      if (status === 'downregulated') downCount++;
    }

    assert.ok(upCount >= 20, `Expected >=20 upregulated genes, got ${upCount}`);
    assert.ok(downCount >= 15, `Expected >=15 downregulated genes, got ${downCount}`);
  });

  it('exports a CSV compatible with parseUploadedOmicsFile', () => {
    const sim = generateSimulated200Genes6v6(99);
    const exportedCsv = buildCsvFromDataset(sim.dataset, sim.dataset.features);
    const reParsed = parseUploadedOmicsFile('simulated_de_results.csv', exportedCsv);

    assert.equal(reParsed.features.length, 200);
    assert.equal(reParsed.samples.length, 12);
    assert.equal(reParsed.features[0].id, sim.dataset.features[0].id);
    assert.ok(
      Math.abs(reParsed.features[0].log2FoldChange - sim.dataset.features[0].log2FoldChange) < 1e-3
    );
  });
});
