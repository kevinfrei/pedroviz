// SPDX-License-Identifier: AGPL-3.0-or-later

import { ReactElement, ReactNode, useId } from 'react';
import { useAtom, useSetAtom } from 'jotai';

import {
  Input,
  Label,
  makeStyles,
  Text,
  tokens,
  Toolbar,
  ToolbarButton,
  ToolbarGroup,
} from '@fluentui/react-components';
import { DeleteRegular, DismissRegular } from '@fluentui/react-icons';

import {
  DataType,
  DataTypeNames,
  selectedItemKeyFamily,
  symbolTableAtom,
} from '../state/SymbolTable';
import { useToast } from '../ui-tools/NotificationToast';
import { HandleDelete } from './Deleting';
import { HandleRename } from './Renaming';

const useStyles = makeStyles({
  stack: {
    display: 'grid',
    gridTemplateRows: 'auto auto minmax(0, 1fr)',
    gridTemplateColumns: 'auto',
    height: '100%',
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  toolbar: {
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  editor: {
    overflow: 'auto',
  },
});

export type ItemEditorProps = {
  name: string;
  children: ReactNode;
  type: DataType;
};

export function ItemEditor({
  name,
  children,
  type,
}: ItemEditorProps): ReactElement {
  const id = useId();
  const editorStyle = useStyles();
  const [symbolTable, setSymbolTable] = useAtom(symbolTableAtom);
  const setSelected = useSetAtom(selectedItemKeyFamily(type));
  const setToast = useToast();

  const typeName = DataTypeNames[type];
  const close = () => setSelected(undefined);

  const handleRename = (oldKey: string, newKey: string) => {
    const updated = HandleRename(type, oldKey, newKey, symbolTable);
    if (updated) {
      setSymbolTable(updated);
      setToast(`Renamed ${typeName} "${oldKey}" to "${newKey}"`);
      setSelected(newKey);
    } else {
      setToast(
        `Failed to rename ${typeName} "${oldKey}" to "${newKey}"`,
        'error',
      );
    }
  };

  const handleDelete = (keyToDelete: string) => {
    const updated = HandleDelete(type, keyToDelete, symbolTable);
    if (updated) {
      setSymbolTable(updated);
      setToast(`Deleted ${typeName} "${keyToDelete}"`);
      // TODO: Reset selected item to null
    } else {
      setToast(`Failed to delete ${typeName} "${keyToDelete}"`, 'error');
    }
  };

  return (
    <div className={editorStyle.stack}>
      <Toolbar className={editorStyle.toolbar}>
        <Text weight="bold">{typeName} Editor</Text>
        <ToolbarButton
          appearance="subtle"
          aria-label="Close"
          icon={<DismissRegular />}
          onClick={close}
        />
      </Toolbar>
      <Toolbar className={editorStyle.toolbar}>
        <ToolbarGroup>
          <Label htmlFor={id}>Name&nbsp;</Label>
          <Input
            id={id}
            type="text"
            defaultValue={name}
            key={name}
            onBlur={(e) => handleRename(name, e.target.value.trim())}
          />
        </ToolbarGroup>
        <ToolbarButton
          icon={<DeleteRegular />}
          onClick={() => handleDelete(name)}
          title={`Delete ${name}`}
        />
      </Toolbar>
      <div className={editorStyle.editor}>{children}</div>
    </div>
  );
}
