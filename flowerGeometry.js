import * as THREE from 'three';

export const TOTAL_EXPRESSIONS = 22186;
export const LANGUAGE_COUNT = 117;

// Deterministic PRNG for consistent organic layout
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Evaluates a point on a single rose petal surface for either bud (bloomAmt=0) or bloom (bloomAmt=1).
 */
function evalPetalPoint(u, v, petalInfo, bloomAmt) {
  const { layerT, angle, widthScale, lengthScale, curlPhase, ruffleFreq } = petalInfo;

  // Petal silhouette width profile: narrow base, wide rounded top
  const widthProfile = Math.sin(Math.pow(v, 0.72) * Math.PI * 0.94) * (0.65 + 0.35 * Math.sin(v * Math.PI));
  const halfWidth = widthScale * widthProfile * (0.58 + 0.42 * bloomAmt);

  // Local 2D coordinates on petal
  const localX = u * halfWidth;

  // Cup curvature across width (u)
  const cupDepth = (1.0 - u * u) * (0.28 + 0.35 * (1.0 - layerT)) * (1.0 - 0.35 * bloomAmt);

  // Ruffle along the outer edge of the petal
  const edgeFactor = Math.pow(v, 2.2);
  const ruffle = Math.sin(u * Math.PI * ruffleFreq + curlPhase) * 0.08 * edgeFactor * (0.4 + 0.6 * layerT);

  // Opening angle from vertical axis
  // Inner layers stay steeper; outer layers open into a lush upward rose bowl
  const budTilt = 0.06 + layerT * 0.26;
  const bloomTilt = 0.14 + Math.pow(layerT, 0.85) * 0.92;
  const baseTilt = THREE.MathUtils.lerp(budTilt, bloomTilt, bloomAmt);

  // Along the length v, petals curve gently outward and slightly flare at tips
  const radialLen = lengthScale * v;
  const flare = Math.pow(v, 2.2) * (0.12 + 0.34 * layerT) * bloomAmt;
  const theta = baseTilt + v * (0.14 + 0.26 * layerT * bloomAmt) + flare;

  // Radial distance from flower center
  const baseRadius = 0.08 + layerT * (0.28 + 0.24 * bloomAmt);
  const r = baseRadius + radialLen * Math.sin(theta) + cupDepth * 0.38 + ruffle;

  // Vertical height (flower head sits cleanly above stem y = 0.35..2.85)
  const baseY = 0.35 + (1.0 - layerT) * 0.22;
  const y = baseY + radialLen * Math.cos(theta) - Math.pow(v, 3.0) * 0.14 * layerT * bloomAmt + ruffle * 0.3;

  // Rotate around Y by petal azimuth angle, plus tangential offset localX
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  // Slight arch wrapping around the flower center
  const wrapAngle = angle + (localX / Math.max(r, 0.35)) * (0.72 - 0.18 * bloomAmt);
  const cosW = Math.cos(wrapAngle);
  const sinW = Math.sin(wrapAngle);

  // Blend cylindrical wrap with planar tangential spread for natural rose petal look
  const x = THREE.MathUtils.lerp(r * cosA - localX * sinA, r * cosW, 0.72);
  const z = THREE.MathUtils.lerp(r * sinA + localX * cosA, r * sinW, 0.72);

  return new THREE.Vector3(x, y, z);
}

/**
 * Evaluates a point on the curved stem.
 * t in [0, 1] from bottom (-4.2) to top (0.35).
 */
function evalStemPoint(t, theta) {
  const y = THREE.MathUtils.lerp(-3.3, 0.42, t);
  // Gentle organic S-curve
  const centerX = Math.sin(t * Math.PI * 1.15) * 0.22 - (1.0 - t) * 0.10;
  const centerZ = Math.cos(t * Math.PI * 0.9) * 0.10 - 0.06;
  // Slightly thicker at the calyx/base
  const radius = 0.095 + 0.045 * Math.pow(t, 4.0) + 0.015 * (1.0 - t);
  const x = centerX + Math.cos(theta) * radius;
  const z = centerZ + Math.sin(theta) * radius;
  return new THREE.Vector3(x, y, z);
}

/**
 * Evaluates a point on a leaf attached to the stem.
 */
