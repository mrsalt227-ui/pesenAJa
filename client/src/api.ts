// PesenAja standalone — klien API REST.
// Setiap method memanggil POST /api/<namaAction> di server/ (Express/Node
// bawaan paket ini) dengan body JSON, dan melempar Error berisi pesan server
// bila gagal — sama seperti perilaku action client di versi Muse.

type ActionFn = (args?: any) => Promise<any>;

function makeAction(name: string): ActionFn {
  return async (args: any = {}) => {
    const res = await fetch(`/api/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(args ?? {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as any)?.error || `Request gagal (${res.status})`);
    }
    return data;
  };
}

export const api = {
  getState: makeAction("getState"),
  getCustomerState: makeAction("getCustomerState"),
  seedCatalog: makeAction("seedCatalog"),
  openSession: makeAction("openSession"),
  createOrder: makeAction("createOrder"),
  transitionOrder: makeAction("transitionOrder"),
  payOrder: makeAction("payOrder"),
  refundOrder: makeAction("refundOrder"),
  notifyWaiter: makeAction("notifyWaiter"),
  requestBill: makeAction("requestBill"),
  callWaiter: makeAction("callWaiter"),
  resolveServiceCall: makeAction("resolveServiceCall"),
  closeSession: makeAction("closeSession"),
  upsertProduct: makeAction("upsertProduct"),
  setProductActive: makeAction("setProductActive"),
  setProductAvailable: makeAction("setProductAvailable"),
  setLowStock: makeAction("setLowStock"),
  submitReview: makeAction("submitReview"),
  upsertCategory: makeAction("upsertCategory"),
  deleteCategory: makeAction("deleteCategory"),
  upsertTable: makeAction("upsertTable"),
  deleteTable: makeAction("deleteTable"),
  regenerateQr: makeAction("regenerateQr"),
  upsertEmployee: makeAction("upsertEmployee"),
  setEmployeeActive: makeAction("setEmployeeActive"),
  staffLogin: makeAction("staffLogin"),
  generateStaffPin: makeAction("generateStaffPin"),
  listStaffPins: makeAction("listStaffPins"),
  updateSettings: makeAction("updateSettings"),
};

// Tipe bantuan: hasil (response) dari sebuah action.
export type ApiResponse<
  T extends Record<string, ActionFn>,
  K extends keyof T,
> = Awaited<ReturnType<T[K]>>;
