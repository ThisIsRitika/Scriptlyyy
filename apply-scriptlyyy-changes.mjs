// Scriptlyyy: switch from Piston to OnlineCompiler.io.
// Run from the project root:  node apply-scriptlyyy-changes.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const NEW_FILES = {
  "src/lib/languages.ts": "// Single source of truth for compiler ids and which languages need Pro.\n// Imported by both Next.js and Convex, so keep this file free of imports.\n\nexport const COMPILERS: Record<string, string> = {\n  javascript: \"nodejs-24\",\n  typescript: \"typescript-deno\",\n  python: \"python-3.14\",\n  java: \"openjdk-25\",\n  go: \"go-1.26\",\n  rust: \"rust-1.93\",\n  cpp: \"g++-15\",\n  csharp: \"dotnet-csharp-10\",\n  ruby: \"ruby-4.0\",\n  swift: \"swift-6.4\",\n};\n\nexport const PRO_LANGUAGES = [\"rust\", \"csharp\", \"swift\"];\n\nexport const isProLanguage = (language: string) => PRO_LANGUAGES.includes(language);\n",
  "src/app/api/run/route.ts": "import { auth } from \"@clerk/nextjs/server\";\nimport { ConvexHttpClient } from \"convex/browser\";\nimport { NextResponse } from \"next/server\";\nimport { api } from \"../../../../convex/_generated/api\";\nimport { COMPILERS, isProLanguage } from \"@/lib/languages\";\n\nconst API_URL = \"https://api.onlinecompiler.io/api/run-code-sync/\";\n\nconst fail = (error: string, status: number) => NextResponse.json({ error }, { status });\n\nexport async function POST(request: Request) {\n  const { userId } = await auth();\n  if (!userId) return fail(\"Please sign in to run code\", 401);\n\n  const apiKey = process.env.ONLINECOMPILER_API_KEY;\n  if (!apiKey) return fail(\"Code runner is not configured\", 500);\n\n  const body = await request.json().catch(() => null);\n  const language: unknown = body?.language;\n  const code: unknown = body?.code;\n\n  if (typeof language !== \"string\" || !Object.prototype.hasOwnProperty.call(COMPILERS, language)) {\n    return fail(\"Unsupported language\", 400);\n  }\n  if (typeof code !== \"string\" || !code.trim()) return fail(\"Please enter some code\", 400);\n  if (new TextEncoder().encode(code).length > 100_000) return fail(\"Code is over 100 KB\", 413);\n\n  try {\n    if (isProLanguage(language)) {\n      const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);\n      const user = await convex.query(api.users.getUser, { userId });\n      if (!user?.isPro) return fail(\"Pro subscription required to use this language\", 403);\n    }\n\n    const response = await fetch(API_URL, {\n      method: \"POST\",\n      headers: { Authorization: apiKey, \"Content-Type\": \"application/json\" },\n      body: JSON.stringify({ compiler: COMPILERS[language], code, time_limit: 10 }),\n      cache: \"no-store\",\n    });\n\n    if (response.status === 429) return fail(\"The code runner is busy. Try again shortly.\", 429);\n\n    const data = await response.json();\n\n    if (!response.ok || typeof data.exit_code !== \"number\") {\n      console.log(\"OnlineCompiler error:\", response.status, data);\n      return fail(\"Code runner request failed\", 502);\n    }\n\n    // strip terminal colour codes\n    const clean = (text?: string) => (text ?? \"\").replace(/\\u001b\\[[0-9;]*m/g, \"\").trim();\n    const output = clean(data.output);\n    const stderr = clean(data.error);\n\n    if (data.exit_code === 0) return NextResponse.json({ output, error: null });\n\n    let reason = \"\";\n    if (data.exit_code === 124) reason = \"Time limit exceeded\";\n    else if (!stderr) reason = `Exited with code ${data.exit_code}`;\n\n    return NextResponse.json({\n      output: \"\",\n      error: [output, stderr, reason].filter(Boolean).join(\"\\n\"),\n    });\n  } catch (error) {\n    console.log(\"Error running code:\", error);\n    return fail(\"Error running code\", 502);\n  }\n}\n",
  "src/store/useCodeEditorStore.ts": "//src\\store\\useCodeEditorStore.ts\nimport { CodeEditorState } from \"@/types/index\";\nimport { create } from \"zustand\";\nimport { Monaco } from \"@monaco-editor/react\";\n\nconst getInitialState = () => {\n  // on the server, return default values\n  if (typeof window === \"undefined\") {\n    return { language: \"javascript\", fontSize: 16, theme: \"vs-dark\" };\n  }\n\n  // on the client, read from localStorage\n  const savedLanguage = localStorage.getItem(\"editor-language\") || \"javascript\";\n  const savedTheme = localStorage.getItem(\"editor-theme\") || \"vs-dark\";\n  const savedFontSize = localStorage.getItem(\"editor-font-size\") || 16;\n\n  return { language: savedLanguage, theme: savedTheme, fontSize: Number(savedFontSize) };\n};\n\nexport const useCodeEditorStore = create<CodeEditorState>((set, get) => {\n  const initialState = getInitialState();\n  return {\n    ...initialState,\n    output: \"\",\n    isRunning: false,\n    error: null,\n    editor: null,\n    executionResult: null,\n\n    getCode: () => get().editor?.getValue() || \"\",\n\n    setEditor: (editor: Monaco) => {\n      const savedCode = localStorage.getItem(`editor-code-${get().language}`);\n      if (savedCode) editor.setValue(savedCode);\n      set({ editor });\n    },\n\n    setTheme: (theme: string) => {\n      localStorage.setItem(\"editor-theme\", theme);\n      set({ theme });\n    },\n\n    setFontSize: (fontSize: number) => {\n      localStorage.setItem(\"editor-font-size\", fontSize.toString());\n      set({ fontSize });\n    },\n\n    setLanguage: (language: string) => {\n      // save current language code before switching\n      const currentCode = get().editor?.getValue();\n      if (currentCode) {\n        localStorage.setItem(`editor-code-${get().language}`, currentCode);\n      }\n\n      localStorage.setItem(\"editor-language\", language);\n      set({ language, output: \"\", error: null });\n    },\n\n    runCode: async () => {\n      const { language, getCode } = get();\n      const code = getCode();\n\n      // clear the last result so a failed run never re-saves it\n      set({ executionResult: null });\n\n      if (!code) {\n        set({ error: \"Please enter some code\" });\n        return;\n      }\n\n      set({ isRunning: true, error: null, output: \"\" });\n\n      try {\n        const response = await fetch(\"/api/run\", {\n          method: \"POST\",\n          headers: { \"Content-Type\": \"application/json\" },\n          body: JSON.stringify({ language, code }),\n        });\n\n        const data = await response.json();\n\n        // request refused or runner unavailable: show it, but don't save it to history\n        if (!response.ok) {\n          set({ error: data.error || \"Error running code\" });\n          return;\n        }\n\n        const output: string = data.output;\n        const error: string | null = data.error;\n\n        set({ output, error, executionResult: { code, output, error } });\n      } catch (error) {\n        console.log(\"Error running code:\", error);\n        set({ error: \"Error running code\" });\n      } finally {\n        set({ isRunning: false });\n      }\n    },\n  };\n});\n\nexport const getExecutionResult = () => useCodeEditorStore.getState().executionResult;\n"
};

