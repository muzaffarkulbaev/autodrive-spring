export interface IncomingCall {
  externalCallId: string;
  phone: string;
  fullName: string;
  interestedCarId: string;
}

export interface TelephonyProvider {
  createEvent(input: IncomingCall): IncomingCall & { occurredAt: Date; provider: 'fake-telephony' };
}
