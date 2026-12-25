/*
 * A warehouse trades like a store: its documents carry its own address, phone
 * and email, falling back to the company's where the warehouse has none.
 */
type Contact = { name: string; address: string; city: string; state: string; zip: string; phone: string; email: string };

export function storeDetails<C extends Omit<Contact, "email"> & { email?: string }>(company: C, warehouse: Contact): C {
  return {
    ...company,
    name: `${company.name} - ${warehouse.name}`,
    // An address is used whole, never half one and half the other.
    ...(warehouse.address
      ? { address: warehouse.address, city: warehouse.city, state: warehouse.state, zip: warehouse.zip }
      : {}),
    phone: warehouse.phone || company.phone,
    ...(warehouse.email ? { email: warehouse.email } : {}),
  };
}

export const storeSelect = { name: true, address: true, city: true, state: true, zip: true, phone: true, email: true } as const;