const langImport = 'import { isProLanguage } from "@/lib/languages";';
const convexImport = 'import { isProLanguage } from "../src/lib/languages";';

const EDITS = {
  "convex/users.ts": [
    ['import { mutation, query } from "./_generated/server";', 'import { internalMutation, mutation, query } from "./_generated/server";'],
    ["export const upgradeToPro = mutation({", "export const upgradeToPro = internalMutation({"],
  ],
  "convex/http.ts": [["ctx.runMutation(api.users.upgradeToPro,", "ctx.runMutation(internal.users.upgradeToPro,"]],
  "convex/codeExecutions.ts": [
    ['import { paginationOptsValidator } from "convex/server";', 'import { paginationOptsValidator } from "convex/server";\n' + convexImport],
    ['!user?.isPro && args.language !== "javascript"', "!user?.isPro && isProLanguage(args.language)"],
  ],
  "src/app/(root)/_components/LanguageSelector.tsx": [
    ['import useMounted from "@/hooks/useMounted";', 'import useMounted from "@/hooks/useMounted";\n' + langImport],
    ['!hasAccess && langId !== "javascript"', "!hasAccess && isProLanguage(langId)"],
    ['!hasAccess && language !== "javascript"', "!hasAccess && isProLanguage(language)"],
    ['!hasAccess && lang.id !== "javascript"', "!hasAccess && isProLanguage(lang.id)"],
  ],
  "src/app/pricing/page.tsx": [["full potential of CodeCraft", "full potential of Scriptlyyy"]],
  "src/app/pricing/_constants/index.ts": [['"Multi-language support"', '"Rust, C# and Swift support"']],
  "package.json": [['"name": "codeeditor"', '"name": "scriptlyyy"']],
};

if (!existsSync("package.json")) {
  console.error("Run this from the project root (no package.json here).");
  process.exit(1);
}

const results = { ...NEW_FILES };
const problems = [];

for (const [path, edits] of Object.entries(EDITS)) {
  if (!existsSync(path)) {
    problems.push(`${path}: file not found`);
    continue;
  }
  const raw = readFileSync(path, "utf8");
  const crlf = raw.includes("\r\n");
  let text = raw.replaceAll("\r\n", "\n");
  for (const [from, to] of edits) {
    if (text.includes(to)) continue; // already applied
    if (!text.includes(from)) problems.push(`${path}: could not find  ${from}`);
    text = text.replace(from, () => to);
  }
  results[path] = crlf ? text.replaceAll("\n", "\r\n") : text;
}

if (problems.length) {
  console.error("Nothing was changed:\n" + problems.join("\n"));
  process.exit(1);
}

for (const [path, content] of Object.entries(results)) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  console.log("updated", path);
}