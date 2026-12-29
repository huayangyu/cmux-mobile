export interface CmuxActiveTarget {
  window_id?: string;
  window_ref?: string;
  workspace_id?: string;
  workspace_ref?: string;
  pane_id?: string;
  pane_ref?: string;
  surface_id?: string;
  surface_ref?: string;
  surface_type?: string;
  is_browser_surface?: boolean;
}

export interface CmuxSurface {
  id: string;
  ref: string;
  index: number;
  index_in_pane?: number;
  pane_id: string;
  pane_ref: string;
  title: string;
  type: string;
  active: boolean;
  focused: boolean;
  selected: boolean;
  selected_in_pane?: boolean;
  tty?: string | null;
  url?: string | null;
}

export interface CmuxPane {
  id: string;
  ref: string;
  index: number;
  active: boolean;
  focused: boolean;
  selected_surface_id?: string | null;
  selected_surface_ref?: string | null;
  surface_count: number;
  surfaces: CmuxSurface[];
}

export interface CmuxWorkspace {
  id: string;
  ref: string;
  index: number;
  title: string;
  description?: string | null;
  active: boolean;
  selected: boolean;
  pinned?: boolean;
  panes: CmuxPane[];
}

export interface CmuxWindow {
  id: string;
  ref: string;
  index: number;
  active: boolean;
  current: boolean;
  key?: boolean;
  visible?: boolean;
  selected_workspace_id?: string | null;
  selected_workspace_ref?: string | null;
  workspace_count: number;
  workspaces: CmuxWorkspace[];
}

export interface CmuxTree {
  active?: CmuxActiveTarget | null;
  windows: CmuxWindow[];
}

export interface CmuxNotification {
  id?: string;
  title?: string;
  subtitle?: string;
  body?: string;
  workspace_id?: string;
  surface_id?: string;
  read?: boolean;
  created_at?: string;
  [key: string]: unknown;
}

// Client -> Server protocol
export type ClientMessage =
  | { type: "ping" }
  | { type: "tree.refresh"; requestId?: string }
  | {
      type: "surface.subscribe";
      workspaceId: string;
      surfaceId: string;
      lines?: number;
    }
  | { type: "surface.unsubscribe" }
  | {
      type: "input.paste";
      requestId?: string;
      workspaceId: string;
      surfaceId: string;
      text: string;
      submit?: boolean;
      force?: boolean;
    }
  | {
      type: "input.key";
      requestId?: string;
      workspaceId: string;
      surfaceId: string;
      key: string;
      force?: boolean;
    }
  | {
      type: "workspace.select";
      requestId?: string;
      workspaceId: string;
    }
  | {
      type: "surface.focus";
      requestId?: string;
      workspaceId: string;
      surfaceId: string;
    }
  | {
      type: "workspace.create";
      requestId?: string;
      name?: string;
      cwd?: string;
    };

// Server -> Client protocol
export type ServerMessage =
  | {
      type: "hello";
      bridgeVersion: string;
      cmuxVersion: string;
      hostName: string;
      serverTime: number;
    }
  | { type: "pong"; serverTime: number }
  | {
      type: "tree";
      data: CmuxTree;
      notifications: CmuxNotification[];
      updatedAt: number;
    }
  | {
      type: "screen";
      workspaceId: string;
      surfaceId: string;
      content: string;
      lineCount: number;
      hash: string;
      updatedAt: number;
    }
  | {
      type: "event";
      payload: unknown;
      receivedAt: number;
    }
  | {
      type: "ack";
      requestId: string;
      ok: boolean;
      error?: string;
    }
  | {
      type: "error";
      message: string;
    };
