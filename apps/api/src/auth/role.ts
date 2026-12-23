import type { Role } from "@prisma/client";
import { adminEmails, type Env } from "../env.js";

/**
 * ADMIN_EMAILS is the only source of admin access. The role stored on the user
 * row is a copy made at sign-in, so never authorize from it: it stays ADMIN
 * after someone is taken off the list, until they next sign in.
 */
export function createRoleResolver(env: Env): (email: string) => Role {
  const admins = adminEmails(env);
  return (email) => (admins.has(email.toLowerCase()) ? "ADMIN" : "USER");
}
