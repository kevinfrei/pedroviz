import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';

import {
  chkRef,
  mkConstInterp,
  mkCurve,
  mkFacingInterp,
  mkHeading,
  mkLinearInterp,
  mkPath,
  mkPathInterp,
  mkPiecewiseInterp,
  mkPose,
  mkPWInterpPiece,
  mkRef,
  mkTangentInterp,
  mkValue,
  SymbolTable,
} from '../../dataTypes';
import { EMPTY_SYMBOL_TABLE } from '../Constants';
import { HandleRename } from '../Editors/Renaming';
import { DataType } from '../state/SymbolTable';

const st: SymbolTable = { ...EMPTY_SYMBOL_TABLE };

beforeAll(() => {
  st.values.set('v1', mkValue(1));
  st.values.set('vv', mkRef('v1'));
  st.values.set('v5', mkValue(0.5));
  st.poses.set('p1', mkPose(mkValue(0), mkRef('v1')));
  st.poses.set('p2', mkPose(mkRef('v1'), mkRef('v1'), mkHeading(mkValue(0))));
  st.poses.set(
    'p3',
    mkPose(mkValue(0), mkValue(1), mkHeading(mkRef('v1'), false)),
  );
  st.poses.set('p4', mkRef('p1'));
  st.interpolations.set('i1', mkRef('i2'));
  st.interpolations.set('i2', mkTangentInterp(true));
  st.interpolations.set('i3a', mkFacingInterp(mkRef('p1')));
  st.interpolations.set('i3b', mkFacingInterp(mkPose(mkRef('v1'), mkValue(0))));
  st.interpolations.set('i4', mkConstInterp(mkHeading(mkRef('v1'), false)));
  st.interpolations.set('i4a', mkConstInterp(mkRef('p1')));
  st.interpolations.set(
    'i5',
    mkLinearInterp(mkHeading(mkRef('v1')), mkHeading(mkValue(0))),
  );
  st.interpolations.set('i5a', mkLinearInterp(mkRef('p1'), mkRef('p2')));
  st.interpolations.set(
    'ip1',
    mkPiecewiseInterp(
      mkPWInterpPiece(mkValue(0.1), mkRef('i1')),
      mkPWInterpPiece(mkRef('v5'), mkRef('i1')),
      mkPWInterpPiece(mkValue(1.0), mkRef('i2')),
    ),
  );
  st.interpolations.set(
    'ip2',
    mkPiecewiseInterp(
      mkPWInterpPiece(mkValue(0.1), mkConstInterp(mkRef('p1'))),
      mkPWInterpPiece(mkRef('v5'), mkRef('i1')),
      mkPWInterpPiece(mkValue(1.0), mkRef('i2')),
    ),
  );
  st.curves.set('c1', mkRef('c2'));
  st.curves.set(
    'c2',
    mkCurve(
      mkRef('i1'),
      mkRef('p1'),
      mkRef('p3'),
      mkPose(mkRef('v1'), mkRef('v1')),
    ),
  );
  st.curves.set(
    'c3',
    mkCurve(
      mkLinearInterp(mkRef('p3'), mkHeading(mkValue(0))),
      mkRef('p2'),
      mkRef('p1'),
    ),
  );
  st.curves.set(
    'c3a',
    mkCurve(
      mkLinearInterp(mkRef('p1'), mkHeading(mkValue(0))),
      mkRef('p2'),
      mkRef('p1'),
    ),
  );
  st.curves.set(
    'c4',
    mkCurve(
      mkLinearInterp(mkRef('p3'), mkHeading(mkRef('v1'))),
      mkRef('p2'),
      mkRef('p1'),
    ),
  );
  st.paths.set('path1', mkPath(mkRef('c1')));
  st.paths.set(
    'path2',
    mkPathInterp(
      mkRef('i2'),
      mkRef('c1'),
      mkCurve(mkRef('i1'), mkRef('p1'), mkPose(mkRef('v1'), mkRef('v1'))),
    ),
  );
  st.paths.set(
    'path2',
    mkPathInterp(
      mkLinearInterp(mkRef('p3'), mkHeading(mkRef('v1'))),
      mkRef('c1'),
      mkCurve(mkRef('i1'), mkRef('p1'), mkPose(mkRef('v1'), mkRef('v1'))),
    ),
  );
  st.paths.set(
    'path3',
    mkPathInterp(
      mkRef('i1'),
      mkRef('c1'),
      mkCurve(mkRef('i1'), mkRef('p1'), mkPose(mkRef('v1'), mkRef('v1'))),
    ),
  );
});