function evalLeafPoint(u, v, leafCfg) {
  const { attachT, sideAngle, droop, length, width, twist } = leafCfg;
  const stemCenter = evalStemPoint(attachT, 0);
  // Remove radius offset to get exact center
  stemCenter.x = Math.sin(attachT * Math.PI * 1.15) * 0.22 - (1.0 - attachT) * 0.10;
  stemCenter.z = Math.cos(attachT * Math.PI * 0.9) * 0.10 - 0.06;

  // Classic pointed oval rose leaf silhouette
  const profile = Math.sin(Math.pow(v, 0.82) * Math.PI);
  const localX = u * width * profile;
  const localZ = v * length;

  // Leaf V-fold and droop
  const foldY = Math.abs(u) * 0.12 * profile;
  const archY = Math.sin(v * Math.PI * 0.85) * 0.28 - Math.pow(v, 1.9) * droop;

  // Twist along length
  const tw = v * twist;
  const rx = localX * Math.cos(tw) - foldY * Math.sin(tw);
  const ry = localX * Math.sin(tw) + foldY * Math.cos(tw) + archY;

  const cosA = Math.cos(sideAngle);
  const sinA = Math.sin(sideAngle);

  const worldX = stemCenter.x + localZ * cosA - rx * sinA;
  const worldY = stemCenter.y + ry;
  const worldZ = stemCenter.z + localZ * sinA + rx * cosA;

  return new THREE.Vector3(worldX, worldY, worldZ);
}

/**
 * Evaluates a point on a calyx sepal beneath the rose petals.
 */
function evalSepalPoint(u, v, angle, bloomAmt) {
  const width = 0.36 * (1.0 - Math.pow(v, 1.35)) * Math.sin(Math.min(1, v * 3.5) * Math.PI * 0.5);
  const localX = u * width;
  const len = 1.15 * v;
  const tilt = THREE.MathUtils.lerp(0.32, 1.35, bloomAmt) + v * 0.55 * bloomAmt;
  const r = 0.18 + len * Math.sin(tilt);
  const y = 0.24 + len * Math.cos(tilt) - Math.pow(v, 2.2) * 0.32 * bloomAmt;

  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  return new THREE.Vector3(
    r * cosA - localX * sinA,
    y,
    r * sinA + localX * cosA
  );
}

function computeBasis(p, pU, pV, fallbackRight) {
  const right = new THREE.Vector3().subVectors(pU, p);
  const up = new THREE.Vector3().subVectors(pV, p);

  if (right.lengthSq() < 1e-8) {
    right.copy(fallbackRight);
  } else {
    right.normalize();
  }

  if (up.lengthSq() < 1e-8) {
    up.set(0, 1, 0);
  } else {
    up.normalize();
  }

  // Orthonormalize
  const normal = new THREE.Vector3().crossVectors(right, up);
  if (normal.lengthSq() < 1e-8) {
    normal.set(0, 0, 1);
  } else {
    normal.normalize();
  }
  up.crossVectors(normal, right).normalize();

  return { right, up };
}

/**
 * Builds all 22,186 instance attributes for the flower.
 */
