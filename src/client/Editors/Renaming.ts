import { isDefined, isUndefined } from '@freik/typechk';

import {
  chkConstInterp,
  chkFacePtInterp,
  chkLinearInterp,
  chkPieceWiseInterp,
  chkRef,
  Curve,
  CurveRef,
  HeadingRef,
  Interpolator,
  InterpRef,
  mkConstInterp,
  mkCurve,
  mkFacingInterp as mkFacePtInterp,
  mkLinearInterp,
  mkRef,
  Path,
  Pose,
  PoseRef,
  RefOr,
  SymbolTable,
  ValRef,
} from '../../dataTypes';
import { NewMapRename } from '../../helpers';
import { DataType } from '../state/SymbolTable';

// This is code to handle symbol-table-wide renaming of items, which
// includes updating all references to them in other items.
// While it's a PITA, the alternative is making the studends do it
// manaully, which will be a PITA for every single user.
// This this file should have 100% coverage in the tests.

function isNonRefPair<T>(cr: [string, RefOr<T>]): cr is [string, T] {
  return !chkRef(cr[1]);
}

function RefRename<T>(
  map: Map<string, RefOr<T>>,
  oldName: string,
  newName: string,
): Map<string, RefOr<T>> | undefined {
  const items = NewMapRename(map, oldName, newName);
  if (isUndefined(items)) {
    return undefined;
  }
  return new Map<string, RefOr<T>>(
    items
      .entries()
      .map(([k, v]) =>
        chkRef(v) && v.ref === oldName ? [k, mkRef(newName)] : [k, v],
      ),
  );
}

function RenamePath(
  oldName: string,
  newName: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  // Paths are trivial...
  const paths = NewMapRename(symbolTable.paths, oldName, newName);
  if (isDefined(paths)) {
    return { ...symbolTable, paths };
  }
}

function RenameCurve(
  oldName: string,
  newName: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  // Curves require attention to other curves, and all paths for possible references
  const curves = RefRename(symbolTable.curves, oldName, newName);
  if (isUndefined(curves)) {
    return undefined;
  }
  // Now find any curve refs in the paths:
  let paths: Map<string, Path> | undefined = undefined;
  for (const [name, path] of symbolTable.paths) {
    const toSet: number[] = [];
    for (let i = 0; i < path.curves.length; i++) {
      const cr = path.curves[i];
      if (chkRef(cr) && cr.ref === oldName) {
        toSet.push(i);
      }
    }
    if (toSet.length > 0) {
      const curves: CurveRef[] = [...path.curves];
      toSet.forEach((i) => {
        curves[i] = { ref: newName };
      });
      if (isUndefined(paths)) {
        paths = new Map(symbolTable.paths);
      }
      paths.set(name, { ...path, curves });
    }
  }
  return isUndefined(paths)
    ? { ...symbolTable, curves }
    : { ...symbolTable, curves, paths };
}

function RenameInterpolation(
  oldName: string,
  newName: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const interpolations = RefRename(
    symbolTable.interpolations,
    oldName,
    newName,
  );
  if (isUndefined(interpolations)) {
    return undefined;
  }
  // Rename any interpolations in curves
  const curves: Map<string, CurveRef> = new Map(symbolTable.curves);
  let curvesChanged = false;
  for (const [name, curve] of symbolTable.curves
    .entries()
    .filter(isNonRefPair)) {
    if (chkRef(curve.interpolation) && curve.interpolation.ref === oldName) {
      curves.set(name, mkCurve(mkRef(newName), ...curve.points));
      curvesChanged = true;
    }
  }
  // Rename any interpolations in paths
  const paths: Map<string, Path> = new Map(symbolTable.paths);
  let pathsChanged = false;
  for (const [name, path] of symbolTable.paths) {
    if (
      chkRef(path.globalInterpolator) &&
      path.globalInterpolator.ref === oldName
    ) {
      paths.set(name, { ...path, globalInterpolator: mkRef(newName) });
      pathsChanged = true;
    }
  }
  const res = { ...symbolTable, interpolations };
  if (curvesChanged) {
    res.curves = curves;
  }
  if (pathsChanged) {
    res.paths = paths;
  }
  return res;
}

