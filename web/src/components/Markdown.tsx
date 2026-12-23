import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Pre, Table } from "./Scroller";

// `node` je čvor iz markdown-a koji react-markdown dodaje; ne sme da stigne do DOM-a.
const COMPONENTS: Components = {
  pre: ({ node: _, ...props }) => <Pre {...props} />,
  table: ({ node: _, ...props }) => <Table {...props} />,
};

// Poseban fajl, ne common.tsx: react-markdown + remark-gfm su najteži deo bundle-a, a trebaju samo
// stranici poglavlja. Tako idu u njen lazy deo, ne u početni bundle (vodič, pogl. 28).
export function Markdown({ text }: { text: string }) {
  // react-markdown ne izvršava HTML iz sadržaja, pa je bezbedno i za tuđe pakete (dodatak P3).
  return (
    <div className="prose">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>{text}</ReactMarkdown>
    </div>
  );
}
