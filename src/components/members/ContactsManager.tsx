"use client";

import { useState } from "react";
import { UserPlus, Trash2 } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

type Contact = {
  id: string;
  organizationId: string;
  name: string;
  email: string | null;
  phone: string | null;
  createdAt: Date;
};

export function ContactsManager({
  organizationId,
  initialContacts,
}: {
  organizationId: string;
  initialContacts: Contact[];
}) {
  const confirm = useConfirm();
  const utils = trpc.useUtils();
  const { data: contacts } = trpc.contact.list.useQuery(
    { organizationId },
    { initialData: initialContacts },
  );

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  function refresh() {
    utils.contact.list.invalidate({ organizationId });
  }

  const createContact = trpc.contact.create.useMutation({
    onSuccess: () => {
      setName("");
      setEmail("");
      setPhone("");
      refresh();
    },
  });
  const updateContact = trpc.contact.update.useMutation({ onSuccess: refresh });
  const deleteContact = trpc.contact.delete.useMutation({ onSuccess: refresh });

  return (
    <div>
      <h2 className="mb-1 text-sm font-semibold text-ink">
        External contacts
      </h2>
      <p className="mb-3 text-sm text-ink-muted">
        People who can be assigned cards without a Kelbara account — subcontractors, clients,
        vendors.
      </p>

      <div className="rounded-lg border border-line bg-surface p-4">
        <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink">
          <UserPlus className="h-4 w-4" />
          Add a contact
        </h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createContact.mutate({
              organizationId,
              name,
              email: email.trim() || null,
              phone: phone.trim() || null,
            });
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            required
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="max-w-[180px]"
          />
          <Input
            type="email"
            placeholder="Email (optional)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="max-w-[200px]"
          />
          <Input
            placeholder="Phone (optional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="max-w-[160px]"
          />
          <Button type="submit" className="w-auto" disabled={createContact.isPending}>
            {createContact.isPending ? "Adding..." : "Add"}
          </Button>
        </form>
        {createContact.error && (
          <p className="mt-2 text-sm text-danger">
            {createContact.error.message}
          </p>
        )}
      </div>

      {contacts && contacts.length > 0 && (
        <div className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
          {contacts.map((c) => (
            <div key={c.id} className="flex items-center gap-2 px-4 py-2.5">
              <input
                defaultValue={c.name}
                onBlur={(e) => {
                  const value = e.target.value.trim();
                  if (value && value !== c.name) {
                    updateContact.mutate({ contactId: c.id, name: value });
                  }
                }}
                className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium text-ink hover:border-line focus:border-line focus:bg-white focus:outline-none dark:focus:bg-[#0B1F2E]"
              />
              <input
                defaultValue={c.email ?? ""}
                placeholder="email"
                onBlur={(e) => {
                  const value = e.target.value.trim();
                  if (value !== (c.email ?? "")) {
                    updateContact.mutate({ contactId: c.id, email: value || null });
                  }
                }}
                className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm text-ink-muted hover:border-line focus:border-line focus:bg-white focus:outline-none dark:focus:bg-[#0B1F2E]"
              />
              <input
                defaultValue={c.phone ?? ""}
                placeholder="phone"
                onBlur={(e) => {
                  const value = e.target.value.trim();
                  if (value !== (c.phone ?? "")) {
                    updateContact.mutate({ contactId: c.id, phone: value || null });
                  }
                }}
                className="w-32 shrink-0 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm text-ink-muted hover:border-line focus:border-line focus:bg-white focus:outline-none dark:focus:bg-[#0B1F2E]"
              />
              <button
                onClick={async () => {
                  if (await confirm({ title: `Remove ${c.name}?`, confirmLabel: "Remove" })) {
                    deleteContact.mutate({ contactId: c.id });
                  }
                }}
                className="shrink-0 rounded p-1.5 text-ink-muted hover:bg-subtle hover:text-danger"
                aria-label="Remove contact"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
