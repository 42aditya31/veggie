import { setupServer } from 'msw/node';

import { handlers } from '@/mocks/handlers';

/** The same handlers as the browser mock, served to tests in Node. */
export const server = setupServer(...handlers);
