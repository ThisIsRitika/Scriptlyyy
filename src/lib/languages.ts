// Single source of truth for compiler ids and which languages need Pro.
// Imported by both Next.js and Convex, so keep this file free of imports.

export const COMPILERS: Record<string, string> = {
  javascript: "nodejs-24",
  typescript: "typescript-deno",
  python: "python-3.14",
  java: "openjdk-25",
  go: "go-1.26",
  rust: "rust-1.93",
  cpp: "g++-15",
  csharp: "dotnet-csharp-10",
  ruby: "ruby-4.0",
  swift: "swift-6.4",
};

export const PRO_LANGUAGES = ["rust", "csharp", "swift"];

export const isProLanguage = (language: string) => PRO_LANGUAGES.includes(language);
