import type { CashierRole } from '@vp/pos-contracts';

/** A paired counter browser (06 §B.7), from the `vp_pos_device` cookie. */
export interface DeviceContext {
  readonly deviceId: number;
  readonly terminalId: number;
  readonly terminalCode: string;
  readonly terminalName: string;
}

/** The signed-in cashier for one request (06 §B.2), from a valid `vp_pos_sid` bound to the device. */
export interface Actor {
  readonly sessionId: number;
  readonly startedAt: Date;
  readonly cashierId: number;
  readonly cashierCode: string;
  readonly name: string;
  readonly shortName: string;
  readonly role: CashierRole;
  readonly terminalId: number;
  readonly terminalCode: string;
  readonly terminalName: string;
  readonly terminalLocation: string;
  readonly deviceId: number;
}
