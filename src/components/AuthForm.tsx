"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, signup, type FormState } from "@/app/actions";

const input = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const isSignup = mode === "signup";
  const [state, action, pending] = useActionState<FormState, FormData>(isSignup ? signup : login, {});
  const v = state.values ?? {};

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center p-4">
      <h1 className="mb-4 text-xl font-semibold">
        {isSignup ? "Create your company account" : "Sign in"}
      </h1>
      <form action={action} className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4">
        {state.error && (
          <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
            {state.error}
          </p>
        )}
        {isSignup && (
          <>
            <label className="block text-sm">
              Your name
              <input name="name" required defaultValue={v.name} autoComplete="name" className={input} />
            </label>
            <label className="block text-sm">
              Company name
              <input name="companyName" required defaultValue={v.companyName} autoComplete="organization" className={input} />
            </label>
            <fieldset className="flex gap-4 text-sm">
              <legend className="mb-1">Your company is a</legend>
              {(["DEALER", "VENDOR"] as const).map((t) => (
                <label key={t} className="flex items-center gap-1.5">
                  <input type="radio" name="companyType" value={t} required defaultChecked={v.companyType === t} />
                  {t === "DEALER" ? "Dealer" : "Vendor"}
                </label>
              ))}
            </fieldset>
          </>
        )}
        <label className="block text-sm">
          Email
          <input name="email" type="email" required defaultValue={v.email} autoComplete={isSignup ? "email" : "username"} className={input} />
        </label>
        <label className="block text-sm">
          Password
          <input
            name="password"
            type="password"
            required
            minLength={isSignup ? 10 : undefined}
            autoComplete={isSignup ? "new-password" : "current-password"}
            className={input}
          />
        </label>
        <button disabled={pending} className="w-full rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {pending ? "Please wait…" : isSignup ? "Sign up" : "Sign in"}
        </button>
      </form>
      <p className="mt-3 text-center text-sm text-zinc-500">
        {isSignup ? "Already registered? " : "New here? "}
        <Link href={isSignup ? "/login" : "/signup"} className="text-indigo-600 underline">
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </main>
  );
}
