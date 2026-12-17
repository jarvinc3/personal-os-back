import { AiSignalRoutingProcessor } from './ai-signal-routing.processor';

describe('AiSignalRoutingProcessor', () => {
  it('delegates the stored job data to the shared signal router', async () => {
    const route = jest.fn().mockResolvedValue({ routed: true });
    const processor = new AiSignalRoutingProcessor({ route } as never);

    await processor.process({
      data: { signalId: 'signal-1', userId: 'user-1' },
    } as never);

    expect(route).toHaveBeenCalledWith({
      signalId: 'signal-1',
      userId: 'user-1',
    });
  });
});
