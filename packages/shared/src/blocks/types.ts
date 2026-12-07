import type { ReactNode } from 'react';

export type BlockRenderMode = 'edit' | 'view';

export type BlockNode = {
  id: string;
  pluginId: string;
  data: Record<string, unknown>;
  children?: BlockNode[];
};

export type BlockPlugin = {
  id: string;
  title: string;
  description?: string;
  Renderer: (props: {
    data: Record<string, unknown>;
    children?: ReactNode;
    mode: BlockRenderMode;
  }) => ReactNode;
  defaultData: Record<string, unknown>;
  createInitialChildren?: () => BlockNode[];
};

export type PageDocument = {
  version: 1;
  root: BlockNode[];
};
