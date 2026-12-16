import { describe, expect, it } from 'vitest';
import {
  adminPath,
  auditFilterFrom,
  auditLogHref,
  decisionBody,
  isAdmin,
  isStaff,
  updateSettingsBody,
} from '../src/lib/admin/forms';

describe('staff roles', () => {
  it('lets ops and admins in, and only admins change things', () => {
    expect(isStaff(['ops'])).toBe(true);
    expect(isStaff(['admin'])).toBe(true);
    expect(isStaff([])).toBe(false);
    expect(isStaff(['owner'])).toBe(false);
    expect(isAdmin(['ops'])).toBe(false);
    expect(isAdmin(['ops', 'admin'])).toBe(true);
  });
});

describe('settings body', () => {
  it('sends every setting with the version the form was rendered with', () => {
    expect(
      updateSettingsBody(
        {
          defaultCommissionPercent: ' 7.5 ',
          promoMonths: '3',
          claimWindowDays: '14',
          settlementGraceDays: '0',
          orderAcceptHours: ' 48 ',
          settlementDueDays: '15',
        },
        4,
      ),
    ).toEqual({
      version: 4,
      defaultCommissionPercent: '7.5',
      promoMonths: 3,
      claimWindowDays: 14,
      settlementGraceDays: 0,
      orderAcceptHours: 48,
      settlementDueDays: 15,
    });
  });

  it('turns a value that is not a whole number into NaN, which reaches the API as null', () => {
    const body = updateSettingsBody(
      {
        promoMonths: 'three',
        claimWindowDays: '1.5',
        settlementGraceDays: '',
        orderAcceptHours: '-2',
        settlementDueDays: '0.5',
      },
      1,
    );
    expect(body.promoMonths).toBeNaN();
    expect(body.claimWindowDays).toBeNaN();
    expect(body.settlementGraceDays).toBeNaN();
    expect(body.orderAcceptHours).toBeNaN();
    expect(body.settlementDueDays).toBeNaN();
    expect(JSON.parse(JSON.stringify(body))).toEqual({
      version: 1,
      defaultCommissionPercent: '',
      promoMonths: null,
      claimWindowDays: null,
      settlementGraceDays: null,
      orderAcceptHours: null,
      settlementDueDays: null,
    });
  });
});

describe('decision body', () => {
  it('carries the reason only when there is one', () => {
    expect(decisionBody({ decision: 'verified', reason: '  ' })).toEqual({ decision: 'verified' });
    expect(decisionBody({ decision: 'rejected', reason: ' Expired licence ' })).toEqual({
      decision: 'rejected',
      reason: 'Expired licence',
    });
  });

  it('never approves by accident', () => {
    expect(decisionBody({}).decision).toBe('rejected');
    expect(decisionBody({ decision: 'approved' }).decision).toBe('rejected');
  });
});

describe('audit log filters', () => {
  const actorId = '019b0a1e-6b7c-7def-8abc-0123456789ab';

  it('keeps the values the API accepts and drops the rest', () => {
    expect(
      auditFilterFrom({
        entityType: 'platform.settings',
        entityId: ' 1 ',
        actorId: actorId.toUpperCase(),
        before: 'yesterday',
      }),
    ).toEqual({ entityType: 'platform.settings', entityId: '1', actorId });
    expect(
      auditFilterFrom({ entityType: 'Platform Settings', entityId: ['a', 'b'], actorId: 'me' }),
    ).toEqual({ entityId: 'a' });
    expect(auditFilterFrom({})).toEqual({});
  });

  it('builds the page links from the filters and the cursor', () => {
    const filter = { entityType: 'platform.feature_switch', entityId: 'sms_otp' };
    expect(auditLogHref(filter)).toBe(
      '/admin/audit-log?entityType=platform.feature_switch&entityId=sms_otp',
    );
    expect(
      auditLogHref({ ...filter, before: actorId }, '019b0a1e-0000-7000-8000-000000000000'),
    ).toBe(
      '/admin/audit-log?entityType=platform.feature_switch&entityId=sms_otp&before=019b0a1e-0000-7000-8000-000000000000',
    );
    expect(auditLogHref({})).toBe('/admin/audit-log');
    expect(adminPath('/settings')).toBe('/admin/settings');
  });
});
