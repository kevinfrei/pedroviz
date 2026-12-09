// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from 'bun:test';

import {
  chkCurveRef,
  chkPath,
  chkPoseRef,
  chkRef,
  chkTangentInterp,
  getInterpType,
  InterpRef,
  mkConstInterp,
  mkCurve,
  mkFacingInterp,
  mkHeading,
  mkLinearInterp,
  mkNewCurve,
  mkNewHeading,
  mkNewPath,
  mkNewPose,
  mkNewVal,
  mkPath,
  mkPiecewiseInterp,
  mkPose,
  mkPWInterpPiece,
  mkRef,
  mkTangentInterp,
  mkValue,
} from '../../dataTypes';

test('dataTypes validation', () => {
  const interp = mkTangentInterp();
  const curve = mkCurve(
    interp,
    mkPose(mkValue(0), mkValue(0)),
    mkPose(mkValue(1), mkValue(1)),
  );
  const path = mkPath(curve);
  expect(chkTangentInterp(interp)).toBe(true);
  expect(chkCurveRef(curve)).toBe(true);
  expect(chkPath(path)).toBe(true);
  expect(chkPoseRef(mkPose(mkValue(0), mkValue(0)))).toBe(true);
  expect(
    chkPoseRef(mkPose(mkValue(0), mkValue(0), mkHeading(mkValue(0)))),
  ).toBe(true);
  expect(chkPoseRef(mkPose(mkRef('v1'), mkRef('v2')))).toBe(true);
  expect(
    chkPoseRef(mkPose(mkRef('v1'), mkRef('v2'), mkHeading(mkRef('v3')))),
  ).toBe(true);
  const tang = mkTangentInterp(true);
  expect(getInterpType(tang)).toBe('Tangent');
  const con = mkConstInterp(mkHeading(mkValue(0)));
  expect(getInterpType(con)).toBe('Constant');
  const lin = mkLinearInterp(mkRef('v1'), mkRef('v2'));
  expect(getInterpType(lin)).toBe('Linear');
  const fac = mkFacingInterp(mkRef('p1'));
  expect(getInterpType(fac)).toBe('Facing');
  const pw = mkPiecewiseInterp(
    mkPWInterpPiece(mkValue(0.1), mkRef('i1')),
    mkPWInterpPiece(mkRef('v5'), mkRef('i1')),
    mkPWInterpPiece(mkValue(1.0), mkRef('i2')),
  );
  expect(getInterpType(pw)).toBe('PieceWise');
  expect(getInterpType(mkRef('i1'))).toBe('Reference');
  expect(() => getInterpType('asdf' as unknown as InterpRef)).toThrowError(
    'Invalid Interpolator: asdf',
  );
});

test('dataTypes utility functions', () => {
  for (let i = 0; i < 10000; i++) {
    const center = Math.round(Math.random() * 100000);
    const range = Math.round(Math.random() * 100000);
    const res = mkNewVal(center, range);
    expect(res).toBeDefined();
    expect(chkRef(res)).toBeFalse();
    expect(res.val).toBeGreaterThanOrEqual(center - range);
    expect(res.val).toBeLessThanOrEqual(center + range);
    const heading = mkNewHeading();
    expect(heading).toBeDefined();
    expect(chkRef(heading)).toBeFalse();
    expect(chkRef(heading.angle)).toBeFalse();
    if (chkRef(heading) || chkRef(heading.angle)) {
      throw new Error('Heading or angle is a reference, which is invalid');
    }
    expect(heading.angle.val).toBeGreaterThanOrEqual(-180);
    expect(heading.angle.val).toBeLessThanOrEqual(180);
    expect(Math.abs(heading.angle.val % 15)).toBe(0);
    const pose = mkNewPose();
    expect(pose.heading).toBeDefined();
    expect(chkRef(pose.X)).toBeFalse();
    expect(chkRef(pose.Y)).toBeFalse();
    if (chkRef(pose.X) || chkRef(pose.Y)) {
      throw new Error('Expected values, got valrefs');
    }
    expect(pose.X.val).toBeWithin(52, 92.01);
    expect(pose.Y.val).toBeWithin(52, 92.01);
    const pose2 = mkNewPose(false, 100, 25);
    expect(pose2.heading).toBeUndefined();
    expect(chkRef(pose2.X)).toBeFalse();
    expect(chkRef(pose2.Y)).toBeFalse();
    if (chkRef(pose2.X) || chkRef(pose2.Y)) {
      throw new Error('Expected values, got valrefs');
    }
    expect(pose2.X.val).toBeWithin(75, 125.01);
    expect(pose2.Y.val).toBeWithin(75, 125.01);
  }
  const curve = mkNewCurve();
  expect(chkCurveRef(curve)).toBeTrue();
  const path = mkNewPath();
  expect(chkPath(path)).toBeTrue();
});
