import { describe, expect, it } from 'vitest';
import { addressFor, maskAddress, planDeliveries } from './delivery.js';
import type { Template } from './template.js';

const template: Template = {
  key: 'seller_approved',
  id: '0193a5c0-1111-7aaa-8bbb-000000000001',
  description: 'Sent when a seller is approved',
  enabled: true,
  channels: ['email', 'sms', 'whatsapp'],
  translations: [
    {
      languageCode: 'ar',
      subject: 'تمت الموافقة على {storeName}',
      body: 'مرحباً {storeName}',
      whatsapp: {
        templateName: 'seller_approved',
        languageCode: 'ar_EG',
        reviewStatus: 'approved',
        parameters: ['storeName'],
      },
    },
    {
      languageCode: 'en',
      subject: '{storeName} is approved',
      body: 'Welcome {storeName}',
      whatsapp: {
        templateName: 'seller_approved',
        languageCode: 'en_US',
        reviewStatus: 'pending',
        parameters: ['storeName'],
      },
    },
  ],
  version: 1,
  updatedAt: new Date('2026-12-14T00:00:00Z'),
};

let counter = 0;
const newId = (): string => `id-${String(++counter)}`;
const base = {
  eventId: 'event-1',
  eventType: 'sellers.SellerApproved',
  userId: 'user-1',
  template,
  languageCode: 'ar',
  values: { storeName: 'Nile' },
  newId,
};

describe('planDeliveries', () => {
  it('renders one row per channel of the template', () => {
    const rows = planDeliveries({
      ...base,
      translation: template.translations[0],
      contact: { email: 'owner@example.com', phone: '+201001234567' },
    });
    expect(rows.map((row) => [row.channel, row.status, row.subject, row.body])).toEqual([
      ['email', 'queued', 'تمت الموافقة على Nile', 'مرحباً Nile'],
      ['sms', 'queued', null, 'مرحباً Nile'],
      [
        'whatsapp',
        'queued',
        'seller_approved',
        JSON.stringify({
          templateName: 'seller_approved',
          languageCode: 'ar_EG',
          parameters: ['Nile'],
        }),
      ],
    ]);
    expect(rows.map((row) => row.recipientAddress)).toEqual([
      'owner@example.com',
      '+201001234567',
      '+201001234567',
    ]);
    for (const row of rows) {
      expect(row).toMatchObject({
        eventId: 'event-1',
        eventType: 'sellers.SellerApproved',
        userId: 'user-1',
        templateKey: 'seller_approved',
        languageCode: 'ar',
        skipReason: null,
      });
    }
    expect(new Set(rows.map((row) => row.id)).size).toBe(3);
  });

  it('skips a channel the person has no address for, and WhatsApp until Meta approves the template', () => {
    const rows = planDeliveries({
      ...base,
      languageCode: 'en',
      translation: template.translations[1],
      contact: { email: null, phone: '+201001234567' },
    });
    expect(
      rows.map((row) => [row.channel, row.status, row.skipReason, row.recipientAddress]),
    ).toEqual([
      ['email', 'skipped', 'no_address', null],
      ['sms', 'queued', null, '+201001234567'],
      ['whatsapp', 'skipped', 'whatsapp_not_approved', '+201001234567'],
    ]);
    expect(rows[1]?.body).toBe('Welcome Nile');
    expect(rows[2]?.body).toBeNull();
  });

  it('skips every channel when no translation exists, keeping the address for staff', () => {
    const rows = planDeliveries({
      ...base,
      translation: undefined,
      languageCode: 'fr',
      contact: { email: 'x@example.com', phone: null },
      channels: ['email'],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      channel: 'email',
      status: 'skipped',
      skipReason: 'no_translation',
      recipientAddress: 'x@example.com',
      languageCode: 'fr',
      subject: null,
      body: null,
    });
  });

  it('uses only the channels asked for', () => {
    const rows = planDeliveries({
      ...base,
      translation: template.translations[0],
      contact: { email: 'owner@example.com', phone: '+201001234567' },
      channels: ['sms'],
    });
    expect(rows.map((row) => row.channel)).toEqual(['sms']);
  });
});

describe('addresses', () => {
  it('sends email to the email address and the rest to the phone', () => {
    const contact = { email: 'owner@example.com', phone: '+201001234567' };
    expect(addressFor('email', contact)).toBe('owner@example.com');
    expect(addressFor('sms', contact)).toBe('+201001234567');
    expect(addressFor('whatsapp', contact)).toBe('+201001234567');
    expect(addressFor('sms', { email: 'owner@example.com', phone: null })).toBeNull();
  });

  it('masks an address for staff', () => {
    expect(maskAddress('ahmed@example.com')).toBe('a***@example.com');
    expect(maskAddress('+201001234567')).toBe('+20*******567');
    expect(maskAddress('123456')).toBe('******');
  });
});
