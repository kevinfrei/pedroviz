import { isDefined, isUndefined } from '@freik/typechk';

import {
  chkRef,
  Curve,
  CurveRef,
  mkCurve,
  mkRef,
  Path,
  SymbolTable,
} from '../../dataTypes';
import { NewMapRename } from '../../helpers';
import { DataType } from '../state/SymbolTable';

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
  const curves = NewMapRename(symbolTable.curves, oldName, newName);
  if (isUndefined(curves)) {
    return undefined;
  }
  // Get all the curve refs in the curves list
  for (const cr of curves) {
    if (chkRef(cr) && cr.ref === oldName) {
      cr.ref = newName;
    }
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
  const interpolations = NewMapRename(
    symbolTable.interpolations,
    oldName,
    newName,
  );
  if (isUndefined(interpolations)) {
    return undefined;
  }
  // Rename any interpolations in curves
  const isCurvePair = (cr: [string, CurveRef]): cr is [string, Curve] =>
    !chkRef(cr[1]);
  const curves: Map<string, CurveRef> = new Map(symbolTable.curves);
  let curvesChanged = false;
  for (const [name, curve] of symbolTable.curves
    .entries()
    .filter(isCurvePair)) {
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
  if (!curvesChanged && !pathsChanged) {
    return { ...symbolTable, interpolations };
  } else if (curvesChanged && pathsChanged) {
    return { ...symbolTable, interpolations, curves, paths };
  } else if (pathsChanged) {
    return { ...symbolTable, interpolations, paths };
  }
  // curvesChanged
  return { ...symbolTable, interpolations, curves };
}

function RenamePose(
  oldName: string,
  newName: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const poses = NewMapRename(symbolTable.poses, oldName, newName);
  if (isDefined(poses)) {
    return { ...symbolTable, poses };
  }
}

function RenameValue(
  oldName: string,
  newName: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const values = NewMapRename(symbolTable.values, oldName, newName);
  if (isDefined(values)) {
    return { ...symbolTable, values };
  }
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
