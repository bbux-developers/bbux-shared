// Type-level tests for the preview protocol: checked by `tsc` (make typecheck-ts).
import type { EditorMessage, PreviewMessage, SerializedBlockDefinition } from '../index';
import { isPreviewMode, serializeRegistry, useBbuxPreview } from '../index';
import { registry } from './fixtures';

const ready: PreviewMessage = { source: 'bbux-preview', type: 'ready', path: '/', registry: [] };
const hoverNone: PreviewMessage = { source: 'bbux-preview', type: 'hover', id: null };
const err: PreviewMessage = { source: 'bbux-preview', type: 'error', id: 'b', message: 'x' };
// @ts-expect-error select needs a string id
const badSelect: PreviewMessage = { source: 'bbux-preview', type: 'select', id: null };
// @ts-expect-error the editor's source tag is not a preview message
const wrongSource: PreviewMessage = { source: 'bbux-editor', type: 'select', id: 'b' };

const render: EditorMessage = {
  source: 'bbux-editor',
  type: 'render',
  blocks: [{ id: 'b', type: 'Hero', props: {}, hidden: true }],
  selectedId: 'b',
};
const dragging: EditorMessage = {
  source: 'bbux-editor',
  type: 'render',
  blocks: [],
  dropIndicator: { beforeId: null, label: 'Add Hero here' },
};
// @ts-expect-error a drop indicator needs a label
const noLabel: EditorMessage = { source: 'bbux-editor', type: 'render', blocks: [], dropIndicator: { beforeId: 'b' } };
const scroll: EditorMessage = { source: 'bbux-editor', type: 'scrollTo', id: 'b' };
// @ts-expect-error render needs blocks
const noBlocks: EditorMessage = { source: 'bbux-editor', type: 'render' };

const serialised: SerializedBlockDefinition[] = serializeRegistry(registry);
const flag: boolean = isPreviewMode();
// @ts-expect-error a serialised block has no component
serialised[0]!.component;
type HookResult = ReturnType<typeof useBbuxPreview>;
const selected: string | null = ({} as HookResult).selectedId;

void [dragging, noLabel, ready, hoverNone, err, badSelect, wrongSource, render, scroll, noBlocks, flag, selected];
