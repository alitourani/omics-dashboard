import { OmicsDataset, OmicsFeature } from '../types/omics';

/**
 * Log-Gamma function via Lanczos approximation (accurate to ~15 digits).
 */
function logGamma(z: number): number {
  const cof = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.1208650973866179e-2,
    -0.5395239384953e-5,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += cof[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/**
 * Continued fraction evaluation for regularized incomplete beta function I_x(a, b).
 */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3.0e-12;
  const fpMin = 1.0e-30;

  const qab = a + b;
  const qap = a + 1.0;
  const qam = a - 1.0;

  let c = 1.0;
  let d = 1.0 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1.0 / d;
  let h = d;

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1.0 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1.0 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1.0 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1.0 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1.0) < eps) break;
  }

  return h;
}

/**
 * Regularized incomplete beta function I_x(a, b).
 */
function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const bt = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1.0 - x)
  );

  if (x < (a + 1.0) / (a + b + 2.0)) {
    return (bt * betaContinuedFraction(a, b, x)) / a;
  }
  return 1.0 - (bt * betaContinuedFraction(b, a, 1.0 - x)) / b;
}

/**
 * Two-tailed Welch's t-test p-value for two independent sample arrays.
 */
function welchTTestPValue(groupA: number[], groupB: number[]): number {
  const nA = groupA.length;
  const nB = groupB.length;
  if (nA < 2 || nB < 2) return 1;

  const meanA = groupA.reduce((s, v) => s + v, 0) / nA;
  const meanB = groupB.reduce((s, v) => s + v, 0) / nB;

  const varA = groupA.reduce((s, v) => s + (v - meanA) ** 2, 0) / (nA - 1);
  const varB = groupB.reduce((s, v) => s + (v - meanB) ** 2, 0) / (nB - 1);

  const seA = varA / nA;
  const seB = varB / nB;
  const seSum = seA + seB;

  if (seSum <= 1e-18) {
    return Math.abs(meanA - meanB) < 1e-12 ? 1 : 1e-16;
  }

  const tStat = Math.abs(meanB - meanA) / Math.sqrt(seSum);
  const df =
    (seSum * seSum) /
    ((seA * seA) / (nA - 1) + (seB * seB) / (nB - 1));

  const x = df / (df + tStat * tStat);
  const p = regularizedIncompleteBeta(df / 2, 0.5, x);
  return Math.max(1e-16, Math.min(1, p));
}

/**
 * Benjamini-Hochberg FDR multiple testing adjustment.
 */
