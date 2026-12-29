import Foundation

struct CmuxActiveTarget: Codable, Equatable {
    let windowId: String?
    let workspaceId: String?
    let paneId: String?
    let surfaceId: String?
    let surfaceType: String?

    enum CodingKeys: String, CodingKey {
        case windowId = "window_id"
        case workspaceId = "workspace_id"
        case paneId = "pane_id"
        case surfaceId = "surface_id"
        case surfaceType = "surface_type"
    }
}

struct CmuxSurface: Codable, Identifiable, Hashable {
    let id: String
    let ref: String
    let index: Int
    let paneId: String
    let paneRef: String
    let title: String
    let type: String
    let active: Bool
    let focused: Bool
    let selected: Bool
    let tty: String?
    let url: String?

    enum CodingKeys: String, CodingKey {
        case id, ref, index, title, type, active, focused, selected, tty, url
        case paneId = "pane_id"
        case paneRef = "pane_ref"
    }
}

struct CmuxPane: Codable, Identifiable, Hashable {
    let id: String
    let ref: String
    let index: Int
    let active: Bool
    let focused: Bool
    let selectedSurfaceId: String?
    let surfaceCount: Int
    let surfaces: [CmuxSurface]

    enum CodingKeys: String, CodingKey {
        case id, ref, index, active, focused, surfaces
        case selectedSurfaceId = "selected_surface_id"
        case surfaceCount = "surface_count"
    }
}

struct CmuxWorkspace: Codable, Identifiable, Hashable {
    let id: String
    let ref: String
    let index: Int
    let title: String
    let description: String?
    let active: Bool
    let selected: Bool
    let pinned: Bool?
    let panes: [CmuxPane]

    var allSurfaces: [CmuxSurface] {
        panes.flatMap { $0.surfaces }
    }

    var primarySurface: CmuxSurface? {
        allSurfaces.first(where: { $0.focused || $0.active })
            ?? allSurfaces.first(where: { $0.selected })
            ?? allSurfaces.first
    }
}

struct CmuxWindow: Codable, Identifiable, Hashable {
    let id: String
    let ref: String
    let index: Int
    let active: Bool
    let current: Bool
    let selectedWorkspaceId: String?
    let workspaceCount: Int
    let workspaces: [CmuxWorkspace]

    enum CodingKeys: String, CodingKey {
        case id, ref, index, active, current, workspaces
        case selectedWorkspaceId = "selected_workspace_id"
        case workspaceCount = "workspace_count"
    }
}

struct CmuxTree: Codable, Equatable {
    let active: CmuxActiveTarget?
    let windows: [CmuxWindow]

    var allWorkspaces: [CmuxWorkspace] {
        windows.flatMap { $0.workspaces }
    }
}

struct CmuxNotification: Codable, Identifiable, Equatable {
    let id: String?
    let title: String?
    let subtitle: String?
    let body: String?
    let workspaceId: String?
    let surfaceId: String?
    let read: Bool?

    enum CodingKeys: String, CodingKey {
        case id, title, subtitle, body, read
        case workspaceId = "workspace_id"
        case surfaceId = "surface_id"
    }
}

// MARK: - Bridge WebSocket Envelopes

struct ServerEnvelope: Decodable {
    let type: String
    let bridgeVersion: String?
    let cmuxVersion: String?
    let hostName: String?
    let data: CmuxTree?
    let notifications: [CmuxNotification]?
    let workspaceId: String?
    let surfaceId: String?
    let content: String?
    let lineCount: Int?
    let hash: String?
    let updatedAt: Double?
    let requestId: String?
    let ok: Bool?
    let error: String?
    let message: String?
}
