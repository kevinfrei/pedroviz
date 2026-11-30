import { atom } from 'jotai';

import { SymbolTable } from '../../dataTypes';

export type UndoBuffer = {
  table: SymbolTable[];
  pos: number;
};
export const undoBufferAtom = atom<UndoBuffer>({ table: [], pos: -1 });