function RenamePose(
  oldName: string,
  newName: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const poses = RefRename(symbolTable.poses, oldName, newName);
  if (isUndefined(poses)) {
    return undefined;
  }
  // Check for poserefs in Interlopations
  let interpsChanged = false;
  const interpolations = new Map(symbolTable.interpolations);
  for (const [name, interp] of symbolTable.interpolations) {
    const renamedInterp = RenameInterpPoseRefs(interp, oldName, newName);
    if (renamedInterp) {
      interpolations.set(name, renamedInterp);
      interpsChanged = true;
    }
  }
  // Now check for poserefs in curves
  let curvesChanged = false;
  const curves = new Map(symbolTable.curves);
  for (const [name, curve] of symbolTable.curves) {
    const renamedCurve = RenameCurvePoseRefs(curve, oldName, newName);
    if (renamedCurve) {
      curves.set(name, renamedCurve);
      curvesChanged = true;
    }
  }
  // And finally, handle poserefs in curves inlined in paths
  let pathsChanges = false;
  const paths = new Map(symbolTable.paths);
  for (const [name, path] of symbolTable.paths) {
    const newCurves: CurveRef[] = [];
    let changed = false;
    for (const curve of path.curves) {
      const renamedCurve = RenameCurvePoseRefs(curve, oldName, newName);
      if (renamedCurve) {
        newCurves.push(renamedCurve);
        changed = true;
      } else {
        newCurves.push(curve);
      }
    }
    if (changed) {
      paths.set(name, { ...path, curves: newCurves });
      pathsChanges = true;
    }
  }
  let result: SymbolTable = { ...symbolTable, poses };
  if (interpsChanged) {
    result = { ...result, interpolations };
  }
  if (curvesChanged) {
    result = { ...result, curves };
  }
  if (pathsChanges) {
    result = { ...result, paths };
  }
  return result;
}

function RenameValue(
  oldName: string,
  newName: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const values = RefRename(symbolTable.values, oldName, newName);
  if (isUndefined(values)) {
    return undefined;
  }
  // Check for valrefs in Poses
  let posesChanged = false;
  const poses = new Map(symbolTable.poses);
  for (const [name, pose] of symbolTable.poses) {
    const renamedPose = RenamePoseValRefs(pose, oldName, newName);
    if (isDefined(renamedPose)) {
      poses.set(name, renamedPose);
      posesChanged = true;
    }
  }
  // Check for valrefs in Interpolations
  let interpsChanged = false;
  const interpolations = new Map(symbolTable.interpolations);
  for (const [name, interp] of symbolTable.interpolations) {
    const renamedInterp = RenameInterpValRefs(interp, oldName, newName);
    if (renamedInterp) {
      interpolations.set(name, renamedInterp);
      interpsChanged = true;
    }
  }
  // On to Curves:
  let curvesChanged = false;
  const curves = new Map(symbolTable.curves);
  for (const [name, curve] of symbolTable.curves) {
    const renamedCurve = RenameCurveValRefs(curve, oldName, newName);
    if (renamedCurve) {
      curves.set(name, renamedCurve);
      curvesChanged = true;
    }
  }
  // And finally, Paths:
  let pathsChanged = false;
  const paths = new Map(symbolTable.paths);
  for (const [name, path] of symbolTable.paths) {
    const renamedPath = RenamePathValRefs(path, oldName, newName);
    if (renamedPath) {
      paths.set(name, renamedPath);
      pathsChanged = true;
    }
  }
  let result: SymbolTable = { ...symbolTable, values };
  if (posesChanged) {
    result = { ...result, poses };
  }
  if (interpsChanged) {
    result = { ...result, interpolations };
  }
  if (curvesChanged) {
    result = { ...result, curves };
  }
  if (pathsChanged) {
    result = { ...result, paths };
  }
  return result;
}

function RenameValRef(val: ValRef, oldName: string, newName: string): boolean {
  if (chkRef(val) && val.ref === oldName) {
    val.ref = newName;
    return true;
  }
  return false;
}

function RenameHeadingValRefs(
  heading: HeadingRef,
  oldName: string,
  newName: string,
): boolean {
  if (!chkRef(heading)) {
    return RenameValRef(heading.angle, oldName, newName);
  }
  return false;
}

function RenamePoseValRefs(
  pose: PoseRef,
  oldName: string,
  newName: string,
): Pose | undefined {
  if (chkRef(pose)) {
    return undefined;
  }
  let changed = false;
  const newPose: Pose = { ...pose };
  changed = RenameValRef(pose.X, oldName, newName);
  changed = RenameValRef(pose.Y, oldName, newName) || changed;
  if (isDefined(newPose.heading)) {
    changed =
      RenameHeadingValRefs(newPose.heading, oldName, newName) || changed;
  }
  return changed ? newPose : undefined;
}

function RenameInterpValRefs(
  interp: InterpRef,
  oldName: string,
  newName: string,
): Interpolator | undefined {
  if (chkRef(interp)) {
    return undefined;
  }
  if (chkConstInterp(interp)) {
    const newInterp = { ...interp };
    if (RenameHeadingValRefs(newInterp.heading, oldName, newName)) {
      return newInterp;
    }
  } else if (chkLinearInterp(interp)) {
    const newInterp = { ...interp };
    let changed = RenameHeadingValRefs(newInterp.start, oldName, newName);
    changed = RenameHeadingValRefs(newInterp.end, oldName, newName) || changed;
    if (changed) {
      return newInterp;
    }
    return undefined;
  } else if (chkFacePtInterp(interp)) {
    const point = RenamePoseValRefs(interp.point, oldName, newName);
    if (point) {
      return mkFacePtInterp(point);
    }
  } else if (chkPieceWiseInterp(interp)) {
    let changed = false;
    const pieces = [...interp.pieces];
    pieces.forEach((p) => {
      const updated = RenameInterpValRefs(p.interpolator, oldName, newName);
      changed =
        RenameValRef(p.until, oldName, newName) ||
        updated !== undefined ||
        changed;
    });
    return changed ? { pieces } : undefined;
  }
  return undefined;
}

