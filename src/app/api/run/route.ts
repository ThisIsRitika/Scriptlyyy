import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { NextResponse } from "next/server";
import { api } from "../../../../convex/_generated/api";
import { COMPILERS, isProLanguage } from "@/lib/languages";

const API_URL = "https://api.onlinecompiler.io/api/run-code-sync/";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return fail("Please sign in to run code", 401);

  const apiKey = process.env.ONLINECOMPILER_API_KEY;
  if (!apiKey) return fail("Code runner is not configured", 500);

  const body = await request.json().catch(() => null);
  const language: unknown = body?.language;
  const code: unknown = body?.code;

  if (typeof language !== "string" || !Object.prototype.hasOwnProperty.call(COMPILERS, language)) {
    return fail("Unsupported language", 400);
  }
  if (typeof code !== "string" || !code.trim()) return fail("Please enter some code", 400);
  if (new TextEncoder().encode(code).length > 100_000) return fail("Code is over 100 KB", 413);

  try {
    if (isProLanguage(language)) {
      const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
      const user = await convex.query(api.users.getUser, { userId });
      if (!user?.isPro) return fail("Pro subscription required to use this language", 403);
    }

    const response = await fetch(API_URL, {
      method: "POST",
      headers: { Authorization: apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ compiler: COMPILERS[language], code, time_limit: 10 }),
      cache: "no-store",
    });

    if (response.status === 429) return fail("The code runner is busy. Try again shortly.", 429);

    const data = await response.json();

    if (!response.ok || typeof data.exit_code !== "number") {
      console.log("OnlineCompiler error:", response.status, data);
      return fail("Code runner request failed", 502);
    }

    // strip terminal colour codes
    const clean = (text?: string) => (text ?? "").replace(/\u001b\[[0-9;]*m/g, "").trim();
    const output = clean(data.output);
    const stderr = clean(data.error);

    if (data.exit_code === 0) return NextResponse.json({ output, error: null });

    let reason = "";
    if (data.exit_code === 124) reason = "Time limit exceeded";
    else if (!stderr) reason = `Exited with code ${data.exit_code}`;

    return NextResponse.json({
      output: "",
      error: [output, stderr, reason].filter(Boolean).join("\n"),
    });
  } catch (error) {
    console.log("Error running code:", error);
    return fail("Error running code", 502);
  }
}
