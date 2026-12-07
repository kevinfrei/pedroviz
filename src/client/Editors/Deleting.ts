import { isDefined } from '@freik/typechk';

import { SymbolTable } from '../../dataTypes';
import { NewMapDelete } from '../../helpers';
import { DataType } from '../state/SymbolTable';

export function HandleDelete(
  type: DataType,
  keyToDelete: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  if (type === DataType.Paths) {
    return DeletePath(keyToDelete, symbolTable);
  }
  if (type === DataType.Curves) {
    return DeleteCurve(keyToDelete, symbolTable);
  }
  if (type === DataType.Interpolations) {
    return DeleteInterpolation(keyToDelete, symbolTable);
  }
  if (type === DataType.Poses) {
    return DeletePose(keyToDelete, symbolTable);
  }
  if (type === DataType.Values) {
    return DeleteValue(keyToDelete, symbolTable);
  }
  return undefined;
}

function DeletePose(
  keyToDelete: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const poses = NewMapDelete(symbolTable.poses, keyToDelete);
  if (isDefined(poses)) {
    return { ...symbolTable, poses };
  }
}

function DeleteValue(
  keyToDelete: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const values = NewMapDelete(symbolTable.values, keyToDelete);
  if (isDefined(values)) {
    return { ...symbolTable, values };
  }
}

function DeleteInterpolation(
  keyToDelete: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const interpolations = NewMapDelete(symbolTable.interpolations, keyToDelete);
  if (isDefined(interpolations)) {
    return { ...symbolTable, interpolations };
  }
}

function DeleteCurve(
  keyToDelete: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const curves = NewMapDelete(symbolTable.curves, keyToDelete);
  if (isDefined(curves)) {
    return { ...symbolTable, curves };
  }
}

function DeletePath(
  keyToDelete: string,
  symbolTable: SymbolTable,
): SymbolTable | undefined {
  const paths = NewMapDelete(symbolTable.paths, keyToDelete);
  if (isDefined(paths)) {
    return { ...symbolTable, paths };
  }
}
