import { consolidateWorkspaceBatch } from "../../_lib/memory-consolidation";
import { ensureWorkspace, requireActor, runtimeEnv, withRequestedWorkspaceResponse, workspaceId } from "../../_lib/workspace";

export async function POST(request: Request) {
  return withRequestedWorkspaceResponse(request, "Workspace memory consolidation failed.", async () => {
    const actor = requireActor(request);
    await ensureWorkspace();
    const body = await request.json().catch(() => ({})) as { limit?: number };
    const result = await consolidateWorkspaceBatch(runtimeEnv().DB, workspaceId(), body.limit ?? 25);
    return Response.json({ actor, workspaceId: workspaceId(), ...result });
  });
}
