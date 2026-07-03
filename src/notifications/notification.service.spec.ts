import { NotificationService } from './notification.service';
import { PushTokenService } from './push-token.service';

const chunkPushNotifications = jest.fn();
const sendPushNotificationsAsync = jest.fn();

jest.mock('expo-server-sdk', () => ({
  Expo: jest.fn().mockImplementation(() => ({
    chunkPushNotifications,
    sendPushNotificationsAsync,
  })),
}));

describe('NotificationService', () => {
  let service: NotificationService;
  let pushTokenService: { getTokensForUser: jest.Mock; removeStaleToken: jest.Mock };

  beforeEach(() => {
    jest.clearAllMocks();
    pushTokenService = { getTokensForUser: jest.fn(), removeStaleToken: jest.fn() };
    service = new NotificationService(pushTokenService as unknown as PushTokenService);
  });

  it('does nothing and never calls Expo when the user has no tokens', async () => {
    pushTokenService.getTokensForUser.mockResolvedValue([]);

    await service.notify('user-1', 'Titel', 'Bericht');

    expect(chunkPushNotifications).not.toHaveBeenCalled();
    expect(sendPushNotificationsAsync).not.toHaveBeenCalled();
  });

  it('chunks and sends one message per registered token', async () => {
    const tokens = ['ExponentPushToken[a]', 'ExponentPushToken[b]'];
    pushTokenService.getTokensForUser.mockResolvedValue(tokens);
    const messages = tokens.map((token) => ({
      to: token,
      sound: 'default',
      title: 'Titel',
      body: 'Bericht',
    }));
    chunkPushNotifications.mockReturnValue([messages]);
    sendPushNotificationsAsync.mockResolvedValue([
      { status: 'ok', id: 'ticket-1' },
      { status: 'ok', id: 'ticket-2' },
    ]);

    await service.notify('user-1', 'Titel', 'Bericht');

    expect(chunkPushNotifications).toHaveBeenCalledWith(messages);
    expect(sendPushNotificationsAsync).toHaveBeenCalledWith(messages);
    expect(pushTokenService.removeStaleToken).not.toHaveBeenCalled();
  });

  it('removes a token whose ticket reports DeviceNotRegistered', async () => {
    const tokens = ['ExponentPushToken[a]', 'ExponentPushToken[dead]'];
    pushTokenService.getTokensForUser.mockResolvedValue(tokens);
    const messages = tokens.map((token) => ({
      to: token,
      sound: 'default',
      title: 'Titel',
      body: 'Bericht',
    }));
    chunkPushNotifications.mockReturnValue([messages]);
    sendPushNotificationsAsync.mockResolvedValue([
      { status: 'ok', id: 'ticket-1' },
      {
        status: 'error',
        message: 'not registered',
        details: { error: 'DeviceNotRegistered', expoPushToken: 'ExponentPushToken[dead]' },
      },
    ]);

    await service.notify('user-1', 'Titel', 'Bericht');

    expect(pushTokenService.removeStaleToken).toHaveBeenCalledWith('ExponentPushToken[dead]');
    expect(pushTokenService.removeStaleToken).toHaveBeenCalledTimes(1);
  });

  it('does not throw when a chunk send fails', async () => {
    pushTokenService.getTokensForUser.mockResolvedValue(['ExponentPushToken[a]']);
    chunkPushNotifications.mockReturnValue([[{ to: 'ExponentPushToken[a]' }]]);
    sendPushNotificationsAsync.mockRejectedValue(new Error('network down'));

    await expect(service.notify('user-1', 'Titel', 'Bericht')).resolves.toBeUndefined();
  });
});
