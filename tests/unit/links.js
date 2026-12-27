import { symlink } from "node:fs/promises";

/**
 * Links to a file. Windows allows that only with a special right, and without
 * it the test is skipped, not passed.
 *
 * @returns {Promise<boolean>} whether the link is there
 */
export async function linkFile(t, target, path) {
  try {
    await symlink(target, path);
    return true;
  } catch (error) {
    if (process.platform !== "win32" || error.code !== "EPERM") throw error;
    t.skip("Windows does not allow links to files here");
    return false;
  }
}

/** Links to a folder. As a junction, Windows always allows it. */
export const linkFolder = (target, path) => symlink(target, path, "junction");
