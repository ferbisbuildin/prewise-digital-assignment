// Mock authentication: the acting user is identified by the `x-user-id` header and looked up server-side,
// so the role always comes from the database, never from the client.
import { AppError } from "./errors";
import { repo, type User } from "./repo";

export async function requireUser(req: Request): Promise<User> {
  const id = req.headers.get("x-user-id");
  if (!id) throw new AppError(401, "UNAUTHENTICATED", "Missing x-user-id header.");
  const user = await repo.getUser(id);
  if (!user) throw new AppError(401, "UNAUTHENTICATED", `Unknown user '${id}'.`);
  return user;
}
