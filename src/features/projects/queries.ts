
export const projectKeys = {
  // Key for the list of all projects within a workspace
  all: (workspaceId: string) => ["projects", { workspaceId }] as const,
  // Key for a single project by its ID
  id: (id: string) => ["projects", "id", { id }] as const,
  // Key for a single project's analytics
  analytics: (id: string) => ["projects", "analytics", { id }] as const,
};