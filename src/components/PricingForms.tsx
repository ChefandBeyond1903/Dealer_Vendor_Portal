"use client";

import { useActionState } from "react";
import { deleteGroup, saveDealerPricing, saveGroup, type PricingState } from "@/app/pricing";
import { formatPercent } from "@/lib/pricing";
import { DEFAULT_TERMS_DAYS, TERMS_DAYS, termsLabel } from "@/lib/terms";

const input = "mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";
const primary = "rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50";

function Message({ state }: { state: PricingState }) {
  if (state.error) return <p role="alert" className="w-full text-sm text-red-700">{state.error}</p>;
  return state.done ? <p className="w-full text-sm text-green-700">{state.done}</p> : null;
}

type Group = { id: string; name: string; discountBps: number };

export function GroupForm({ group }: { group?: Group }) {
  const [state, action, pending] = useActionState<PricingState, FormData>(saveGroup, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      {group && <input type="hidden" name="id" value={group.id} />}
      <label className="min-w-40 flex-1 text-sm">
        Group name
        <input name="name" required defaultValue={group?.name} className={input} />
      </label>
      <label className="w-32 text-sm">
        % off list
        <input name="discount" required inputMode="decimal" defaultValue={group && group.discountBps / 100} className={input} />
      </label>
      <button disabled={pending} className={primary}>
        {group ? "Save" : "Add group"}
      </button>
      <Message state={state} />
    </form>
  );
}

export function DeleteGroupButton({ id, name }: { id: string; name: string }) {
  return (
    <form
      action={deleteGroup}
      onSubmit={(e) => {
        if (!confirm(`Delete ${name}? Its dealers lose this group discount.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="groupId" value={id} />
      <button className="text-sm text-red-600 underline">Delete group</button>
    </form>
  );
}

export function DealerPricingForm({
  connectionId,
  groupId,
  discountBps,
  termsDays,
  groups,
}: {
  connectionId: string;
  groupId: string | null;
  discountBps: number | null;
  termsDays: number | null;
  groups: Group[];
}) {
  const [state, action, pending] = useActionState<PricingState, FormData>(saveDealerPricing, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="connectionId" value={connectionId} />
      {/* Remounts when the saved values change, so the fields show the new ones. */}
      <div key={`${groupId}/${discountBps}/${termsDays}`} className="contents">
        <label className="min-w-40 flex-1 text-sm">
          Buying group
          <select name="groupId" defaultValue={groupId ?? ""} className={input}>
            <option value="">No group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({formatPercent(g.discountBps)})
              </option>
            ))}
          </select>
        </label>
        <label className="w-40 text-sm">
          Own % off list
          <input name="discount" inputMode="decimal" placeholder="Use group" defaultValue={discountBps == null ? "" : discountBps / 100} className={input} />
        </label>
        <label className="w-40 text-sm">
          Payment terms
          <select name="terms" defaultValue={termsDays ?? DEFAULT_TERMS_DAYS} className={input}>
            {TERMS_DAYS.map((d) => (
              <option key={d} value={d}>
                {termsLabel(d)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button disabled={pending} className={primary}>
        Save
      </button>
      <Message state={state} />
    </form>
  );
}
