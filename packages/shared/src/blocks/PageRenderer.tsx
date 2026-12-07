import type { ReactNode } from 'react';
import type { BlockNode, BlockRenderMode } from './types';
import { getBlockPlugin } from './registry';

function renderNode(node: BlockNode, mode: BlockRenderMode): ReactNode {
  const plugin = getBlockPlugin(node.pluginId);
  if (!plugin) {
    return (
      <div key={node.id} className="rounded-xl border border-bad/40 bg-bad/10 p-4 text-sm text-bad">
        Unknown block: {node.pluginId}
      </div>
    );
  }
  const children = node.children?.map((child) => renderNode(child, mode));
  const Renderer = plugin.Renderer;
  // Rendered as an element, not called as a function: an inline call would put
  // any hook a block plugin uses on PageRenderer's own fiber, so adding or
  // removing a block would change PageRenderer's hook count and tear the page down.
  return (
    <div key={node.id} data-block-id={node.id} data-block-plugin={node.pluginId}>
      <Renderer data={node.data} mode={mode} {...(children ? { children } : {})} />
    </div>
  );
}

export function PageRenderer({
  nodes,
  mode = 'view',
}: {
  nodes: BlockNode[];
  mode?: BlockRenderMode;
}) {
  if (!nodes.length) {
    return (
      <div className="rounded-2xl border border-dashed border-edge p-8 text-center text-sm text-ink3">
        Empty page
      </div>
    );
  }
  return <div className="space-y-4">{nodes.map((node) => renderNode(node, mode))}</div>;
}
