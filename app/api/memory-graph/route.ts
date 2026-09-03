import { getMemoryGraphDetails, requireActor, resolveMemoryConflict, withRequestedWorkspaceResponse } from "../_lib/workspace";

export async function GET(request: Request) {
  return withRequestedWorkspaceResponse(request, "Unable to load the Workspace memory graph.", async () => {
    requireActor(request);
    return Response.json(await getMemoryGraphDetails());
  });
}

export async function POST(request: Request) {
  return withRequestedWorkspaceResponse(request, "Unable to resolve the memory conflict.", async () => {
    const actor = requireActor(request);
    const body = await request.json() as { conflictId?: string; selectedMemoryId?: string };
    if (!body.conflictId || !body.selectedMemoryId) {
      return Response.json({ error: "Conflict and selected memory are required.", code: "memory_conflict_input_required" }, { status: 400 });
    }
    return Response.json(await resolveMemoryConflict({ conflictId: body.conflictId, selectedMemoryId: body.selectedMemoryId, actor }));
  });
}
