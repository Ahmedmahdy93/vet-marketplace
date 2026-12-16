import { DomainError } from '@vet/contracts';
import { isLanguage, type Language } from '@vet/i18n';
import { deliveredAtOf, hasInvoice, type Names, namesIn } from '../domain/invoice.js';
import type { Order, OrderLine, OrderTotals } from '../domain/order.js';
import type {
  LanguageOrder,
  OrdersRepository,
  PackUnitSource,
  RegionNameSource,
  SettingsSource,
} from './ports.js';

/** An order's invoice with every name it prints in each of the invoice's languages. */
export interface InvoiceView {
  readonly order: Order;
  /** By position, with the product names the order froze. */
  readonly lines: readonly OrderLine[];
  readonly totals: OrderTotals;
  /** The date of the invoice. */
  readonly deliveredAt: Date;
  /** The languages every name is given in, the default first. */
  readonly languages: readonly Language[];
  /** The names of the governorates on the invoice (the store's address and the delivery's), by code. */
  readonly regionNames: ReadonlyMap<string, Names>;
  /** The names of the pack units on the lines, by code. */
  readonly packUnitNames: ReadonlyMap<string, Names>;
  /** How many days after the delivery a defective or expired pack may still be claimed. */
  readonly claimWindowDays: number;
}

/**
 * Reading an order's invoice (`domain/invoice.ts`) from each side: the buyer organization, the
 * store's team and staff read the same document; another organization's or store's order answers
 * 404, and an order not delivered (yet, or ever) 409 `orders.invoice_not_available`.
 */
export class OrderInvoices {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly languages: LanguageOrder,
    private readonly regions: RegionNameSource,
    private readonly packUnits: PackUnitSource,
    private readonly settings: SettingsSource,
  ) {}

  async forOrganization(organizationId: string, orderId: string): Promise<InvoiceView> {
    const order = await this.orders.find(orderId);
    if (order?.organizationId !== organizationId) throw new DomainError('common.not_found');
    return this.view(order);
  }

  async forSeller(sellerId: string, orderId: string): Promise<InvoiceView> {
    const order = await this.orders.find(orderId);
    if (order?.sellerId !== sellerId) throw new DomainError('common.not_found');
    return this.view(order);
  }

  async forStaff(orderId: string): Promise<InvoiceView> {
    const order = await this.orders.find(orderId);
    if (order === undefined) throw new DomainError('common.not_found');
    return this.view(order);
  }

  private async view(order: Order): Promise<InvoiceView> {
    if (!hasInvoice(order.status)) {
      throw new DomainError('orders.invoice_not_available', { status: order.status });
    }
    const deliveredAt = deliveredAtOf(await this.orders.statusChangesOf(order.id));
    if (deliveredAt === undefined) {
      throw new Error(`Order ${order.id} is ${order.status} with no delivery in its history`);
    }
    const lines = (await this.orders.linesOf([order.id])).get(order.id) ?? [];
    const totals = (await this.orders.totalsOf([order.id])).get(order.id);
    if (totals === undefined) throw new Error(`Order ${order.id} has no totals row`);
    const languages = (await this.languages.active())
      .map((language) => language.code)
      .filter(isLanguage);
    const { claimWindowDays } = await this.settings.current();
    return {
      order,
      lines,
      totals,
      deliveredAt,
      languages,
      regionNames: await this.regionNames(
        [order.shipTo.regionCode, order.sellerAddress?.regionCode].filter(
          (code): code is string => code !== undefined,
        ),
        languages,
      ),
      packUnitNames: await this.packUnitNames(lines, languages),
      claimWindowDays,
    };
  }

  private async regionNames(
    codes: readonly string[],
    languages: readonly Language[],
  ): Promise<ReadonlyMap<string, Names>> {
    const byCode = new Map<string, Record<string, string>>(codes.map((code) => [code, {}]));
    for (const language of languages) {
      for (const region of await this.regions.list(language)) {
        const names = byCode.get(region.code);
        if (names !== undefined) names[language] = region.name;
      }
    }
    return byCode;
  }

  private async packUnitNames(
    lines: readonly OrderLine[],
    languages: readonly Language[],
  ): Promise<ReadonlyMap<string, Names>> {
    const codes = new Set(
      lines.map((line) => line.packUnit).filter((code): code is string => code !== null),
    );
    if (codes.size === 0) return new Map();
    const units = await this.packUnits.list('pack_unit', { includeDeleted: true });
    const names = new Map<string, Names>();
    for (const unit of units) {
      if (unit.code !== null && codes.has(unit.code)) {
        names.set(unit.code, namesIn(unit.translations, languages));
      }
    }
    return names;
  }
}
