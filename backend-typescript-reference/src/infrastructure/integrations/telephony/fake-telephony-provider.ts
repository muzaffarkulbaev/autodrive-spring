import type { IncomingCall, TelephonyProvider } from '../../../modules/telephony/ports/telephony-provider.js';

export class FakeTelephonyProvider implements TelephonyProvider {
  createEvent(input: IncomingCall) {
    return { ...input, occurredAt: new Date(), provider: 'fake-telephony' as const };
  }
}
