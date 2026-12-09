"use client";

import { PrismLight as Highlighter } from "react-syntax-highlighter";
import javascript from "react-syntax-highlighter/dist/esm/languages/prism/javascript";
import typescript from "react-syntax-highlighter/dist/esm/languages/prism/typescript";
import python from "react-syntax-highlighter/dist/esm/languages/prism/python";
import bash from "react-syntax-highlighter/dist/esm/languages/prism/bash";
import json from "react-syntax-highlighter/dist/esm/languages/prism/json";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";

for (const [language, grammar] of Object.entries({ javascript, typescript, python, bash, json })) {
  Highlighter.registerLanguage(language, grammar);
}
const aliases: Record<string, string> = { js: "javascript", ts: "typescript", py: "python", sh: "bash", shell: "bash" };

export default function CodeBlock({ language, code }: { language: string; code: string }) {
  return <Highlighter PreTag="div" className="app-scrollbar" language={aliases[language] ?? language} style={vscDarkPlus}>{code}</Highlighter>;
}
