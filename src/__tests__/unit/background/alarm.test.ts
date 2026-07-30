import { fakeBrowser } from 'wxt/testing/fake-browser';
import { onTick, TICK_ALARM } from '@/background/alarm';

describe('onTick', () => {
  it('dispara só no alarme do tick, ignorando alarme de outro nome', async () => {
    const handler = vi.fn();
    onTick(handler);

    await fakeBrowser.alarms.onAlarm.trigger({
      name: 'OUTRO',
      scheduledTime: Date.now(),
      persistAcrossSessions: false,
    });
    expect(handler).not.toHaveBeenCalled();

    await fakeBrowser.alarms.onAlarm.trigger({
      name: TICK_ALARM,
      scheduledTime: Date.now(),
      persistAcrossSessions: false,
    });
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
