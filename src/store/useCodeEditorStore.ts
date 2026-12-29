//src\store\useCodeEditorStore.ts
import { CodeEditorState } from "@/types/index";
import { create } from "zustand";
import { Monaco } from "@monaco-editor/react";

const getInitialState = () => {
  // on the server, return default values
  if (typeof window === "undefined") {
    return { language: "javascript", fontSize: 16, theme: "vs-dark" };
  }

  // on the client, read from localStorage
  const savedLanguage = localStorage.getItem("editor-language") || "javascript";
  const savedTheme = localStorage.getItem("editor-theme") || "vs-dark";
  const savedFontSize = localStorage.getItem("editor-font-size") || 16;

  return { language: savedLanguage, theme: savedTheme, fontSize: Number(savedFontSize) };
};

export const useCodeEditorStore = create<CodeEditorState>((set, get) => {
  const initialState = getInitialState();
  return {
    ...initialState,
    output: "",
    isRunning: false,
    error: null,
    editor: null,
    executionResult: null,

    getCode: () => get().editor?.getValue() || "",

    setEditor: (editor: Monaco) => {
      const savedCode = localStorage.getItem(`editor-code-${get().language}`);
      if (savedCode) editor.setValue(savedCode);
      set({ editor });
    },

    setTheme: (theme: string) => {
      localStorage.setItem("editor-theme", theme);
      set({ theme });
    },

    setFontSize: (fontSize: number) => {
      localStorage.setItem("editor-font-size", fontSize.toString());
      set({ fontSize });
    },

    setLanguage: (language: string) => {
      // save current language code before switching
      const currentCode = get().editor?.getValue();
      if (currentCode) {
        localStorage.setItem(`editor-code-${get().language}`, currentCode);
      }

      localStorage.setItem("editor-language", language);
      set({ language, output: "", error: null });
    },

    runCode: async () => {
      const { language, getCode } = get();
      const code = getCode();

      // clear the last result so a failed run never re-saves it
      set({ executionResult: null });

      if (!code) {
        set({ error: "Please enter some code" });
        return;
      }

      set({ isRunning: true, error: null, output: "" });

      try {
        const response = await fetch("/api/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language, code }),
        });

        const data = await response.json();

        // request refused or runner unavailable: show it, but don't save it to history
        if (!response.ok) {
          set({ error: data.error || "Error running code" });
          return;
        }

        const output: string = data.output;
        const error: string | null = data.error;

        set({ output, error, executionResult: { code, output, error } });
      } catch (error) {
        console.log("Error running code:", error);
        set({ error: "Error running code" });
      } finally {
        set({ isRunning: false });
      }
    },
  };
});

export const getExecutionResult = () => useCodeEditorStore.getState().executionResult;
