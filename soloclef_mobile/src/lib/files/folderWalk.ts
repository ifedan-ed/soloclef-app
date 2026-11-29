// Every file under a picked folder, with its path inside it (plan §2.2
// "Drag and drop a folder, structure kept"), read down to FOLDER_MAX_DEPTH
// levels and up to FOLDER_MAX_FILES files. Platform-neutral: the pickers
// (pickFolder.ts, pickFolder.web.ts) feed it their listings; tests feed it
// theirs.
import { makePicked, type PickedFile } from "./picked";

/** A folder is read at most 8 levels deep (the server reads Nextcloud folders the same depth). docs/limits.md, "Uploads and images". */
export const FOLDER_MAX_DEPTH = 8;

/** At most 500 files from one folder (the server links at most 500 sources at once). docs/limits.md, "Uploads and images". */
export const FOLDER_MAX_FILES = 500;

export type PickedFolder = {
  name: string;
  files: PickedFile[];
  /** Files left out: deeper than FOLDER_MAX_DEPTH or past FOLDER_MAX_FILES. */
  skipped: number;
};

/** What a folder listing gives: a file, or a folder that lists its own. */
export type Entry =
  | { kind: "file"; name: string; size: number; uri: string; mimeType?: string | null }
  | { kind: "dir"; name: string; list: () => Promise<Entry[]> | Entry[] };

export async function walkFolder(
  root: { name: string; list: () => Promise<Entry[]> | Entry[] },
  limits = { depth: FOLDER_MAX_DEPTH, files: FOLDER_MAX_FILES },
): Promise<PickedFolder> {
  const files: PickedFile[] = [];
  let skipped = 0;
  async function walk(dir: { list: () => Promise<Entry[]> | Entry[] }, prefix: string, depth: number) {
    const entries = [...(await dir.list())].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "dir" ? -1 : 1));
    for (const entry of entries) {
      if (entry.kind === "dir") {
        if (depth + 1 >= limits.depth) {
          skipped += 1;
          continue;
        }
        await walk(entry, `${prefix}${entry.name}/`, depth + 1);
      } else {
        if (entry.name.startsWith(".")) continue;
        if (files.length >= limits.files) {
          skipped += 1;
          continue;
        }
        files.push(makePicked({ name: entry.name, size: entry.size, mimeType: entry.mimeType, uri: entry.uri, relativePath: `${prefix}${entry.name}` }));
      }
    }
  }
  await walk(root, "", 0);
  return { name: root.name, files, skipped };
}

/** The web's folder tree, flattened for a list: folders first, then files, each with its depth. */
export function folderOutline(files: readonly { relativePath?: string; name: string; size: number }[]): { key: string; name: string; isFolder: boolean; depth: number; size?: number }[] {
  type Node = { name: string; isFolder: boolean; size?: number; children: Map<string, Node> };
  const root: Node = { name: "", isFolder: true, children: new Map() };
  for (const file of files) {
    const parts = (file.relativePath || file.name).split("/");
    let node = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      let child = node.children.get(parts[i]);
      if (!child) {
        child = { name: parts[i], isFolder: true, children: new Map() };
        node.children.set(parts[i], child);
      }
      node = child;
    }
    node.children.set(`file:${parts[parts.length - 1]}:${file.size}`, { name: parts[parts.length - 1], isFolder: false, size: file.size, children: new Map() });
  }
  const out: { key: string; name: string; isFolder: boolean; depth: number; size?: number }[] = [];
  function flatten(node: Node, depth: number, path: string) {
    const children = [...node.children.values()].sort((a, b) => (a.isFolder !== b.isFolder ? (a.isFolder ? -1 : 1) : a.name.localeCompare(b.name)));
    for (const child of children) {
      const key = `${path}/${child.name}`;
      out.push({ key, name: child.name, isFolder: child.isFolder, depth, size: child.size });
      if (child.isFolder) flatten(child, depth + 1, key);
    }
  }
  flatten(root, 0, "");
  return out;
}
