import { ErrorEnvelope } from '@vp/api-core';
import { describe, expect, it } from 'vitest';

import {
  ApproveDayCloseRequest,
  ApproveDayCloseResponse,
  approveDayClose,
  AttentionResponse,
  DayCloseResponse,
  getDayClose,
  getPaymentsSummary,
  listUpiReceipts,
  PaymentsDateQuery,
  PaymentsSummaryResponse,
  ReopenDayCloseRequest,
  ReopenDayCloseResponse,
  reopenDayClose,
  UpiReceiptsResponse,
} from '../src';
import { dashboardFixtures, dayCloseFixtures } from '../src/fixtures';

describe('attention and reopening (04 #5, #38)', () => {
  it('has example data that matches', () => {
    expect(() => AttentionResponse.parse(dashboardFixtures.attentionResponse)).not.toThrow();
    expect(() => ReopenDayCloseResponse.parse(dayCloseFixtures.reopenResponse)).not.toThrow();
    expect(AttentionResponse.safeParse({ items: [{ kind: 'gossip' }] }).success).toBe(false);
  });

  it('keeps reopening to the owner and limits its reason', () => {
    expect(reopenDayClose.auth).toBe('day_close:reopen');
    expect(ReopenDayCloseRequest.safeParse({}).success).toBe(true);
    expect(ReopenDayCloseRequest.safeParse({ reason: 'x'.repeat(121) }).success).toBe(false);
  });
});

describe('payments and day close (04 #34–#37)', () => {
  it('has example data that matches', () => {
    expect(() => PaymentsSummaryResponse.parse(dayCloseFixtures.paymentsSummary)).not.toThrow();
    expect(() => UpiReceiptsResponse.parse(dayCloseFixtures.upiReceipts)).not.toThrow();
    expect(() => DayCloseResponse.parse(dayCloseFixtures.openDay)).not.toThrow();
    expect(() => DayCloseResponse.parse(dayCloseFixtures.closedDay)).not.toThrow();
    expect(() => ApproveDayCloseRequest.parse(dayCloseFixtures.approveRequest)).not.toThrow();
    expect(() => ApproveDayCloseResponse.parse(dayCloseFixtures.approveResponse)).not.toThrow();
    expect(() => ErrorEnvelope.parse(dayCloseFixtures.reasonRequired)).not.toThrow();
  });

  it('takes a date or none', () => {
    expect(PaymentsDateQuery.parse({})).toEqual({});
    expect(PaymentsDateQuery.safeParse({ date: '02-12-2026' }).success).toBe(false);
  });

  it('wants all nine counts as whole numbers from 0 to 100 000', () => {
    const { denominations } = dayCloseFixtures.approveRequest;
    const { '1': _coin, ...eight } = denominations;
    const body = (counts: object) => ({
      ...dayCloseFixtures.approveRequest,
      denominations: counts,
    });
    expect(ApproveDayCloseRequest.safeParse(body(eight)).success).toBe(false);
    expect(ApproveDayCloseRequest.safeParse(body({ ...denominations, '5': -1 })).success).toBe(
      false,
    );
    expect(ApproveDayCloseRequest.safeParse(body({ ...denominations, '5': 1.5 })).success).toBe(
      false,
    );
    expect(ApproveDayCloseRequest.safeParse(body({ ...denominations, '5': 100_001 })).success).toBe(
      false,
    );
  });

  it('limits the float and the reasons', () => {
    const request = dayCloseFixtures.approveRequest;
    expect(
      ApproveDayCloseRequest.safeParse({ ...request, openingFloatPaise: 10_000_001 }).success,
    ).toBe(false);
    expect(
      ApproveDayCloseRequest.safeParse({ ...request, differenceReason: 'theft' }).success,
    ).toBe(false);
    const { differenceReason: _reason, ...noReason } = request;
    expect(ApproveDayCloseRequest.safeParse(noReason).success).toBe(true);
  });

  it('lets the Manager count and close, with an Idempotency-Key', () => {
    expect(
      [getPaymentsSummary, listUpiReceipts, getDayClose, approveDayClose].map((e) => e.auth),
    ).toEqual(Array(4).fill('day_close:approve'));
    expect(approveDayClose.idempotency).toBe('header');
  });
});