export function adjustPValuesBH(pValues: number[]): number[] {
  const m = pValues.length;
  if (m === 0) return [];

  const indexed = pValues.map((p, idx) => ({ p, idx }));
  indexed.sort((a, b) => a.p - b.p);

  const adjustedSorted = new Array<number>(m);
  for (let i = 0; i < m; i++) {
    const rank = i + 1;
    adjustedSorted[i] = Math.min(1, (indexed[i].p * m) / rank);
  }

  // Enforce monotonicity from right to left
  for (let i = m - 2; i >= 0; i--) {
    adjustedSorted[i] = Math.min(adjustedSorted[i], adjustedSorted[i + 1]);
  }

  const result = new Array<number>(m);
  for (let i = 0; i < m; i++) {
    result[indexed[i].idx] = Math.max(1e-16, Math.min(1, adjustedSorted[i]));
  }
  return result;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export interface DifferentialExpressionOptions {
  datasetName?: string;
  isLog2Transformed?: boolean;
}

/**
 * Computes log2 fold change, Welch's t-test p-value, and Benjamini-Hochberg
 * adjusted p-values from a gene expression CSV (genes as rows, samples as columns)
 * and a sample annotation CSV assigning each sample to one of two groups.
 */
export function computeDifferentialExpressionFromCsv(
  expressionCsv: string,
  annotationCsv: string,
  options: DifferentialExpressionOptions = {}
): OmicsDataset {
  const { datasetName = 'Differential Expression Analysis', isLog2Transformed = false } = options;

  // 1. Parse sample annotation CSV
  const annLines = annotationCsv
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (annLines.length < 3) {
    throw new Error('Sample annotation CSV must have a header and at least 2 samples per group.');
  }

  const annDelim = annLines[0].includes('\t') ? '\t' : ',';
  const annHeaders = splitDelimitedLine(annLines[0], annDelim).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9]/g, '')
  );

  let sampleColIdx = annHeaders.findIndex((h) =>
    ['sample', 'sampleid', 'id', 'name', 'samplename'].includes(h)
  );
  let groupColIdx = annHeaders.findIndex((h) =>
    ['group', 'condition', 'treatment', 'class', 'phenotype', 'label'].includes(h)
  );

  if (sampleColIdx === -1 && annHeaders.length >= 2) sampleColIdx = 0;
  if (groupColIdx === -1 && annHeaders.length >= 2) groupColIdx = sampleColIdx === 0 ? 1 : 0;

  if (sampleColIdx === -1 || groupColIdx === -1) {
    throw new Error('Annotation CSV must contain sample and group columns.');
  }

  const sampleToGroup = new Map<string, string>();
  const groupOrder: string[] = [];

  for (let i = 1; i < annLines.length; i++) {
    const cells = splitDelimitedLine(annLines[i], annDelim);
    const sampleName = cells[sampleColIdx]?.trim();
    const groupName = cells[groupColIdx]?.trim();
    if (!sampleName || !groupName) continue;

    sampleToGroup.set(sampleName, groupName);
    if (!groupOrder.includes(groupName)) {
      groupOrder.push(groupName);
    }
  }

  if (groupOrder.length !== 2) {
    throw new Error(
      `Annotation file must assign samples to exactly 2 groups (found ${groupOrder.length}: ${groupOrder.join(', ') || 'none'}).`
    );
  }

  const [groupAName, groupBName] = groupOrder;

  // 2. Parse expression matrix CSV (genes as rows, samples as columns)
  const exprLines = expressionCsv
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (exprLines.length < 2) {
    throw new Error('Expression matrix CSV must include a header row and at least one gene row.');
  }

  const exprDelim = exprLines[0].includes('\t') ? '\t' : ',';
  const exprHeaders = splitDelimitedLine(exprLines[0], exprDelim);
  const normExprHeaders = exprHeaders.map((h) =>
    h.toLowerCase().replace(/[^a-z0-9]/g, '')
  );

  const pathwayColIdx = normExprHeaders.findIndex((h) =>
    ['pathway', 'category', 'process', 'description'].includes(h)
  );
  let geneColIdx = normExprHeaders.findIndex((h) =>
    ['gene', 'genesymbol', 'symbol', 'id', 'feature', 'geneid'].includes(h)
  );
  if (geneColIdx === -1) geneColIdx = 0;

  const groupASamples: Array<{ name: string; idx: number }> = [];
  const groupBSamples: Array<{ name: string; idx: number }> = [];

  exprHeaders.forEach((colName, idx) => {
    if (idx === geneColIdx || idx === pathwayColIdx) return;
    const assignedGroup = sampleToGroup.get(colName);
    if (assignedGroup === groupAName) {
      groupASamples.push({ name: colName, idx });
    } else if (assignedGroup === groupBName) {
      groupBSamples.push({ name: colName, idx });
    }
  });

  if (groupASamples.length < 2 || groupBSamples.length < 2) {
    throw new Error(
      `Need at least 2 matched samples per group in the expression matrix (found ${groupASamples.length} for "${groupAName}" and ${groupBSamples.length} for "${groupBName}").`
    );
  }

  const allMatchedSamples = [...groupASamples, ...groupBSamples];
  const rawFeatures: Array<Omit<OmicsFeature, 'adjPValue'>> = [];
  const rawPValues: number[] = [];

  for (let r = 1; r < exprLines.length; r++) {
    const cells = splitDelimitedLine(exprLines[r], exprDelim);
    const geneId = cells[geneColIdx]?.trim();
    if (!geneId) continue;

    const pathway =
      pathwayColIdx >= 0 && cells[pathwayColIdx]
        ? cells[pathwayColIdx].trim()
        : 'Simulated';

    const valsA: number[] = [];
    const valsB: number[] = [];
    const sampleMap: Record<string, number> = {};

    for (const s of groupASamples) {
      const v = parseFloat(cells[s.idx]);
      if (Number.isFinite(v)) {
        valsA.push(v);
        sampleMap[s.name] = isLog2Transformed ? v : Math.log2(Math.max(0, v) + 1);
      }
    }
    for (const s of groupBSamples) {
      const v = parseFloat(cells[s.idx]);
      if (Number.isFinite(v)) {
        valsB.push(v);
        sampleMap[s.name] = isLog2Transformed ? v : Math.log2(Math.max(0, v) + 1);
      }
    }

    if (valsA.length < 2 || valsB.length < 2) continue;

    const meanA = valsA.reduce((acc, v) => acc + v, 0) / valsA.length;
    const meanB = valsB.reduce((acc, v) => acc + v, 0) / valsB.length;
    const allRaw = [...valsA, ...valsB];
    const baseMean = allRaw.reduce((acc, v) => acc + v, 0) / allRaw.length;

    let log2FoldChange: number;
    let testA: number[];
    let testB: number[];

    if (isLog2Transformed) {
      log2FoldChange = meanB - meanA;
      testA = valsA;
      testB = valsB;
    } else {
      log2FoldChange = Math.log2((Math.max(0, meanB) + 1) / (Math.max(0, meanA) + 1));
      testA = valsA.map((v) => Math.log2(Math.max(0, v) + 1));
      testB = valsB.map((v) => Math.log2(Math.max(0, v) + 1));
    }

    const pValue = welchTTestPValue(testA, testB);
    rawPValues.push(pValue);
    rawFeatures.push({
      id: geneId,
      pathway,
      log2FoldChange,
      pValue,
      baseMean,
      values: sampleMap,
    });
  }

  if (rawFeatures.length === 0) {
    throw new Error('No valid gene rows with numeric sample values were found.');
  }

  const adjPValues = adjustPValuesBH(rawPValues);
  const features: OmicsFeature[] = rawFeatures.map((f, idx) => ({
    ...f,
    adjPValue: adjPValues[idx],
  }));

  return {
    id: `de-${Date.now()}`,
    name: datasetName,
    omicsType: 'Custom Upload',
    conditionA: groupAName,
    conditionB: groupBName,
    samples: allMatchedSamples.map((s) => s.name),
    features,
  };
}

