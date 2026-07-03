import { Injectable, Logger } from '@nestjs/common';
import { Expo, ExpoPushMessage, ExpoPushTicket } from 'expo-server-sdk';
import { PushTokenService } from './push-token.service';

/**
 * Sends real push notifications via the Expo push service (which relays to
 * FCM on Android and APNs on iOS). No async receipt-polling job here: this
 * codebase has no cron/queue infrastructure, so stale-token cleanup relies on
 * ticket-level `DeviceNotRegistered` errors (immediate) plus the same check
 * catching any token that went stale in between on the next send.
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private readonly expo = new Expo();

  constructor(private readonly pushTokenService: PushTokenService) {}

  async notify(userId: string, title: string, body: string): Promise<void> {
    const tokens = await this.pushTokenService.getTokensForUser(userId);
    if (tokens.length === 0) {
      this.logger.debug(`Geen push-tokens voor gebruiker ${userId}, melding overgeslagen`);
      return;
    }

    const messages: ExpoPushMessage[] = tokens.map((token) => ({
      to: token,
      sound: 'default',
      title,
      body,
    }));

    for (const chunk of this.expo.chunkPushNotifications(messages)) {
      try {
        const tickets = await this.expo.sendPushNotificationsAsync(chunk);
        await this.cleanupStaleTokens(chunk, tickets);
      } catch (err) {
        this.logger.error(
          `Verzenden van push-chunk mislukt voor gebruiker ${userId}`,
          err as Error,
        );
      }
    }

    this.logger.log(`Push verstuurd naar ${tokens.length} toestel(len) voor gebruiker ${userId}`);
  }

  private async cleanupStaleTokens(
    chunk: ExpoPushMessage[],
    tickets: ExpoPushTicket[],
  ): Promise<void> {
    await Promise.allSettled(
      tickets.map((ticket, index) => {
        if (ticket.status !== 'error' || ticket.details?.error !== 'DeviceNotRegistered') {
          return Promise.resolve();
        }
        const token = ticket.details.expoPushToken ?? chunk[index].to;
        return this.pushTokenService.removeStaleToken(token as string);
      }),
    );
  }
}
