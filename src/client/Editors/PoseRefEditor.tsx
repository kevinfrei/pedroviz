// SPDX-License-Identifier: AGPL-3.0-or-later

import { ReactElement } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';

import { Radio, RadioGroup, Select, Text } from '@fluentui/react-components';
import { AlertFilled } from '@fluentui/react-icons';
import { isDefined, isError, isUndefined } from '@freik/typechk';

import {
  chkErr,
  chkRef,
  HeadingRef,
  mkNewPose,
  mkNewVal,
  mkPose,
  mkRef,
  PoseRef,
  SymbolTable,
} from '../../dataTypes';
import { Point } from '../EvalTypes';
import { ResolvedPose } from '../ResolvedTypes';
import { resolvePoseRef } from '../Resolvers';
import { hoveredPointAtom } from '../state/Rendering';
import { symbolTableAtom } from '../state/SymbolTable';
import { TitleWrapper } from '../ui-tools/TitleWrapper';
import { HeadingRefEditor } from './HeadingRefEditor';
import { ValRefEditor } from './ValRefEditor';
import { ResolvedPoseRef } from './Viewers';

// Filter out pose names that would result in errors
function validPosesForRef(
  poseKeys: string[],
  symbolTable: SymbolTable,
  name?: string,
): string[] {
  if (isUndefined(name)) {
    return poseKeys;
  }
  return poseKeys.filter(
    (k) =>
      k !== name &&
      !isError(resolvePoseRef(mkRef(k), symbolTable, new Set([name]))),
  );
}

function toRadians(yes: boolean): number {
  return yes ? Math.PI / 180 : 1;
}

function getPoint(pose: ResolvedPose | undefined): Point | undefined {
  if (isUndefined(pose)) {
    return undefined;
  }
  if (
    chkErr(pose) ||
    chkErr(pose.X) ||
    chkErr(pose.Y) ||
    chkErr(pose.heading)
  ) {
    return undefined;
  }
  if (isUndefined(pose.heading)) {
    return { x: pose.X, y: pose.Y };
  }
  if (chkErr(pose.heading.angle)) {
    return undefined;
  }
  return {
    x: pose.X,
    y: pose.Y,
    h: pose.heading.angle * toRadians(pose.heading.inRadians),
  };
}

export type PoseRefEditorProps = {
  label: string | ReactElement;
  item: PoseRef | undefined;
  name?: string;
  topLevel?: boolean;
  heading?: boolean;
  onChange: (npr: PoseRef) => void;
};

// PoseRef Control: Switch between Inline ({ X, Y, Heading, inRadians }) and Ref ({ ref })
export function PoseRefEditor({
  label,
  item,
  name,
  onChange,
  topLevel,
  heading,
}: PoseRefEditorProps): ReactElement {
  const symbolTable = useAtomValue(symbolTableAtom);
  const setHoveredPose = useSetAtom(hoveredPointAtom);
  if (isUndefined(item)) {
    return <></>;
  }
  const validPoseKeys = validPosesForRef(
    Array.from(symbolTable.poses.keys()),
    symbolTable,
    name,
  );
  const isRef = chkRef(item);
  const resolved = resolvePoseRef(item, symbolTable);
  const point = getPoint(resolved);
  const displayHeading = isDefined(heading) ? heading : true;

  const setToRef = (toRef: boolean) => {
    if (toRef) {
      onChange(mkRef(validPoseKeys[0] || ''));
    } else {
      onChange(mkNewPose());
    }
  };

  return (
    <div onMouseEnter={() => chkErr(resolved) || setHoveredPose(point)}>
      <TitleWrapper title={label} expandable={!topLevel}>
        <RadioGroup
          value={isRef ? 'ref' : 'val'}
          layout="horizontal"
          onChange={(_, data) => {
            setToRef(data.value === 'ref');
          }}>
          <Radio value="val" label="Pose" />
          <Radio value="ref" label="Reference" />
        </RadioGroup>

        {isRef ? (
          <span>
            <Select
              value={item?.ref || ''}
              onChange={(e, d) => onChange(mkRef(d.value))}>
              <option key="$" value="" disabled>
                Select Pose Reference...
              </option>
              {validPoseKeys.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </Select>
            {chkErr(resolved) && (
              <Text>
                <AlertFilled />
                {resolved.errors().map((e) => (
                  <span key={e}>
                    <Text>{e}</Text>
                    <br />
                  </span>
                ))}
                for {item?.ref}
              </Text>
            )}
            <div style={{ paddingTop: 5 }}>
              <ResolvedPoseRef
                displayHeading={displayHeading}
                pose={resolved}
              />
            </div>
          </span>
        ) : (
          <div>
            <ValRefEditor
              label="X Coordinate"
              item={item?.X || mkNewVal()}
              onChange={(X) => onChange({ ...item, X })}
            />
            <ValRefEditor
              label="Y Coordinate"
              item={item?.Y || mkNewVal()}
              onChange={(Y) => onChange({ ...item, Y })}
            />
            {displayHeading && (
              <HeadingRefEditor
                label="Heading Angle"
                optional={true}
                item={item?.heading || null}
                onChange={(heading: HeadingRef | null) => {
                  if (isDefined(heading) && heading !== null) {
                    onChange({ ...item, heading });
                  } else {
                    onChange(mkPose(item.X, item.Y));
                  }
                }}
              />
            )}
          </div>
        )}
      </TitleWrapper>
    </div>
  );
}
