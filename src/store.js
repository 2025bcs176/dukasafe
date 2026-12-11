import fs from "node:fs/promises";
import path from "node:path";

const DEFAULT_SEED = [
  {
    id: "seed-1",
    clientTxId: "seed-1",
    item: "Tororo Cement 50kg",
    quantity: 4,
    unitPrice: 32500,
    total: 130000,
    paymentMethod: "MTN MoMo",
    attendant: "Sarah K.",
    priceOverride: false,
    efrisReady: false,
    language: "Luganda",
    date: new Date(Date.now() - 3600 * 1000 * 3).toISOString()
  },
  {
    id: "seed-2",
    clientTxId: "seed-2",
    item: "Heavy Duty Padlock",
    quantity: 2,
    unitPrice: 15000,
    total: 30000,
    paymentMethod: "Cash",
    attendant: "Sarah K.",
    priceOverride: true,
    efrisReady: false,
    language: "English",
    date: new Date(Date.now() - 3600 * 1000 * 1).toISOString()
  }
];

export class LedgerStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.writeQueue = Promise.resolve();
  }

  async ensureInitialized() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      await fs.access(this.filePath);
    } catch {
      await this.#writeAtomic(DEFAULT_SEED);
    }
  }

  async #writeAtomic(records) {
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(records, null, 2), "utf8");
    await fs.rename(tmpPath, this.filePath);
  }

  async listSales() {
    await this.ensureInitialized();
    const raw = await fs.readFile(this.filePath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  }

  async addSale(record) {
    // Serialize writes to prevent concurrent race conditions
    const result = this.writeQueue.then(async () => {
      const sales = await this.listSales();
      if (record.clientTxId) {
        const existing = sales.find((s) => s.clientTxId === record.clientTxId);
        if (existing) {
          return { sale: existing, duplicate: true };
        }
      }
      sales.unshift(record);
      await this.#writeAtomic(sales);
      return { sale: record, duplicate: false };
    });
    this.writeQueue = result.catch(() => {});
    return result;
  }
}