/**
 * Deterministic PRNG (Mulberry32) so simulated 200-gene datasets are reproducible.
 */
function createSeededRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(rng: () => number): number {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

export interface SimulatedExpressionBundle {
  expressionCsv: string;
  annotationCsv: string;
  dataset: OmicsDataset;
}

/**
 * Generates a realistic simulated RNA-seq expression matrix (200 genes x 12 samples: 6 vs 6)
 * along with its sample annotation CSV, and computes DE stats (log2FC, pValue, adjPValue).
 */
export function generateSimulated200Genes6v6(seed = 20261202): SimulatedExpressionBundle {
  const rng = createSeededRng(seed);
  const pathways = [
    'Cell Cycle',
    'PI3K/AKT',
    'MAPK Signaling',
    'Apoptosis',
    'Glycolysis',
    'DNA Repair',
    'Immune Response',
    'Transcription',
  ];

  const ctrlSamples = ['Ctrl_1', 'Ctrl_2', 'Ctrl_3', 'Ctrl_4', 'Ctrl_5', 'Ctrl_6'];
  const treatSamples = ['Treat_1', 'Treat_2', 'Treat_3', 'Treat_4', 'Treat_5', 'Treat_6'];
  const allSamples = [...ctrlSamples, ...treatSamples];

  const annRows = [
    'sample,group',
    ...ctrlSamples.map((s) => `${s},Control`),
    ...treatSamples.map((s) => `${s},Treatment`),
  ];
  const annotationCsv = annRows.join('\n');

  const exprRows = [`gene,pathway,${allSamples.join(',')}`];

  for (let i = 1; i <= 200; i++) {
    const geneId = `GENE_${String(i).padStart(3, '0')}`;
    const pathway = pathways[(i - 1) % pathways.length];

    // Baseline expression in linear normalized counts (~40 to ~4000)
    const baseLog2 = 5.5 + rng() * 6.0;
    const baseLinear = Math.pow(2, baseLog2);

    // 35 upregulated, 30 downregulated, 135 background
    let effectLog2 = 0;
    if (i <= 35) {
      effectLog2 = 1.1 + rng() * 2.1; // +1.1 to +3.2 log2FC
    } else if (i <= 65) {
      effectLog2 = -(1.1 + rng() * 1.9); // -1.1 to -3.0 log2FC
    } else {
      effectLog2 = (rng() - 0.5) * 0.45; // small random drift
    }

    const noiseSigma = 0.28 + rng() * 0.18;
    const ctrlValues = ctrlSamples.map(() => {
      const logVal = baseLog2 + gaussianNoise(rng) * noiseSigma;
      return Math.max(1, Math.pow(2, logVal)).toFixed(2);
    });
    const treatValues = treatSamples.map(() => {
      const logVal = baseLog2 + effectLog2 + gaussianNoise(rng) * noiseSigma;
      return Math.max(1, Math.pow(2, logVal)).toFixed(2);
    });

    // Ensure baseline mean stays positive and realistic
    void baseLinear;
    exprRows.push(`${geneId},${pathway},${[...ctrlValues, ...treatValues].join(',')}`);
  }

  const expressionCsv = exprRows.join('\n');
  const dataset = computeDifferentialExpressionFromCsv(expressionCsv, annotationCsv, {
    datasetName: 'Simulated 200-Gene Study (6 vs 6)',
    isLog2Transformed: false,
  });

  return { expressionCsv, annotationCsv, dataset };
}