export function buildFlowerInstanceData(aspectRatios) {
  const rand = mulberry32(22186);

  const count = TOTAL_EXPRESSIONS;
  const aStartPos = new Float32Array(count * 3);
  const aBudPos = new Float32Array(count * 3);
  const aBloomPos = new Float32Array(count * 3);
  const aBudRight = new Float32Array(count * 3);
  const aBudUp = new Float32Array(count * 3);
  const aBloomRight = new Float32Array(count * 3);
  const aBloomUp = new Float32Array(count * 3);
  const aColor = new Float32Array(count * 3);
  const aMeta = new Float32Array(count * 4); // x: atlasIndex, y: heightScale, z: revealOrder, w: partType (0=bud/petal, 1=stem/leaf)
  const aSize = new Float32Array(count * 2); // width, height

  let idx = 0;

  function writeInstance(opts) {
    if (idx >= count) return;
    const i3 = idx * 3;
    const i4 = idx * 4;
    const i2 = idx * 2;

    aStartPos[i3] = opts.startPos.x;
    aStartPos[i3 + 1] = opts.startPos.y;
    aStartPos[i3 + 2] = opts.startPos.z;

    aBudPos[i3] = opts.budPos.x;
    aBudPos[i3 + 1] = opts.budPos.y;
    aBudPos[i3 + 2] = opts.budPos.z;

    aBloomPos[i3] = opts.bloomPos.x;
    aBloomPos[i3 + 1] = opts.bloomPos.y;
    aBloomPos[i3 + 2] = opts.bloomPos.z;

    aBudRight[i3] = opts.budRight.x;
    aBudRight[i3 + 1] = opts.budRight.y;
    aBudRight[i3 + 2] = opts.budRight.z;

    aBudUp[i3] = opts.budUp.x;
    aBudUp[i3 + 1] = opts.budUp.y;
    aBudUp[i3 + 2] = opts.budUp.z;

    aBloomRight[i3] = opts.bloomRight.x;
    aBloomRight[i3 + 1] = opts.bloomRight.y;
    aBloomRight[i3 + 2] = opts.bloomRight.z;

    aBloomUp[i3] = opts.bloomUp.x;
    aBloomUp[i3 + 1] = opts.bloomUp.y;
    aBloomUp[i3 + 2] = opts.bloomUp.z;

    aColor[i3] = opts.color.r;
    aColor[i3 + 1] = opts.color.g;
    aColor[i3 + 2] = opts.color.b;

    const langIdx = opts.langIdx % LANGUAGE_COUNT;
    aMeta[i4] = langIdx;
    aMeta[i4 + 1] = opts.seed;
    aMeta[i4 + 2] = opts.revealOrder;
    aMeta[i4 + 3] = opts.partType;

    const aspect = aspectRatios[langIdx] || 2.8;
    aSize[i2] = opts.charHeight * aspect;
    aSize[i2 + 1] = opts.charHeight;

    idx++;
  }

  // ---------------------------------------------------------------------------
  // 1. STEM (~1,150 instances)
  // ---------------------------------------------------------------------------
  const stemCount = 1150;
  const stemColorDark = new THREE.Color('#287a4e');
  const stemColorLight = new THREE.Color('#6fe8a6');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < stemCount; i++) {
    const t = rand();
    const theta = rand() * Math.PI * 2;
    const p = evalStemPoint(t, theta);
    const pU = evalStemPoint(t, theta + 0.05);
    const pV = evalStemPoint(Math.min(1, t + 0.01), theta);
    const basis = computeBasis(p, pU, pV, new THREE.Vector3(1, 0, 0));

    // Flying start position: sweeping horizontally from left/right
    const side = (rand() > 0.5 ? 1 : -1) * (4.5 + rand() * 8.0);
    const startPos = new THREE.Vector3(
      p.x + side,
      p.y + (rand() - 0.5) * 3.0,
      p.z + (rand() - 0.5) * 5.0
    );

    const shade = 0.25 + 0.75 * rand();
    tmpColor.lerpColors(stemColorDark, stemColorLight, shade);

    writeInstance({
      startPos,
      budPos: p,
      bloomPos: p,
      budRight: basis.up,
      budUp: basis.right,
      bloomRight: basis.up,
      bloomUp: basis.right,
      color: tmpColor.clone(),
      langIdx: Math.floor(rand() * LANGUAGE_COUNT),
      seed: rand(),
      revealOrder: 0.10 + (1.0 - t) * 0.28 + rand() * 0.06,
      partType: 1.0,
      charHeight: 0.028 + rand() * 0.016
    });
  }

  // ---------------------------------------------------------------------------
  // 2. LEAVES (3 rose leaves on the stem, ~1,350 instances)
  // ---------------------------------------------------------------------------
  const leafConfigs = [
    { attachT: 0.54, sideAngle: -0.35, droop: 0.65, length: 1.65, width: 0.62, twist: 0.22, count: 480 },
    { attachT: 0.38, sideAngle: 2.75, droop: 0.58, length: 1.55, width: 0.58, twist: -0.25, count: 450 },
    { attachT: 0.22, sideAngle: -0.85, droop: 0.72, length: 1.38, width: 0.52, twist: 0.18, count: 420 }
  ];

  const leafDark = new THREE.Color('#236b43');
  const leafMid = new THREE.Color('#4ec784');
  const leafBright = new THREE.Color('#a4f7c8');

  for (const leaf of leafConfigs) {
    const rows = 26;
    const perRow = Math.ceil(leaf.count / rows);
    let written = 0;
    for (let r = 0; r < rows && written < leaf.count; r++) {
      const vBase = (r + 0.5) / rows;
      // More density where leaf is wider
      const profile = Math.sin(Math.pow(vBase, 0.82) * Math.PI);
      const cols = Math.max(4, Math.round(perRow * (0.45 + 0.9 * profile)));
      for (let c = 0; c < cols && written < leaf.count; c++) {
        const u = ((c + 0.5) / cols) * 2.0 - 1.0 + (rand() - 0.5) * 0.08;
        const v = THREE.MathUtils.clamp(vBase + (rand() - 0.5) * (0.6 / rows), 0.03, 0.98);
        const p = evalLeafPoint(u, v, leaf);
        const pU = evalLeafPoint(u + 0.03, v, leaf);
        const pV = evalLeafPoint(u, Math.min(0.99, v + 0.02), leaf);
        const basis = computeBasis(p, pU, pV, new THREE.Vector3(1, 0, 0));

        const startPos = new THREE.Vector3(
          p.x + (rand() - 0.5) * 14.0,
          p.y + (rand() - 0.5) * 4.0,
          p.z + (rand() - 0.5) * 8.0
        );

        // Brighter along edges & veins
        const edgeGlow = Math.abs(u) * 0.55 + v * 0.35;
        if (edgeGlow > 0.65) {
          tmpColor.lerpColors(leafMid, leafBright, (edgeGlow - 0.65) / 0.35);
        } else {
          tmpColor.lerpColors(leafDark, leafMid, edgeGlow / 0.65);
        }
        tmpColor.offsetHSL((rand() - 0.5) * 0.03, 0, (rand() - 0.5) * 0.08);

        writeInstance({
          startPos,
          budPos: p,
          bloomPos: p,
          budRight: basis.right,
          budUp: basis.up,
          bloomRight: basis.right,
          bloomUp: basis.up,
          color: tmpColor.clone(),
          langIdx: Math.floor(rand() * LANGUAGE_COUNT),
          seed: rand(),
          revealOrder: 0.24 + v * 0.18 + rand() * 0.05,
          partType: 1.0,
          charHeight: 0.034 + rand() * 0.016
        });
        written++;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3. CALYX SEPALS (5 sepals under the flower head, ~450 instances)
  // ---------------------------------------------------------------------------
  const sepalCountPer = 90;
  for (let s = 0; s < 5; s++) {
    const angle = (s / 5) * Math.PI * 2 + 0.3;
    for (let i = 0; i < sepalCountPer; i++) {
      const v = 0.05 + rand() * 0.92;
      const u = (rand() * 2.0 - 1.0) * 0.92;
      const budP = evalSepalPoint(u, v, angle, 0.0);
      const budPU = evalSepalPoint(u + 0.04, v, angle, 0.0);
      const budPV = evalSepalPoint(u, Math.min(0.99, v + 0.03), angle, 0.0);
      const budBasis = computeBasis(budP, budPU, budPV, new THREE.Vector3(1, 0, 0));

      const bloomP = evalSepalPoint(u, v, angle, 1.0);
      const bloomPU = evalSepalPoint(u + 0.04, v, angle, 1.0);
      const bloomPV = evalSepalPoint(u, Math.min(0.99, v + 0.03), angle, 1.0);
      const bloomBasis = computeBasis(bloomP, bloomPU, bloomPV, new THREE.Vector3(1, 0, 0));

      const startPos = new THREE.Vector3(
        budP.x + (rand() - 0.5) * 12.0,
        budP.y + (rand() - 0.5) * 4.0,
        budP.z + (rand() - 0.5) * 8.0
      );

      tmpColor.lerpColors(leafDark, leafBright, 0.3 + v * 0.55);

      writeInstance({
        startPos,
        budPos: budP,
        bloomPos: bloomP,
        budRight: budBasis.right,
        budUp: budBasis.up,
        bloomRight: bloomBasis.right,
        bloomUp: bloomBasis.up,
        color: tmpColor.clone(),
        langIdx: Math.floor(rand() * LANGUAGE_COUNT),
        seed: rand(),
        revealOrder: 0.16 + v * 0.15 + rand() * 0.05,
        partType: 1.0,
        charHeight: 0.030 + rand() * 0.014
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. ROSE PETALS (Remaining instances -> exact TOTAL_EXPRESSIONS = 22,186)
  // ---------------------------------------------------------------------------
  const remaining = count - idx;
  const petalCount = 34;
  const goldenAngle = 2.399963229728653; // ~137.508 degrees

  // Distribute instances across petals (outer petals are larger so they get more text)
  const petalInfos = [];
  let totalWeight = 0;
  for (let p = 0; p < petalCount; p++) {
    const layerT = p / (petalCount - 1);
    const widthScale = 0.52 + Math.pow(layerT, 0.72) * 1.65;
    const lengthScale = 1.05 + Math.pow(layerT, 0.78) * 1.95;
    const weight = widthScale * lengthScale;
    totalWeight += weight;
    petalInfos.push({
      index: p,
      layerT,
      angle: p * goldenAngle,
      widthScale,
      lengthScale,
      curlPhase: rand() * Math.PI * 2,
      ruffleFreq: 1.5 + Math.floor(rand() * 3),
      weight
    });
  }

  const deepRose = new THREE.Color('#b8255f');
  const midRose = new THREE.Color('#e85d94');
  const softPink = new THREE.Color('#ff9ec4');
  const blushEdge = new THREE.Color('#ffd6e8');

  let petalAssigned = 0;
  for (let p = 0; p < petalCount; p++) {
    const info = petalInfos[p];
    const isLast = p === petalCount - 1;
    const nPetal = isLast
      ? remaining - petalAssigned
      : Math.round((info.weight / totalWeight) * remaining);
    petalAssigned += nPetal;

    // Structured rows along v so text reads like neat curved lines when zoomed in!
    const rows = Math.max(12, Math.round(Math.sqrt(nPetal * 0.78)));
    let written = 0;

    for (let r = 0; r < rows && written < nPetal; r++) {
      const vBase = 0.06 + (r / Math.max(1, rows - 1)) * 0.92;
      const widthWeight = Math.sin(Math.pow(vBase, 0.72) * Math.PI * 0.94);
      const targetRowCount = isLast && r === rows - 1
        ? (nPetal - written)
        : Math.max(3, Math.round((nPetal / rows) * (0.42 + 0.85 * widthWeight)));

      for (let c = 0; c < targetRowCount && written < nPetal; c++) {
        const uNorm = (c + 0.5) / targetRowCount;
        const u = (uNorm * 2.0 - 1.0) * 0.94 + (rand() - 0.5) * (0.35 / targetRowCount);
        const v = THREE.MathUtils.clamp(vBase + (rand() - 0.5) * (0.45 / rows), 0.04, 0.99);

        const budP = evalPetalPoint(u, v, info, 0.0);
        const budPU = evalPetalPoint(u + 0.03, v, info, 0.0);
        const budPV = evalPetalPoint(u, Math.min(0.995, v + 0.02), info, 0.0);
        const budBasis = computeBasis(budP, budPU, budPV, new THREE.Vector3(1, 0, 0));

        const bloomP = evalPetalPoint(u, v, info, 1.0);
        const bloomPU = evalPetalPoint(u + 0.03, v, info, 1.0);
        const bloomPV = evalPetalPoint(u, Math.min(0.995, v + 0.02), info, 1.0);
        const bloomBasis = computeBasis(bloomP, bloomPU, bloomPV, new THREE.Vector3(1, 0, 0));

        // Dramatic horizontal streaming start positions like the video
        const flyAngle = info.angle + (rand() - 0.5) * 1.4;
        const flyRadius = 6.5 + rand() * 12.0;
        const startPos = new THREE.Vector3(
          Math.cos(flyAngle) * flyRadius + (rand() - 0.5) * 5.0,
          budP.y + (rand() - 0.5) * 5.5,
          Math.sin(flyAngle) * flyRadius * 0.75 + (rand() - 0.5) * 4.0
        );

        // Rich rose gradient: deeper crimson-pink inside, soft luminous pink at outer tips
        const tipGlow = Math.pow(v, 1.45);
        const outerFactor = info.layerT * 0.45 + tipGlow * 0.55;
        if (outerFactor < 0.35) {
          tmpColor.lerpColors(deepRose, midRose, outerFactor / 0.35);
        } else if (outerFactor < 0.78) {
          tmpColor.lerpColors(midRose, softPink, (outerFactor - 0.35) / 0.43);
        } else {
          tmpColor.lerpColors(softPink, blushEdge, (outerFactor - 0.78) / 0.22);
        }
        tmpColor.offsetHSL((rand() - 0.5) * 0.025, (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.07);

        // Reveal order: inner bud forms first, outer layers sweep in next
        const revealOrder = info.layerT * 0.52 + v * 0.14 + rand() * 0.12;

        // Crisp, delicate text sizing so petals look like woven typography
        const charHeight = 0.036 + info.layerT * 0.022 + rand() * 0.014;

        writeInstance({
          startPos,
          budPos: budP,
          bloomPos: bloomP,
          budRight: budBasis.right,
          budUp: budBasis.up,
          bloomRight: bloomBasis.right,
          bloomUp: bloomBasis.up,
          color: tmpColor.clone(),
          langIdx: (written + p * 7 + Math.floor(rand() * 13)) % LANGUAGE_COUNT,
          seed: rand(),
          revealOrder,
          partType: 0.0,
          charHeight
        });
        written++;
      }
    }
  }

  return {
    count: idx,
    aStartPos,
    aBudPos,
    aBloomPos,
    aBudRight,
    aBudUp,
    aBloomRight,
    aBloomUp,
    aColor,
    aMeta,
    aSize
  };
}