describe('Rename items in SymbolTable', () => {
  test('Rename Value', () => {
    const updated = HandleRename(DataType.Values, 'v1', 'v2', st);
    expect(updated?.values.has('v1')).toBe(false);
    expect(updated?.values.has('v2')).toBe(true);
    expect(updated?.poses.get('p1')).toEqual(mkPose(mkValue(0), mkRef('v2')));
    expect(updated?.values.get('vv')).toEqual(mkRef('v2'));
    expect(updated?.interpolations.get('i4')).toEqual(
      mkConstInterp(mkHeading(mkRef('v2'), false)),
    );
    const nope = HandleRename(DataType.Values, 'notAValue', 'foo', st);
    expect(nope).toBeUndefined();
    const up2 = HandleRename(DataType.Values, 'vv', 'v1', st);
    expect(up2).toBeUndefined();
    const up3 = HandleRename(DataType.Values, 'notAValue', 'foo', st);
    expect(up3).toBeUndefined();
  });

  test('Rename Pose', () => {
    const updated = HandleRename(DataType.Poses, 'p1', 'newPath', st);
    expect(updated?.poses.has('p1')).toBe(false);
    expect(updated?.poses.has('newPath')).toBe(true);
    const nope = HandleRename(DataType.Poses, 'notAPose', 'foo', st);
    expect(nope).toBeUndefined();
    const up2 = HandleRename(DataType.Poses, 'p4', 'newPath', st);
    expect(up2?.poses.has('p4')).toBe(false);
    expect(up2?.poses.has('newPath')).toBe(true);
  });

  test('Rename Interpolation', () => {
    const updated = HandleRename(
      DataType.Interpolations,
      'i1',
      'newInterp',
      st,
    );
    expect(updated?.interpolations.has('i1')).toBe(false);
    expect(updated?.interpolations.has('newInterp')).toBe(true);
    const c2 = updated?.curves.get('c2');
    expect(c2).toBeDefined();
    if (c2 && !chkRef(c2)) {
      expect(c2.interpolation).toEqual(mkRef('newInterp'));
    } else {
      expect('INVALID CURVE').toBe('bad bad bad');
    }
    const not = HandleRename(DataType.Interpolations, 'notAnInterp', 'foo', st);
    expect(not).toBeUndefined();
    const up2 = HandleRename(DataType.Interpolations, 'i2', 'newInterp', st);
    expect(up2?.interpolations.has('i2')).toBeFalse();
    expect(up2?.interpolations.has('newInterp')).toBe(true);
  });

  test('Rename Curve', () => {
    const updated = HandleRename(DataType.Curves, 'c1', 'newCurve', st);
    expect(updated?.curves.has('c1')).toBe(false);
    expect(updated?.curves.has('newCurve')).toBe(true);
    const not = HandleRename(DataType.Curves, 'notACurve', 'foo', st);
    expect(not).toBeUndefined();
    const up2 = HandleRename(DataType.Curves, 'c2', 'newCurve', st);
    expect(up2?.curves.has('c2')).toBeFalse();
    expect(up2?.curves.has('newCurve')).toBe(true);
  });

  test('Rename Path', () => {
    const updated = HandleRename(DataType.Paths, 'path1', 'newPath', st);
    expect(updated?.paths.has('path1')).toBe(false);
    expect(updated?.paths.has('newPath')).toBe(true);
  });

  test('No renaming', () => {
    const updated = HandleRename(DataType.JSON, 'notValue', 'newValue', st);
    expect(updated).toBeUndefined();
  });
});
