import { actionOrigin } from './ai-action-origin';

describe('actionOrigin', () => {
  it('traduce los orígenes que guarda el back a las categorías del dueño', () => {
    expect(actionOrigin('AGENT_CONVERSATION')).toBe('chat');
    expect(actionOrigin('AGENT_SUGGESTION')).toBe('suggestion');
    expect(actionOrigin('AGENT_EMAIL')).toBe('email');
  });

  it('un origen desconocido queda como other', () => {
    expect(actionOrigin('AGENT')).toBe('other');
    expect(actionOrigin('OTRO')).toBe('other');
  });
});
