/**
 * Multi-turn instruction image edit history tree (E-017, #140).
 */
export interface EditTreeNode {
  id: string;
  parentId: string | null;
  imageId: string;
  instruction: string;
  createdAt: number;
}

export class ImageEditTree {
  private readonly nodes = new Map<string, EditTreeNode>();

  add(node: Omit<EditTreeNode, "createdAt">): EditTreeNode {
    const entry: EditTreeNode = { ...node, createdAt: Date.now() };
    this.nodes.set(entry.id, entry);
    return entry;
  }

  branchOf(nodeId: string): EditTreeNode[] {
    const chain: EditTreeNode[] = [];
    let cur = this.nodes.get(nodeId);
    let guard = 0;
    while (cur && guard++ < 64) {
      chain.unshift(cur);
      cur = cur.parentId ? this.nodes.get(cur.parentId) : undefined;
    }
    return chain;
  }

  childrenOf(parentId: string | null): EditTreeNode[] {
    return [...this.nodes.values()].filter((n) => n.parentId === parentId);
  }
}

export function buildTypographyPromptHint(
  zones: Array<{ text: string; xPct: number; yPct: number; size?: "sm" | "md" | "lg" }>,
): string {
  return zones
    .filter((z) => z.text.trim())
    .map(
      (z) =>
        `exact text "${z.text.trim()}" placed at (${Math.round(z.xPct)}%, ${Math.round(z.yPct)}%) size ${z.size ?? "md"}`,
    )
    .join("; ");
}
