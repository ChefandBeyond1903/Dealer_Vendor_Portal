"use client";

import { useActionState } from "react";
import { importProducts, type ImportState } from "@/app/products";

export function ImportForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importProducts, {});
  return (
    <form action={action} className="space-y-3">
      <input type="file" name="file" required accept=".csv,text/csv" aria-label="CSV file" className="block w-full text-sm" />
      <button disabled={pending} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
        {pending ? "Importing…" : "Import"}
      </button>
      {state.done && <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-800">{state.done}</p>}
      {state.errors && (
        <div role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
          <p className="font-medium">Nothing was imported.</p>
          <ul>
            {state.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
