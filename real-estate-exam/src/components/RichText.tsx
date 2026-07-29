import type { ReactNode } from "react";

/**
 * Renders the light inline markdown the question bank uses — **bold** and
 * *italic* — without pulling in a full markdown parser. The emphasis carries
 * real meaning in this content (it marks the letters of mnemonics like
 * **M**ethod / **A**daptability), so it is worth preserving.
 */
export function RichText({ text }: { text: string }) {
  return <>{parse(text)}</>;
}

function parse(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Alternates between bold (**...**) and italic (*...*) runs.
  const pattern = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));

    if (match[1] !== undefined) {
      nodes.push(
        <strong key={key++} className="font-semibold">
          {match[1]}
        </strong>
      );
    } else if (match[2] !== undefined) {
      nodes.push(<em key={key++}>{match[2]}</em>);
    }
    last = pattern.lastIndex;
  }

  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}