function RenameCurveValRefs(
  curve: CurveRef,
  oldName: string,
  newName: string,
): Curve | undefined {
  if (chkRef(curve)) {
    return undefined;
  }
  let changed = false;
  const points = [...curve.points];
  curve.points.forEach((p, i) => {
    const updated = RenamePoseValRefs(p, oldName, newName);
    if (updated) {
      changed = true;
      points[i] = updated;
    }
  });
  const interp = RenameInterpValRefs(curve.interpolation, oldName, newName);
  if (interp) {
    changed = true;
  }
  return changed
    ? { ...curve, points, interpolation: interp || curve.interpolation }
    : undefined;
}

function RenamePathValRefs(
  path: Path,
  oldName: string,
  newName: string,
): Path | undefined {
  let curvesChanged = false;
  const curves: CurveRef[] = [];
  path.curves.forEach((c) => {
    const updated = RenameCurveValRefs(c, oldName, newName);
    if (updated) {
      curvesChanged = true;
      curves.push(updated);
    } else {
      curves.push(c);
    }
  });
  const globalInterpolator = path.globalInterpolator
    ? RenameInterpValRefs(path.globalInterpolator, oldName, newName)
    : undefined;
  if (!curvesChanged && isUndefined(globalInterpolator)) {
    return undefined;
  }
  const result = { ...path };
  if (globalInterpolator) {
    result.globalInterpolator = globalInterpolator;
  }
  if (curvesChanged) {
    result.curves = curves;
  }
  return result;
}

function RenameInterpPoseRefs(
  interp: InterpRef,
  oldName: string,
  newName: string,
): Interpolator | undefined {
  if (chkRef(interp)) {
    return undefined;
  }
  if (
    chkConstInterp(interp) &&
    chkRef(interp.heading) &&
    interp.heading.ref === oldName
  ) {
    return mkConstInterp(mkRef(newName));
  } else if (chkLinearInterp(interp)) {
    // Check the two angles to see if either need renamed
    const chStart = chkRef(interp.start) && interp.start.ref === oldName;
    const chEnd = chkRef(interp.end) && interp.end.ref === oldName;
    if (!chStart && !chEnd) {
      return undefined;
    }
    const start = chStart ? mkRef(newName) : interp.start;
    const end = chEnd ? mkRef(newName) : interp.end;
    return mkLinearInterp(start, end, interp.longWay);
  } else if (
    chkFacePtInterp(interp) &&
    chkRef(interp.point) &&
    interp.point.ref === oldName
  ) {
    return mkFacePtInterp(mkRef(newName));
  } else if (chkPieceWiseInterp(interp)) {
    // Check each piece for a reference to the pose
    const pieces = [...interp.pieces];
    let changed = false;
    interp.pieces.forEach((p, i) => {
      const updated = RenameInterpPoseRefs(p.interpolator, oldName, newName);
      if (updated) {
        changed = true;
        return (pieces[i] = { ...p, interpolator: updated });
      }
      return false;
    });
    return changed ? { ...interp, pieces } : undefined;
  }
  return undefined;
}

function RenameCurvePoseRefs(
  curve: CurveRef,
  oldName: string,
  newName: string,
): Curve | undefined {
  if (chkRef(curve)) {
    return undefined;
  }
  let changed = false;
  const points = [...curve.points];
  curve.points.forEach((p, i) => {
    if (chkRef(p)) {
      if (p.ref === oldName) {
        points[i] = mkRef(newName);
        changed = true;
      }
    }
  });
  const interp = RenameInterpPoseRefs(curve.interpolation, oldName, newName);
  if (interp) {
    changed = true;
  }
  return changed
    ? { ...curve, points, interpolation: interp || curve.interpolation }
    : undefined;
}

// Walk the whole tree updating refs to the renamed item
export function HandleRename(
  type: DataType,
  oldName: string,
  newName: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  // Handle renames of all data types, because why not...
  if (type === DataType.Paths) {
    return RenamePath(oldName, newName, symbolTable);
  }
  if (type === DataType.Curves) {
    return RenameCurve(oldName, newName, symbolTable);
  }
  if (type === DataType.Interpolations) {
    return RenameInterpolation(oldName, newName, symbolTable);
  }
  if (type === DataType.Poses) {
    return RenamePose(oldName, newName, symbolTable);
  }
  if (type === DataType.Values) {
    return RenameValue(oldName, newName, symbolTable);
  }
  return undefined;
}
